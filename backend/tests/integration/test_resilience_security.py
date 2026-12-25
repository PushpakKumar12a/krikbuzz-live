"""Targeted resilience and security checks covering gaps across Redis, workers, AI and auth."""

import asyncio
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from redis.exceptions import ConnectionError as RedisDown
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.ai.exceptions import ProviderUnavailable
from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.modules.chat.models import ChatMessage, ChatRoom
from app.modules.commentary import summary_repository as summary_repo
from app.modules.commentary.models import BallCommentary, InningsSummary
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.realtime import broadcaster
from app.simulator import coordinator
from app.workers.summary_worker import process_once as process_summary_once
from tests.integration.server import serve


class _FailingAI:
    model = "failing-mock"

    async def complete(self, *_args, **_kwargs) -> str:
        raise ProviderUnavailable

    async def aclose(self) -> None:
        return None


class _FakePubSub:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc):
        return None

    async def subscribe(self, *_channels):
        return None

    async def get_message(self, timeout=1):
        await asyncio.sleep(0.05)
        return None


class _ScriptedRedis:
    def __init__(self, chat_return: int):
        self.chat_return = chat_return

    async def eval(self, script, *_args):
        return self.chat_return if "ZREMRANGEBYSCORE" in script else -1

    async def publish(self, *_args):
        return 0

    def pubsub(self):
        return _FakePubSub()

    async def ping(self):
        return True

    async def aclose(self):
        return None


@pytest.fixture
def local(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to the seeded krikbuzz_test database")
    settings = Settings(
        _env_file=None,
        database_url=url,
        redis_url=None,
        supabase_url="https://security.example",
        supabase_publishable_key="security-key",
    )
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    monkeypatch.setattr("app.main.create_provider", lambda *_a, **_kw: _FailingAI())
    return settings


@asynccontextmanager
async def fixture_match(settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    match_id = f"sec-{uuid4().hex[:10]}"
    fan_id = uuid4()
    try:
        async with sessions.begin() as session:
            session.add(Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=1))
            session.add(User(id=fan_id, name="Security Fan", role="fan"))
        yield match_id, fan_id, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(ChatMessage).where(ChatMessage.match_id == match_id))
            await session.execute(delete(ChatRoom).where(ChatRoom.match_id == match_id))
            await session.execute(delete(InningsSummary).where(InningsSummary.match_id == match_id))
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == match_id))
            await session.execute(delete(Ball).where(Ball.match_id == match_id))
            await session.execute(delete(Match).where(Match.id == match_id))
            await session.execute(delete(User).where(User.id == fan_id))
        await engine.dispose()


def _auth_client(fan_id):
    identity = {
        "id": str(fan_id),
        "email": "fan@security.example",
        "user_metadata": {"name": "Security Fan"},
        "role": "authenticated",
    }

    def handle(request: httpx.Request) -> httpx.Response:
        if request.headers.get("Authorization") == "Bearer valid-fan":
            return httpx.Response(200, json=identity)
        return httpx.Response(401, json={"message": "invalid token"})

    return httpx.AsyncClient(
        base_url="https://security.example/auth/v1/",
        headers={"apikey": "security-key"},
        transport=httpx.MockTransport(handle),
    )


