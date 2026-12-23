"""Run on a migrated, seeded loopback krikbuzz_test database."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker
from websockets.asyncio.client import connect

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.main import create_app
from app.modules.matches.models import Match
from app.modules.predictions import service
from app.modules.predictions.domain import Bucket, Window
from app.modules.predictions.models import Prediction
from app.modules.predictions.repository import WindowClosed, open_window, settle_predictions
from app.modules.predictions.service import DuplicatePrediction, submit_prediction
from app.modules.scoring.domain import Delivery, Extras
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.simulator import coordinator, engine

from .server import serve


@pytest.fixture
def local(monkeypatch):
    uri = os.getenv("TEST_DATABASE_URL")
    if not uri:
        pytest.skip("Set TEST_DATABASE_URL to the seeded krikbuzz_test database")
    settings = Settings(_env_file=None, database_url=uri, redis_url=None)
    url = database_url(settings)
    if url.host not in {"localhost", "127.0.0.1", "::1"} or url.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    return settings


@asynccontextmanager
async def game(settings, overs=2):
    db = create_engine(settings)
    sessions = async_sessionmaker(db, expire_on_commit=False)
    key = uuid4().hex
    fans = [uuid4() for _ in range(3)]
    try:
        async with sessions.begin() as session:
            session.add(Match(id=key, home_code="MBR", away_code="BLZ", overs_limit=overs))
            session.add_all(User(id=user, name="Test fan") for user in fans)
        yield sessions, key, fans
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(Prediction).where(Prediction.match_id == key))
            await session.execute(delete(Ball).where(Ball.match_id == key))
            await session.execute(delete(Match).where(Match.id == key))
            await session.execute(delete(User).where(User.id.in_(fans)))
        await db.dispose()


async def tick(sessions, key):
    async with sessions() as session:
        return await coordinator.tick(session, key)


async def submit(sessions, key, user, innings=1, over=1, bucket=Bucket.LOW, cycle=None):
    async with sessions() as session:
        return await submit_prediction(
            session, key, user, innings=innings, over=over, bucket=bucket, cycle=cycle
        )


def scripted(monkeypatch, outcomes):
    deliveries = iter(outcomes)

    def generate(state, *, seed):
        bowler = state.bowling_team.players[-1 - (state.legal_balls // 6) % 5]
        return Delivery(bowler, **next(deliveries))

    monkeypatch.setattr(engine, "generate_delivery", generate)


def test_http_prediction_contract(local, monkeypatch):
    async def check():
        async with game(local) as (sessions, key, fans):

            def identity(request):
                assert request.headers["Authorization"] == "Bearer fan-token"
                return httpx.Response(200, json={"id": str(fans[0]), "email": "fan@example.com"})

            monkeypatch.setattr(
                "app.main.create_auth_client",
                lambda settings: httpx.AsyncClient(
                    base_url="https://example.test/auth/v1/",
                    transport=httpx.MockTransport(identity),
                ),
            )
            path = f"/api/matches/{key}/predictions"
            window = f"/api/matches/{key}/prediction-window"
            body = {"innings": 1, "over": 1, "bucket": "6-10"}
            with TestClient(create_app()) as client:
                assert client.post(path, json=body).status_code == 401
                response = client.get(window)
                assert response.json() == {"cycle": 1, "innings": 1, "over": 1}
                assert response.headers["cache-control"] == "no-store"
                client.headers["Authorization"] = "Bearer fan-token"
                assert client.post("/api/matches/missing/predictions", json=body).status_code == 404
                assert client.post(path, json={**body, "bucket": "7+"}).status_code == 422
                assert client.post(path, json={**body, "over": 2}).status_code == 409
                assert client.post(path + "?cycle=2", json=body).status_code == 409
                accepted = client.post(path, json=body)
                assert accepted.status_code == 200 and accepted.json() == {**body, "cycle": 1}
                assert accepted.headers["cache-control"] == "no-store"
                assert client.post(path, json={**body, "bucket": "11+"}).status_code == 409
                await tick(sessions, key)
                assert client.get(window).json() == {"cycle": 1, "innings": 1, "over": 2}
                assert client.post(path, json=body).status_code == 409
                async with sessions.begin() as session:
                    await session.execute(
                        update(Match).where(Match.id == key).values(status="completed")
                    )
                assert client.get(window).status_code == 409
                assert client.post(path, json={**body, "over": 2}).status_code == 409

    asyncio.run(check())


def test_concurrent_picks_and_constraints(local):
    async def check():
        async with game(local) as (sessions, key, fans):
            results = await asyncio.gather(
                *(submit(sessions, key, fans[0]) for _ in range(12)), return_exceptions=True
            )
            assert results.count(Window(1, 1, 1)) == 1
            assert sum(isinstance(result, DuplicatePrediction) for result in results) == 11
            async with sessions() as session:
                assert (
                    await session.scalar(
                        select(func.count())
                        .select_from(Prediction)
                        .where(Prediction.match_id == key)
                    )
                    == 1
                )
            for user, bucket in [(fans[0], "0-5"), (fans[1], "bad")]:
                with pytest.raises(IntegrityError):
                    async with sessions.begin() as session:
                        session.add(
                            Prediction(
                                match_id=key,
                                user_id=user,
                                cycle=1,
                                innings=1,
                                over_number=1,
                                bucket=bucket,
                            )
                        )

    asyncio.run(check())


@pytest.mark.parametrize("fan_first", [False, True])
@pytest.mark.parametrize("extra", [Extras(wides=1), Extras(no_balls=1)])
def test_race_at_illegal_first_delivery(local, monkeypatch, fan_first, extra):
    scripted(monkeypatch, [{"extras": extra}])

    async def check():
        async with game(local) as (sessions, key, fans):
            # Pause the winner inside its transaction and observe the real PostgreSQL lock wait.
            locked = asyncio.Event()
            release = asyncio.Event()
            module, name = (
                (service, "insert_prediction") if fan_first else (coordinator, "_restore")
            )
            original = getattr(module, name)
            pid = None

            async def pause(session, *args, **kwargs):
                nonlocal pid
                pid = await session.scalar(select(func.pg_backend_pid()))
                locked.set()
                await release.wait()
                return await original(session, *args, **kwargs)

            monkeypatch.setattr(module, name, pause)
            first = asyncio.create_task(
                submit(sessions, key, fans[0]) if fan_first else tick(sessions, key)
            )
            try:
                async with asyncio.timeout(5):
                    await locked.wait()
                    second = asyncio.create_task(
                        tick(sessions, key) if fan_first else submit(sessions, key, fans[0])
                    )
                    async with sessions() as observer:
                        while not await observer.scalar(
                            text(
                                "SELECT EXISTS (SELECT FROM pg_stat_activity "
                                "WHERE :pid = ANY(pg_blocking_pids(pid)))"
                            ),
                            {"pid": pid},
                        ):
                            await observer.commit()
                            await asyncio.sleep(0.01)
            finally:
                release.set()
            await first
            if fan_first:
                assert (await second).advanced
            else:
                with pytest.raises(WindowClosed):
                    await second
            async with sessions() as session:
                ball = await session.get(Ball, (key, 1))
                assert not ball.details["legal"] and ball.details["score"]["overs"] == "0.0"
                assert await open_window(session, key) == Window(1, 1, 2)
                saved = await session.get(Prediction, (key, 1, 1, 1, fans[0]))
                assert (saved is not None) == fan_first
            with pytest.raises(WindowClosed):
                await submit(sessions, key, fans[1])
            await submit(sessions, key, fans[1], over=2)

    asyncio.run(check())


def test_atomic_settlement_counts_extras_and_cannot_award_twice(local, monkeypatch):
    scripted(monkeypatch, [{"extras": Extras(wides=1)}, {"bat_runs": 4}] + [{}] * 6)

    async def check():
        async with game(local) as (sessions, key, fans):
            for user, bucket in zip(fans, Bucket, strict=True):
                await submit(sessions, key, user, bucket=bucket)
            for _ in range(6):
                await tick(sessions, key)

            async def fail_after_scoring(*args, **kwargs):
                await settle_predictions(*args, **kwargs)
                raise RuntimeError("fail before commit")

            with monkeypatch.context() as patch:
                patch.setattr(coordinator, "settle_predictions", fail_after_scoring)
                with pytest.raises(RuntimeError, match="fail before commit"):
                    await tick(sessions, key)
            async with sessions() as session:
                assert (await session.get(Match, key)).last_seq == 6
                assert await session.get(Ball, (key, 7)) is None
                picks = (
                    await session.scalars(select(Prediction).where(Prediction.match_id == key))
                ).all()
                assert len(picks) == 3
                assert all(p.points is None and p.settled_seq is None for p in picks)

            assert (await tick(sessions, key)).last_seq == 7
            async with sessions.begin() as session:
                # Even a conflicting retry cannot rewrite an already settled outcome.
                await settle_predictions(
                    session, key, Window(1, 1, 1), 7, completed_runs=11, innings_complete=False
                )
            async with sessions() as session:
                for user, expected in zip(fans, [10, 3, 0], strict=True):
                    pick = await session.get(Prediction, (key, 1, 1, 1, user))
                    assert (pick.settled_seq, pick.actual_runs, pick.points) == (7, 5, expected)
            # The next over stays open between the sixth legal ball and its first delivery.
            await submit(sessions, key, fans[0], over=2)

    asyncio.run(check())


def test_chase_ending_on_wide_voids_unfinished_and_unplayed_overs(local, monkeypatch):
    scripted(monkeypatch, [{}] * 13 + [{"extras": Extras(wides=1)}, {}])

    async def check():
        async with game(local) as (sessions, key, fans):
            fan = fans[0]
            await submit(sessions, key, fan, cycle=1)
            for _ in range(6):
                await tick(sessions, key)
            await submit(sessions, key, fan, over=2)
            await tick(sessions, key)
            # The first over of the chase opens while the last over is being bowled.
            await submit(sessions, key, fan, innings=2)
            for _ in range(6):
                await tick(sessions, key)
            await submit(sessions, key, fan, innings=2, over=2)
            await tick(sessions, key)
            async with sessions() as session:
                assert await open_window(session, key) == Window(2, 1, 1)
                for over in (1, 2):
                    completed = await session.get(Prediction, (key, 1, 1, over, fan))
                    assert (completed.points, completed.actual_runs) == (10, 0)
                    void = await session.get(Prediction, (key, 1, 2, over, fan))
                    assert (void.settled_seq, void.points, void.actual_runs) == (14, None, None)
            with pytest.raises(WindowClosed):
                await submit(sessions, key, fan, cycle=1)
            await submit(sessions, key, fan, cycle=2)
            await tick(sessions, key)
            async with sessions() as session:
                assert (await session.get(Prediction, (key, 2, 1, 1, fan))).settled_seq is None
                assert (await session.get(Prediction, (key, 1, 1, 1, fan))).points == 10

    asyncio.run(check())


def test_public_rankings_and_private_history(local, monkeypatch):
    scripted(monkeypatch, [{}] * 12 + [{"extras": Extras(wides=1)}, {}])

    async def check():
        async with game(local) as (sessions, key, fans):
            async with sessions.begin() as session:
                for i, user in enumerate(fans):
                    await session.execute(
                        update(User).where(User.id == user).values(name=f"Fan {i}")
                    )

            def identity(request):
                assert request.headers["Authorization"] == "Bearer private-token"
                return httpx.Response(200, json={"id": str(fans[0]), "email": "fan@example.com"})

            monkeypatch.setattr(
                "app.main.create_auth_client",
                lambda _: httpx.AsyncClient(
                    base_url="https://example.test/auth/v1/",
                    transport=httpx.MockTransport(identity),
                ),
            )
            path = f"/api/matches/{key}"
            board = path + "/leaderboard"
            mine = path + "/predictions/me"
            headers = {"Authorization": "Bearer private-token"}
            with TestClient(create_app()) as client:
                assert client.get(mine).status_code == 401
                assert client.get("/api/matches/missing/leaderboard").status_code == 404
                assert client.get(board + "?limit=101").status_code == 422
                assert client.get(board + "?cycle=2").status_code == 404
                assert client.get(board).json()["entries"] == []
                for fan, bucket in zip(fans, Bucket, strict=True):
                    await submit(sessions, key, fan, bucket=bucket)
                pending = client.get(mine, headers=headers)
                assert pending.headers["cache-control"] == "private, no-store"
                assert pending.json()["accuracy"] is None
                assert pending.json()["predictions"][0]["status"] == "pending"
                for _ in range(6):
                    await tick(sessions, key)
                rows = client.get(board).json()["entries"]
                assert [row["points"] for row in rows] == [10, 3, 0]
                assert rows[0] == dict(
                    rank=1, name="Fan 0", points=10, scored=1, correct=1, accuracy=100
                )
                assert client.get(board + "?offset=1&limit=1").json()["entries"] == rows[1:2]
                await submit(sessions, key, fans[0], over=2, bucket=Bucket.MIDDLE)
                await tick(sessions, key)
                await submit(sessions, key, fans[0], innings=2)
                for _ in range(6):
                    await tick(sessions, key)
                personal = client.get(mine + f"?user_id={fans[1]}", headers=headers).json()
                assert personal["scored"] == 2 and personal["points"] == 13
                assert personal["correct"] == 1 and personal["accuracy"] == 50
                assert [p["status"] for p in personal["predictions"]] == [
                    "void",
                    "scored",
                    "scored",
                ]
                assert client.get(board).json()["entries"][0]["accuracy"] == 50
                await tick(sessions, key)
                assert client.get(board).json()["entries"] == []
                assert client.get(mine, headers=headers).json()["predictions"] == []
                assert client.get(mine + "?cycle=1", headers=headers).json() == personal
                assert client.get(board + "?cycle=1").json()["entries"][0]["points"] == 13

    asyncio.run(check())


def test_tie_breaks_use_submission_time_then_user_id(local, monkeypatch):
    scripted(monkeypatch, [{}] * 6)

    async def check():
        async with game(local) as (sessions, key, fans):
            for fan in sorted(fans, reverse=True):
                await submit(sessions, key, fan)
            async with sessions.begin() as session:
                for i, user in enumerate(sorted(fans)):
                    await session.execute(
                        update(User).where(User.id == user).values(name=f"Fan {i}")
                    )
                await session.execute(
                    update(Prediction)
                    .where(Prediction.match_id == key, Prediction.user_id != max(fans))
                    .values(submitted_at=func.statement_timestamp())
                )
            for _ in range(6):
                await tick(sessions, key)
            with TestClient(create_app()) as client:
                rows = client.get(f"/api/matches/{key}/leaderboard").json()["entries"]
                assert [r["name"] for r in rows] == ["Fan 2", "Fan 0", "Fan 1"]

    asyncio.run(check())


def test_live_leaderboard_after_commit_and_reconnect(local, monkeypatch):
    from app.realtime import match_rooms

    monkeypatch.setattr(match_rooms, "RECOVERY_SECONDS", 0.05)
    scripted(monkeypatch, [{}] * 6 + [{"extras": Extras(wides=1)}, {}])

    async def check():
        async with game(local, overs=1) as (sessions, key, fans):
            await submit(sessions, key, fans[0])
            for _ in range(5):
                await tick(sessions, key)
            async with serve() as (base, _), asyncio.timeout(10):
                path = f"{base}/ws?matchId={key}&since=5"
                async with (
                    httpx.AsyncClient(
                        base_url=base.replace("ws://", "http://"), trust_env=False
                    ) as client,
                    connect(path + "&leaderboard=1", proxy=None) as first,
                    connect(path + "&leaderboard=1", proxy=None) as second,
                    connect(path, proxy=None) as plain,
                ):
                    for stream in (first, second):
                        initial = json.loads(await stream.recv())
                        assert initial["type"] == "leaderboard" and initial["entries"] == []
                    await tick(sessions, key)
                    for stream in (plain, first, second):
                        assert json.loads(await stream.recv())["seq"] == 6
                    expected = (await client.get(f"/api/matches/{key}/leaderboard")).json()
                    assert expected["entries"][0]["points"] == 10
                    for stream in (first, second):
                        assert json.loads(await stream.recv()) == {
                            "type": "leaderboard",
                            "version": 1,
                            **expected,
                        }
                    await tick(sessions, key)
                    assert json.loads(await plain.recv())["seq"] == 7
                    assert json.loads(await first.recv())["seq"] == 7
                    assert json.loads(await first.recv())["through_seq"] == 7
                    await tick(sessions, key)
                    assert json.loads(await first.recv())["seq"] == 8
                    reset = json.loads(await first.recv())
                    assert reset["cycle"] == 2 and reset["entries"] == []
                async with connect(path + "&leaderboard=1", proxy=None) as resumed:
                    assert [json.loads(await resumed.recv())["seq"] for _ in range(3)] == [6, 7, 8]
                    assert json.loads(await resumed.recv()) == reset

    asyncio.run(check())
