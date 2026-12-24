"""Integration tests for POST /api/matches/{id}/ask."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.modules.commentary.models import BallCommentary
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.simulator import coordinator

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
async def fan_auth(settings, monkeypatch, ai_mock):
    fan = uuid4()

    def identity(_):
        return httpx.Response(200, json={"id": str(fan), "email": "ask@example.com"})

    def mock_client(handler):
        return httpx.AsyncClient(
            base_url="https://example.test/", transport=httpx.MockTransport(handler)
        )

    monkeypatch.setattr("app.main.create_auth_client", lambda _: mock_client(identity))
    monkeypatch.setattr("app.main.create_provider", lambda *_, **__: ai_mock)
    engine = create_engine(settings)
    try:
        yield {"Authorization": "Bearer test-fan"}
    finally:
        async with engine.begin() as conn:
            await conn.execute(delete(User).where(User.id == fan))
        await engine.dispose()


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


def test_ask_endpoint_contract_auth_grounding_and_validation(local, monkeypatch):
    ai_mock = AsyncMock()
    ai_mock.aclose = AsyncMock()
    ai_mock.complete.return_value = json.dumps(
        {"intent": "score_summary", "innings": "any", "player_name": "", "over_number": 0}
    )

    async def check():
        async with (
            fan_auth(local, monkeypatch, ai_mock) as headers,
            fixture_match(local) as (key, sessions),
            serve() as (base, _),
            httpx.AsyncClient(base_url=base.replace("ws://", "http://"), trust_env=False) as client,
        ):
            path = f"/api/matches/{key}/ask"
            assert (await client.post(path, json={"question": "Score?"})).status_code == 401

            client.headers.update(headers)
            assert (
                await client.post(f"/api/matches/{uuid4().hex}/ask", json={"question": "Score?"})
            ).status_code == 404
            assert (await client.post(path, json={"question": "   "})).status_code == 422
            assert (
                await client.post(path, json={"question": "Score?", "extra": 1})
            ).status_code == 422

            # Scheduled match (0 balls) returns grounded no-delivery answer.
            empty = await client.post(path, json={"question": "What is the score?"})
            assert empty.status_code == 200
            assert "No deliveries" in empty.json()["answer"]

            # Live match returns exact PostgreSQL score without trusting LLM numbers.
            async with sessions() as session:
                await coordinator.tick(session, key)
                ball = await session.get(Ball, (key, 1))
            live = await client.post(path, json={"question": "What is the score?"})
            assert live.status_code == 200
            expected = f"{ball.details['score']['runs']}/{ball.details['score']['wickets']}"
            assert set(live.json()) == {"answer"}
            assert expected in live.json()["answer"]
            assert live.headers["cache-control"] == "no-store"

    asyncio.run(check())
