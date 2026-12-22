import asyncio
import os
from datetime import timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.main import create_app
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.simulator.coordinator import checkpoint_adapter, tick
from app.simulator.engine import advance

SCHEDULER_TOKEN = "test-" + "a" * 32


@pytest.mark.parametrize("token", ["short", "a" * 31 + " ", "a" * 8193])
def test_scheduler_rejects_invalid_secret_configuration(token):
    with pytest.raises(ValueError, match="URL-safe simulator secret"):
        Settings(_env_file=None, simulator_secret=token)


@pytest.fixture
def settings(monkeypatch):
    uri = os.getenv("TEST_DATABASE_URL")
    if not uri:
        pytest.skip("Requires a migrated, seeded local krikbuzz_test database")
    config = Settings(
        _env_file=None, database_url=uri, redis_url=None, simulator_secret=SCHEDULER_TOKEN
    )
    url = database_url(config)
    if url.host not in {"127.0.0.1", "localhost", "::1"} or url.database != "krikbuzz_test":
        pytest.fail("Integration tests require a loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: config)
    return config


def test_scheduler_is_private_and_disabled_by_default(monkeypatch):
    config = Settings(_env_file=None, database_url=None, redis_url=None, simulator_secret=None)
    monkeypatch.setattr("app.main.get_settings", lambda: config)
    with TestClient(create_app()) as client:
        assert client.post("/api/internal/simulator").status_code == 401
        auth = {"Authorization": f"Bearer {SCHEDULER_TOKEN}"}
        assert client.post("/api/internal/simulator", headers=auth).status_code == 403
        assert client.get("/api/matches/demo/balls").status_code == 503


def test_scheduler_auth_and_bounded_execution(settings, monkeypatch):
    monkeypatch.setattr("app.simulator.router.RUN_SECONDS", 0.5)
    with TestClient(create_app()) as client:
        endpoint = "/api/internal/simulator"
        assert client.post(endpoint, headers={"Authorization": "Bearer wrong"}).status_code == 403
        response = client.post(endpoint, headers={"Authorization": f"Bearer {SCHEDULER_TOKEN}"})
        assert response.status_code == 200
        assert response.json()["committed"] in (0, 1)


@pytest.fixture
def match_id(settings):
    match_id = uuid4().hex

    async def cleanup():
        engine = create_engine(settings)
        try:
            async with engine.begin() as connection:
                await connection.execute(delete(Ball).where(Ball.match_id == match_id))
                await connection.execute(delete(Match).where(Match.id == match_id))
        finally:
            await engine.dispose()

    yield match_id
    asyncio.run(cleanup())


def test_concurrent_writers_recovery_and_public_history(settings, match_id, monkeypatch):
    asyncio.run(check_writers(settings, match_id, monkeypatch))
    with TestClient(create_app()) as client:
        path = f"/api/matches/{match_id}/balls"
        assert client.get("/api/matches/unknown/balls").status_code == 404
        assert client.get(path + "?since=-1").status_code == 422
        response = client.get(path)
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
        events = response.json()["balls"]
        assert [event["seq"] for event in events] == list(range(1, len(events) + 1))
        assert all(event["type"] == "ball" and event["match_id"] == match_id for event in events)
        assert client.get(path + "?since=3").json() == {"balls": events[3:]}
        assert client.get(path + f"?since={len(events)}").json() == {"balls": []}
        assert events[-1]["cycle"] == 2 and events[-1]["innings"] == 1
        assert events[-2]["result"] is not None and events[-2]["cycle"] == 1
        card = f"/api/matches/{match_id}/scorecard"
        assert client.get(card + "?cycle=0").status_code == 422
        assert client.get(card + "?cycle=3").status_code == 404
        first = client.get(card + "?cycle=1")
        assert first.headers["cache-control"] == "no-store"
        assert first.json()["balls"] == events[:-1]
        assert client.get(card + "?cycle=2").json()["balls"] == events[-1:]
        teams = first.json()["teams"]
        assert {team["code"] for team in teams} == {"MBR", "BLZ"}
        ids = {player["id"] for team in teams for player in team["players"]}
        assert len(ids) == 22
        assert all(b["bowler_id"] in ids and b["striker_id"] in ids for b in events)
        for previous, current in zip(events, events[1:], strict=False):
            if previous["innings_complete"]:
                assert previous["next_striker_id"] is None
            else:
                assert previous["next_striker_id"] == current["striker_id"]
                assert previous["next_non_striker_id"] == current["non_striker_id"]
        match = next(m for m in client.get("/api/matches").json() if m["id"] == match_id)
        assert match["last_seq"] == len(events) and match["status"] == "live"


async def check_writers(settings, match_id, monkeypatch):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def write():
        async with sessions() as session:
            return await tick(session, match_id)

    try:
        async with sessions.begin() as session:
            session.add(Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=1))
        results = await asyncio.gather(*(write() for _ in range(8)))
        assert sum(result.advanced for result in results) == 1
        assert {result.last_seq for result in results} == {1}
        async with sessions() as session:
            match = await session.get(Match, match_id)
            first = checkpoint_adapter.validate_python(match.simulation)
            expected, _ = advance(first, match_id=match_id)
        await engine.dispose()

        # New connection pool, same database. Advance the test clock without sleeping.
        monkeypatch.setattr("app.simulator.coordinator.INTERVAL_SECONDS", 0)
        assert (await write()).last_seq == 2
        async with sessions() as session:
            match = await session.get(Match, match_id)
            assert checkpoint_adapter.validate_python(match.simulation) == expected
        for _ in range(40):
            result = await write()
            async with sessions() as session:
                ball = await session.get(Ball, (match_id, result.last_seq))
                if ball.cycle == 2:
                    break
        assert ball.cycle == 2
        async with sessions() as session:
            match = await session.get(Match, match_id)
            assert match.last_seq == ball.seq
            assert match.simulation["seq"] == ball.seq
            assert match.last_ball_at == ball.recorded_at
    finally:
        await engine.dispose()


def test_failed_insert_rolls_back_checkpoint(settings, match_id):
    asyncio.run(check_rollback(settings, match_id))


async def check_rollback(settings, match_id):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine)
    try:
        async with sessions.begin() as session:
            session.add(Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=20))
        async with sessions() as session:
            await tick(session, match_id)
        # Reserve the next key to force an insert failure during the real commit.
        async with sessions.begin() as session:
            match = await session.get(Match, match_id)
            session.add(
                Ball(
                    match_id=match_id,
                    seq=2,
                    cycle=1,
                    innings=1,
                    over_number=1,
                    recorded_at=match.last_ball_at,
                    details={},
                )
            )
            match.last_ball_at -= timedelta(seconds=5)
        async with sessions() as session:
            with pytest.raises(IntegrityError):
                await tick(session, match_id)
        async with sessions() as session:
            match = await session.get(Match, match_id)
            assert match.last_seq == match.simulation["seq"] == 1
            assert (
                await session.scalar(
                    select(Ball.seq).where(Ball.match_id == match_id, Ball.seq == 3)
                )
                is None
            )
        async with sessions.begin() as session:
            await session.execute(update(Match).where(Match.id == match_id).values(last_seq=3))
        async with sessions() as session:
            with pytest.raises(ValueError, match="checkpoint"):
                await tick(session, match_id)
    finally:
        await engine.dispose()
