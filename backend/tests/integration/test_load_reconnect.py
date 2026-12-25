"""Load benchmark: 50 native WS clients across 2 servers with random reconnect replay."""

import asyncio
import json
import os
import random
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime
from statistics import quantiles
from uuid import uuid4

import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker
from websockets.asyncio.client import connect

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.infrastructure.redis.client import create_redis_client
from app.modules.commentary.models import BallCommentary, InningsSummary
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.realtime import broadcaster, match_rooms
from app.simulator import coordinator
from tests.integration.server import serve


@asynccontextmanager
async def _load_match(settings: Settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    match_id = f"load-{uuid4().hex[:10]}"
    try:
        async with sessions.begin() as session:
            session.add(Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=20))
        yield match_id, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(InningsSummary).where(InningsSummary.match_id == match_id))
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == match_id))
            await session.execute(delete(Ball).where(Ball.match_id == match_id))
            await session.execute(delete(Match).where(Match.id == match_id))
        await engine.dispose()


def test_fifty_clients_two_servers_with_random_reconnect_replay(monkeypatch):
    db_url = os.getenv("TEST_DATABASE_URL")
    redis_url = os.getenv("TEST_REDIS_URL")
    if not db_url or not redis_url:
        pytest.skip("Set TEST_DATABASE_URL and TEST_REDIS_URL for the 50-client Redis benchmark")
    settings = Settings(_env_file=None, database_url=db_url, redis_url=redis_url)
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")

    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    monkeypatch.setattr(broadcaster, "CHANNEL", "krikbuzz:load:" + uuid4().hex)
    monkeypatch.setattr(match_rooms, "RECOVERY_SECONDS", 60)

    async def run():
        total_balls = 6
        total_clients = 50
        rng = random.Random(42)
        disconnect_set = set(rng.sample(range(total_clients), 15))
        seen: list[list[int]] = [[] for _ in range(total_clients)]
        latencies_ms: list[float] = []

        async with _load_match(settings) as (match_id, sessions), AsyncExitStack() as stack:
            redis = create_redis_client(settings)
            stack.push_async_callback(redis.aclose)
            await redis.ping()

            servers = [await stack.enter_async_context(serve()) for _ in range(2)]
            sockets = list(
                await asyncio.gather(
                    *(
                        connect(f"{servers[i % 2][0]}/ws?matchId={match_id}&since=0", proxy=None)
                        for i in range(total_clients)
                    )
                )
            )
            try:
                for _, hub in servers:
                    await asyncio.wait_for(hub.ready.wait(), 5)

                async def recv_ball(idx: int, expected_seq: int) -> None:
                    raw = await asyncio.wait_for(sockets[idx].recv(), 5)
                    received_at = datetime.now(UTC)
                    event = json.loads(raw)
                    assert event["type"] == "ball"
                    assert event["match_id"] == match_id
                    assert event["seq"] == expected_seq
                    seen[idx].append(event["seq"])
                    latencies_ms.append(
                        (received_at - datetime.fromisoformat(event["recorded_at"])).total_seconds()
                        * 1000
                    )

                for seq in range(1, total_balls + 1):
                    if seq == 4:
                        # Drop 15 random clients before seq 4 (after seq 3).
                        await asyncio.gather(*(sockets[i].close() for i in disconnect_set))
                    async with sessions() as session:
                        assert (await coordinator.tick(session, match_id)).advanced
                    active = [
                        i
                        for i in range(total_clients)
                        if not (seq >= 4 and seq <= 5 and i in disconnect_set)
                    ]
                    await asyncio.gather(
                        broadcaster.publish_pending(sessions, redis, match_id=match_id),
                        *(recv_ball(i, seq) for i in active),
                    )
                    if seq == 5:
                        # Reconnect dropped clients to the opposite server with their last seq=3.
                        reopened = await asyncio.gather(
                            *(
                                connect(
                                    f"{servers[(i + 1) % 2][0]}/ws?matchId={match_id}&since=3",
                                    proxy=None,
                                )
                                for i in sorted(disconnect_set)
                            )
                        )
                        for i, ws in zip(sorted(disconnect_set), reopened, strict=True):
                            sockets[i] = ws
                        for i in sorted(disconnect_set):
                            for replay_seq in (4, 5):
                                event = json.loads(await asyncio.wait_for(sockets[i].recv(), 5))
                                assert event["type"] == "ball" and event["seq"] == replay_seq
                                seen[i].append(event["seq"])
            finally:
                await asyncio.gather(*(ws.close() for ws in sockets), return_exceptions=True)

        for idx in range(total_clients):
            assert seen[idx] == list(range(1, total_balls + 1)), f"client {idx} saw {seen[idx]}"

        pct = quantiles(latencies_ms, n=100, method="inclusive")
        print(
            f"live_deliveries={len(latencies_ms)} reconnect_clients={len(disconnect_set)} "
            f"p50={pct[49]:.1f}ms p95={pct[94]:.1f}ms p99={pct[98]:.1f}ms "
            f"max={max(latencies_ms):.1f}ms"
        )
        assert max(latencies_ms) <= 1000

    asyncio.run(run())