def test_ai_outage_fails_closed_and_chat_rate_limit_returns_429(local, monkeypatch):
    async def run():
        async with fixture_match(local) as (match_id, fan_id, sessions):
            monkeypatch.setattr("app.main.create_auth_client", lambda _s: _auth_client(fan_id))
            fake_redis = _ScriptedRedis(chat_return=0)
            monkeypatch.setattr("app.main.create_redis_client", lambda _s: fake_redis)

            async with (
                serve() as (ws_base, _),
                httpx.AsyncClient(
                    base_url=ws_base.replace("ws://", "http://"), trust_env=False
                ) as client,
            ):
                # Invalid / oversized tokens return 401 with no-store across protected routes.
                for bad in ["Bearer wrong", "Bearer " + ("x" * 9000), "Bearer bad token"]:
                    headers = {"Authorization": bad}
                    for path, body in [
                        (f"/api/matches/{match_id}/chat", {"text": "hi"}),
                        (f"/api/matches/{match_id}/ask", {"question": "score?"}),
                        (
                            f"/api/matches/{match_id}/predictions",
                            {"innings": 1, "over": 1, "bucket": "0-5"},
                        ),
                        (f"/api/matches/{match_id}/simulate", {}),
                    ]:
                        res = await client.post(path, headers=headers, json=body)
                        assert res.status_code == 401
                        assert res.headers.get("cache-control") == "no-store"

                # LLM outage on chat MUST fail closed (503) and persist zero messages.
                chat_res = await client.post(
                    f"/api/matches/{match_id}/chat",
                    headers={"Authorization": "Bearer valid-fan"},
                    json={"text": "Hello everyone"},
                )
                assert chat_res.status_code == 503

                # Advance one ball so ask has match data, then confirm LLM failure returns 503.
                async with sessions() as session:
                    await coordinator.tick(session, match_id)
                ask_res = await client.post(
                    f"/api/matches/{match_id}/ask",
                    headers={"Authorization": "Bearer valid-fan"},
                    json={"question": "What is the score?"},
                )
                assert ask_res.status_code == 503
                assert "traceback" not in ask_res.text.lower()

                # Exceeding chat rate limit returns 429 with Retry-After.
                fake_redis.chat_return = 7
                limited = await client.post(
                    f"/api/matches/{match_id}/chat",
                    headers={"Authorization": "Bearer valid-fan"},
                    json={"text": "Too fast"},
                )
                assert limited.status_code == 429
                assert limited.headers.get("retry-after") == "7"

            async with sessions() as session:
                count = await session.scalar(
                    select(func.count())
                    .select_from(ChatMessage)
                    .where(ChatMessage.match_id == match_id)
                )
                assert count == 0

    asyncio.run(run())


def test_redis_outage_recovery_and_summary_worker_lease_reclaim(local):
    async def run():
        async with fixture_match(local) as (match_id, _fan_id, sessions):
            # Play through the 1-over innings so a ball and summary job exist.
            completed_seq = None
            for _ in range(25):
                async with sessions() as session:
                    result = await coordinator.tick(session, match_id)
                    ball = await session.get(Ball, (match_id, result.last_seq))
                    if ball is not None and ball.details["innings_complete"]:
                        completed_seq = ball.seq
                        break
            assert completed_seq is not None

            # Redis outage leaves pending_publish=True; recovery drains it cleanly.
            broken = AsyncMock()
            broken.publish.side_effect = RedisDown("temporary outage")
            await broadcaster.publish_pending(sessions, broken, match_id=match_id)
            async with sessions() as session:
                ball = await session.get(Ball, (match_id, completed_seq))
                assert ball is not None and ball.pending_publish is True

            healthy = AsyncMock()
            healthy.publish.return_value = 1
            await broadcaster.publish_pending(sessions, healthy, match_id=match_id)
            async with sessions() as session:
                ball = await session.get(Ball, (match_id, completed_seq))
                assert ball is not None and ball.pending_publish is False

            # Simulate crashed worker leaving an expired processing lease on innings_summaries.
            async with sessions.begin() as session:
                await summary_repo.enqueue_summary(session, match_id, 1, 1, completed_seq)
                row = await session.get(InningsSummary, (match_id, 1, 1))
                assert row is not None
                row.status = "processing"
                row.attempts = 1
                row.next_attempt_at = datetime.now(UTC) - timedelta(minutes=2)

            assert await process_summary_once(sessions, _FailingAI(), match_id=match_id) is True
            async with sessions() as session:
                recovered = await session.get(InningsSummary, (match_id, 1, 1))
                assert recovered is not None
                assert recovered.source == "fallback"
                assert recovered.attempts == 2
                assert recovered.highlights is not None and len(recovered.highlights) == 3

    asyncio.run(run())
