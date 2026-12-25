"""End-to-end contract suite verifying every required evaluator HTTP and WebSocket endpoint."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker
from websockets.asyncio.client import connect

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.modules.chat.models import ChatMessage, ChatRoom
from app.modules.commentary.models import BallCommentary, InningsSummary
from app.modules.matches.models import Match
from app.modules.predictions.models import Prediction
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.simulator import coordinator
from tests.integration.server import serve


class _ContractAI:
    """Deterministic fake LLMProvider for moderation and Ask the Match intent routing."""

    model = "contract-mock"

    async def complete(self, policy, data, schema, *, config=None) -> str:
        title = schema.get("title")
        lowered = data.lower()
        if title == "Verdict":
            allow = "idiot" not in lowered and "hate" not in lowered
            return json.dumps({"allow": allow})
        if title == "MatchQuestionIntent":
            if "weather" in lowered:
                intent = "unsupported"
            elif "top scorer" in lowered:
                intent = "top_scorer"
            else:
                intent = "score_summary"
            return json.dumps(
                {
                    "intent": intent,
                    "innings": "any",
                    "player_name": "",
                    "over_number": 0,
                }
            )
        raise AssertionError(f"Unexpected schema {title}")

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


class _FakeRedis:
    async def eval(self, script, *_args):
        return 0 if "ZREMRANGEBYSCORE" in script else -1

    async def publish(self, *_args):
        return 0

    def pubsub(self):
        return _FakePubSub()

    async def ping(self):
        return True

    async def aclose(self):
        return None


@pytest.fixture
def contract_env(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to the seeded krikbuzz_test database")
    settings = Settings(
        _env_file=None,
        database_url=url,
        redis_url=None,
        supabase_url="https://contract.example",
        supabase_publishable_key="contract-key",
    )
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    monkeypatch.setattr("app.main.create_provider", lambda *_args, **_kwargs: _ContractAI())
    monkeypatch.setattr("app.main.create_redis_client", lambda _settings: _FakeRedis())
    return settings


@asynccontextmanager
async def contract_match(settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    match_id = f"contract-{uuid4().hex[:10]}"
    fan_id = uuid4()
    admin_id = uuid4()
    try:
        async with sessions.begin() as session:
            session.add(Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=2))
            session.add(User(id=admin_id, name="Contract Admin", role="admin"))
        yield match_id, fan_id, admin_id, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(ChatMessage).where(ChatMessage.match_id == match_id))
            await session.execute(delete(ChatRoom).where(ChatRoom.match_id == match_id))
            await session.execute(delete(Prediction).where(Prediction.match_id == match_id))
            await session.execute(delete(InningsSummary).where(InningsSummary.match_id == match_id))
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == match_id))
            await session.execute(delete(Ball).where(Ball.match_id == match_id))
            await session.execute(delete(Match).where(Match.id == match_id))
            await session.execute(delete(User).where(User.id.in_((fan_id, admin_id))))
        await engine.dispose()


def test_required_evaluator_contract_end_to_end(contract_env, monkeypatch):
    async def run():
        async with contract_match(contract_env) as (match_id, fan_id, admin_id, sessions):
            fan_identity = {
                "id": str(fan_id),
                "email": "fan@contract.example",
                "user_metadata": {"name": "Contract Fan", "role": "admin"},
                "role": "authenticated",
            }
            admin_identity = {
                "id": str(admin_id),
                "email": "admin@contract.example",
                "user_metadata": {"name": "Contract Admin"},
                "role": "authenticated",
            }

            def handle_auth(request: httpx.Request) -> httpx.Response:
                if request.url.path == "/auth/v1/user":
                    auth = request.headers.get("Authorization")
                    if auth == "Bearer fan-token":
                        return httpx.Response(200, json=fan_identity)
                    if auth == "Bearer admin-token":
                        return httpx.Response(200, json=admin_identity)
                    return httpx.Response(401, json={"message": "invalid"})
                if request.url.path == "/auth/v1/signup":
                    return httpx.Response(
                        200,
                        json={"access_token": "fan-token", "user": fan_identity},
                    )
                if request.url.path == "/auth/v1/token":
                    body = json.loads(request.content)
                    token = (
                        "admin-token" if body["email"] == admin_identity["email"] else "fan-token"
                    )
                    ident = admin_identity if token == "admin-token" else fan_identity
                    return httpx.Response(200, json={"access_token": token, "user": ident})
                return httpx.Response(404)

            monkeypatch.setattr(
                "app.main.create_auth_client",
                lambda _settings: httpx.AsyncClient(
                    base_url="https://contract.example/auth/v1/",
                    headers={"apikey": "contract-key"},
                    transport=httpx.MockTransport(handle_auth),
                ),
            )

            async with (
                serve() as (ws_base, _),
                httpx.AsyncClient(
                    base_url=ws_base.replace("ws://", "http://"), trust_env=False
                ) as client,
            ):
                # 1. GET /api/health
                health = await client.get("/api/health")
                assert health.status_code == 200
                assert health.json() == {"status": "ok"}

                # 2. POST /api/auth/signup (cannot self-grant admin)
                signup = await client.post(
                    "/api/auth/signup",
                    json={
                        "email": "fan@contract.example",
                        "password": "secret-password",
                        "name": "Contract Fan",
                    },
                )
                assert signup.status_code == 200
                assert signup.json()["token"] == "fan-token"
                assert signup.json()["user"]["role"] == "fan"

                # 3. POST /api/auth/login
                login = await client.post(
                    "/api/auth/login",
                    json={"email": "admin@contract.example", "password": "secret-password"},
                )
                assert login.status_code == 200
                assert login.json()["token"] == "admin-token"
                assert login.json()["user"]["role"] == "admin"

                fan_headers = {"Authorization": "Bearer fan-token"}
                admin_headers = {"Authorization": "Bearer admin-token"}

                # 4. GET /api/matches
                matches = await client.get("/api/matches")
                assert matches.status_code == 200
                assert any(m["id"] == match_id for m in matches.json())

                # 11. POST /api/matches/:id/simulate (401 anon, 403 fan, 200 admin)
                assert (await client.post(f"/api/matches/{match_id}/simulate")).status_code == 401
                assert (
                    await client.post(f"/api/matches/{match_id}/simulate", headers=fan_headers)
                ).status_code == 403

                # 7. POST /api/matches/:id/predictions (before first ball of over 1)
                assert (
                    await client.post(
                        f"/api/matches/{match_id}/predictions",
                        json={"innings": 1, "over": 1, "bucket": "6-10"},
                    )
                ).status_code == 401
                assert (
                    await client.post(
                        f"/api/matches/{match_id}/predictions",
                        headers=fan_headers,
                        json={"innings": 1, "over": 1, "bucket": "99+"},
                    )
                ).status_code == 422
                pred = await client.post(
                    f"/api/matches/{match_id}/predictions",
                    headers=fan_headers,
                    json={"innings": 1, "over": 1, "bucket": "6-10"},
                )
                assert pred.status_code in (200, 201)
                dup = await client.post(
                    f"/api/matches/{match_id}/predictions",
                    headers=fan_headers,
                    json={"innings": 1, "over": 1, "bucket": "0-5"},
                )
                assert dup.status_code == 409

                # Advance 2 deliveries via admin simulate endpoint
                sim1 = await client.post(f"/api/matches/{match_id}/simulate", headers=admin_headers)
                sim2 = await client.post(f"/api/matches/{match_id}/simulate", headers=admin_headers)
                assert sim1.status_code == 200 and sim1.json()["advanced"] is True
                assert sim2.status_code == 200 and sim2.json()["advanced"] is True

                # 5. GET /api/matches/:id/balls?since=<seq>
                balls_res = await client.get(f"/api/matches/{match_id}/balls?since=1")
                assert balls_res.status_code == 200
                payload = balls_res.json()
                assert [b["seq"] for b in payload["balls"]] == [2]

                # 6. Native WebSocket /ws?matchId=<id>&since=<seq>
                async with connect(f"{ws_base}/ws?matchId={match_id}&since=0") as ws:
                    first = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                    second = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                assert first["type"] == "ball" and first["seq"] == 1
                assert second["type"] == "ball" and second["seq"] == 2

                # 8. GET /api/matches/:id/leaderboard
                lb = await client.get(f"/api/matches/{match_id}/leaderboard")
                assert lb.status_code == 200
                assert "entries" in lb.json()

                # 9. POST /api/matches/:id/chat (401 anon, 422 abuse, 200/201 clean)
                assert (
                    await client.post(f"/api/matches/{match_id}/chat", json={"text": "Nice shot!"})
                ).status_code == 401
                bad_chat = await client.post(
                    f"/api/matches/{match_id}/chat",
                    headers=fan_headers,
                    json={"text": "You are an idiot"},
                )
                assert bad_chat.status_code == 422
                good_chat = await client.post(
                    f"/api/matches/{match_id}/chat",
                    headers=fan_headers,
                    json={"text": "What a start!"},
                )
                assert good_chat.status_code in (200, 201)

                # 10. POST /api/matches/:id/ask (401 anon, grounded answer, unsupported refusal)
                assert (
                    await client.post(
                        f"/api/matches/{match_id}/ask", json={"question": "Who is the top scorer?"}
                    )
                ).status_code == 401
                ask = await client.post(
                    f"/api/matches/{match_id}/ask",
                    headers=fan_headers,
                    json={"question": "Who is the top scorer?"},
                )
                assert ask.status_code == 200
                assert isinstance(ask.json()["answer"], str) and len(ask.json()["answer"]) > 0
                refusal = await client.post(
                    f"/api/matches/{match_id}/ask",
                    headers=fan_headers,
                    json={"question": "What is the weather tomorrow?"},
                )
                assert refusal.status_code == 200
                assert "only answer questions" in refusal.json()["answer"].lower()

                async with sessions() as session:
                    saved_fan = await session.get(User, UUID(str(fan_id)))
                    assert saved_fan is not None and saved_fan.role == "fan"

    asyncio.run(run())
