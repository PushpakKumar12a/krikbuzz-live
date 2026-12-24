"""Integration tests for async commentary queueing, fallback recovery, API, and stream."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import async_sessionmaker
from websockets.asyncio.client import connect

from app.ai.exceptions import InvalidStructuredOutput, ProviderRateLimited
from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.infrastructure.redis.client import create_redis_client
from app.modules.commentary import repository as commentary_repo
from app.modules.commentary.models import BallCommentary
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.realtime import broadcaster, match_rooms
from app.simulator import coordinator
from app.workers.commentary_worker import process_once

from .server import serve


@pytest.fixture
def local(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires seeded local krikbuzz_test database")
    settings = Settings(_env_file=None, database_url=url, redis_url=None)
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    return settings


@asynccontextmanager
async def fixture_match(settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    key = uuid4().hex
    try:
        async with sessions.begin() as session:
            session.add(Match(id=key, home_code="MBR", away_code="BLZ", overs_limit=20))
        yield key, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == key))
            await session.execute(delete(Ball).where(Ball.match_id == key))
            await session.execute(delete(Match).where(Match.id == key))
        await engine.dispose()


def test_commentary_enqueues_falls_back_recovers_and_never_blocks_balls(local):
    async def check():
        async with (
            fixture_match(local) as (key, sessions),
            serve() as (base, _),
            httpx.AsyncClient(base_url=base.replace("ws://", "http://"), trust_env=False) as client,
        ):
            # Missing match returns 404.
            assert (await client.get(f"/api/matches/{uuid4().hex}/commentary")).status_code == 404

            # Simulator enqueues a pending job without calling any AI provider.
            async with sessions() as session:
                tick = await coordinator.tick(session, key)
                assert tick.advanced and tick.last_seq == 1
                row = await session.get(BallCommentary, (key, 1))
                assert row is not None and row.status == "pending" and row.source is None

            # Required WebSocket without commentary=1 receives only the ball event.
            async with (
                connect(f"{base}/ws?matchId={key}&since=0", proxy=None) as plain,
                asyncio.timeout(5),
            ):
                ball_event = json.loads(await plain.recv())
                assert ball_event["type"] == "ball" and ball_event["seq"] == 1

            # Backfill recovers balls whose commentary job row was deleted/missing.
            async with sessions.begin() as session:
                await session.execute(delete(BallCommentary).where(BallCommentary.match_id == key))
            async with sessions.begin() as session:
                assert await commentary_repo.backfill_missing(session, limit=50, match_id=key) == 1

            # First worker pass hits rate limit -> stores labeled fallback and schedules retry.
            provider = AsyncMock()
            provider.model = "test-model"
            provider.complete.side_effect = ProviderRateLimited(retry_after=1)
            assert await process_once(sessions, provider, None, match_id=key) is True

            async with sessions() as session:
                fb = await session.get(BallCommentary, (key, 1))
                assert fb.status == "pending" and fb.source == "fallback" and fb.text
                assert fb.attempts == 1 and fb.last_error == "ProviderRateLimited"

            api_fb = await client.get(f"/api/matches/{key}/commentary?since=0")
            assert api_fb.status_code == 200
            items = api_fb.json()["commentary"]
            assert len(items) == 1 and items[0]["source"] == "fallback" and items[0]["seq"] == 1

            # Crash recovery: simulate a stuck processing job whose lease expired.
            async with sessions.begin() as session:
                await session.execute(
                    update(BallCommentary)
                    .where(BallCommentary.match_id == key, BallCommentary.seq == 1)
                    .values(
                        status="processing",
                        next_attempt_at=BallCommentary.updated_at,
                    )
                )
            async with sessions() as session:
                ball = await session.get(Ball, (key, 1))
            ai_line = f"Verified delivery at {ball.details['score']['overs']} overs."
            provider.complete.side_effect = None
            provider.complete.return_value = json.dumps({"line": ai_line})
            assert await process_once(sessions, provider, None, match_id=key) is True

            async with sessions() as session:
                done = await session.get(BallCommentary, (key, 1))
                assert done.status == "complete" and done.source == "ai"
                assert done.text == ai_line and done.last_error is None

            # Exhausted retries land on terminal fallback without crashing.
            async with sessions() as session:
                tick2 = await coordinator.tick(session, key)
                assert tick2.last_seq == 2
            provider.complete.side_effect = InvalidStructuredOutput()
            assert (
                await process_once(sessions, provider, None, max_job_attempts=1, match_id=key)
                is True
            )
            async with sessions() as session:
                dead = await session.get(BallCommentary, (key, 2))
                assert dead.status == "fallback" and dead.source == "fallback" and dead.text

            # Opt-in commentary WebSocket receives commentary frames with matching ball seq.
            async with (
                connect(f"{base}/ws?matchId={key}&since=2&commentary=1", proxy=None) as ws,
                asyncio.timeout(6),
            ):
                received = {}
                for _ in range(2):
                    frame = json.loads(await ws.recv())
                    assert frame["type"] == "commentary"
                    received[frame["seq"]] = frame
                assert received[1]["source"] == "ai" and received[1]["text"] == ai_line
                assert received[2]["source"] == "fallback"

    asyncio.run(check())


def test_commentary_broadcasts_across_two_instances(local, monkeypatch):
    uri = os.getenv("TEST_REDIS_URL")
    if not uri:
        pytest.skip("Requires TEST_REDIS_URL")
    settings = Settings(_env_file=None, database_url=local.database_url, redis_url=uri)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(broadcaster, "CHANNEL", "krikbuzz:check:balls:" + uuid4().hex)
    monkeypatch.setattr(broadcaster, "COMMENTARY_CHANNEL", "krikbuzz:check:comm:" + uuid4().hex)
    monkeypatch.setattr(match_rooms, "COMMENTARY_RECOVERY_SECONDS", 60)

    async def check():
        redis = create_redis_client(settings)
        try:
            async with (
                fixture_match(settings) as (key, sessions),
                serve() as (first, hub),
                serve() as (_, _),
                connect(f"{first}/ws?matchId={key}&since=0&commentary=1", proxy=None) as ws,
                asyncio.timeout(10),
            ):
                await asyncio.wait_for(hub.ready.wait(), 5)
                async with sessions() as session:
                    await coordinator.tick(session, key)
                    ball = await session.get(Ball, (key, 1))
                ai_line = f"Score moves to {ball.details['score']['runs']}."
                provider = AsyncMock()
                provider.model = "test-model"
                provider.complete.return_value = json.dumps({"line": ai_line})
                assert await process_once(sessions, provider, redis, match_id=key) is True

                seen = {}
                while 1 not in seen:
                    msg = json.loads(await ws.recv())
                    if msg["type"] == "commentary":
                        seen[msg["seq"]] = msg
                assert seen[1]["source"] == "ai" and seen[1]["text"] == ai_line
        finally:
            await redis.aclose()

    asyncio.run(check())
