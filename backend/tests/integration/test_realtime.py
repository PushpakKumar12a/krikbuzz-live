"""Opt in with TEST_DATABASE_URL. The two-server check also requires TEST_REDIS_URL."""

import asyncio
import json
import os
import socket
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime
from statistics import quantiles
from uuid import uuid4

import pytest
import uvicorn
from fastapi.testclient import TestClient
from redis.exceptions import ConnectionError as RedisUnavailable
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker
from starlette.websockets import WebSocketDisconnect
from websockets.asyncio.client import connect

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.infrastructure.redis.client import create_redis_client
from app.main import create_app
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.realtime import broadcaster, match_rooms
from app.simulator.coordinator import tick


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
            await session.execute(delete(Ball).where(Ball.match_id == key))
            await session.execute(delete(Match).where(Match.id == key))
        await engine.dispose()


@asynccontextmanager
async def serve():
    app = create_app()
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    if task.done():
                        await task
                        pytest.fail("Server exited before startup")
                    await asyncio.sleep(0.01)
            yield f"ws://127.0.0.1:{port}", app.state.hub
        finally:
            server.should_exit = True
            await asyncio.wait_for(task, 5)


def test_two_servers_fifty_clients(local, monkeypatch):
    url = os.getenv("TEST_REDIS_URL")
    if not url:
        pytest.skip("Set TEST_REDIS_URL to opt in to the Redis broadcast check")
    settings = Settings(_env_file=None, database_url=local.database_url, redis_url=url)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(broadcaster, "CHANNEL", "krikbuzz:check:" + uuid4().hex)
    # Prevent the repair timer from masking a broken subscription.
    monkeypatch.setattr(match_rooms, "RECOVERY_SECONDS", 60)
    asyncio.run(check_delivery(settings))


async def check_delivery(settings):
    async with fixture_match(settings) as (key, sessions), AsyncExitStack() as stack:
        redis = create_redis_client(settings)
        stack.push_async_callback(redis.aclose)
        await redis.ping()
        servers = [await stack.enter_async_context(serve()) for _ in range(2)]
        clients = await asyncio.gather(
            *(
                stack.enter_async_context(
                    connect(f"{servers[i % 2][0]}/ws?matchId={key}&since=0", proxy=None)
                )
                for i in range(50)
            )
        )
        for _, hub in servers:
            await asyncio.wait_for(hub.ready.wait(), 5)
            assert len(hub.rooms[key].queues) == 25

        async def read(client, seq):
            event = json.loads(await asyncio.wait_for(client.recv(), 4))
            now = datetime.now(UTC)
            assert (event["type"], event["match_id"], event["seq"]) == ("ball", key, seq)
            return (now - datetime.fromisoformat(event["recorded_at"])).total_seconds() * 1000

        times = []
        for seq in range(1, 6):
            if seq > 1:
                await asyncio.sleep(2)
            async with sessions() as session:
                assert (await tick(session, key)).advanced
            results = await asyncio.gather(
                broadcaster.publish_pending(sessions, redis, match_id=key),
                *(read(client, seq) for client in clients),
            )
            times.extend(results[1:])
        percentiles = quantiles(times, n=100, method="inclusive")
        print(
            f"{len(times)}/250 p50={percentiles[49]:.1f} p95={percentiles[94]:.1f} "
            f"p99={percentiles[98]:.1f} max={max(times):.1f} ms"
        )
        assert len(times) == 250 and max(times) <= 1000


def test_invalid_subscriptions_and_origins(local):
    with TestClient(create_app()) as client:
        for path, headers in [
            ("/ws?matchId=demo", {"origin": "https://untrusted.example"}),
            ("/api/socket.io/?EIO=4&transport=websocket", {"origin": "null"}),
            ("/ws", {}),
            ("/ws?matchId=missing", {}),
            ("/ws?matchId=demo&since=-1", {}),
            ("/ws?matchId=demo&since=9223372036854775807", {}),
        ]:
            with (
                pytest.raises(WebSocketDisconnect) as exc,
                client.websocket_connect(path, headers=headers),
            ):
                pytest.fail("Rejected handshake unexpectedly succeeded")
            assert exc.value.code == 1008
        assert not client.app.state.hub.rooms


def test_outbox_retry_order_and_replay(local, monkeypatch):
    monkeypatch.setattr("app.simulator.coordinator.INTERVAL_SECONDS", 0)
    monkeypatch.setattr(match_rooms, "RECOVERY_SECONDS", 60)
    monkeypatch.setattr(match_rooms, "PAGE_SIZE", 2)
    asyncio.run(check_replay(local))


async def check_replay(settings):
    async with fixture_match(settings) as (key, sessions):
        hub = match_rooms.MatchHub(sessions, None)

        async def write():
            async with sessions() as session:
                return await tick(session, key)

        class Publisher:
            available = False

            async def publish(self, channel, payload):
                if not self.available:
                    raise RedisUnavailable
                match_id, seq = json.loads(payload)
                assert (match_id, seq) == (key, 6)
                # Duplicated and stale notifications never become extra balls.
                hub.notify(key, seq)
                hub.notify(key, seq)
                hub.notify(key, seq - 1)

        publisher = Publisher()
        for _ in range(4):
            await write()
        async with hub.subscribe(key, 1) as events:
            assert (await anext(events))["seq"] == 2
            await write()
            await broadcaster.publish_pending(sessions, publisher, match_id=key)
            async with sessions() as session:
                assert (await session.get(Ball, (key, 5))).pending_publish
            await write()
            publisher.available = True
            await broadcaster.publish_pending(sessions, publisher, match_id=key)
            async with sessions() as session:
                for seq in range(1, 7):
                    assert not (await session.get(Ball, (key, seq))).pending_publish
            async with asyncio.timeout(2):
                assert [(await anext(events))["seq"] for _ in range(4)] == [3, 4, 5, 6]
            assert not hub.rooms[key].wake.is_set()
            hub.notify("other", 1000)
            assert not hub.rooms[key].wake.is_set()
        assert not hub.rooms


def test_native_and_socketio_without_redis(local, monkeypatch):
    monkeypatch.setattr("app.simulator.coordinator.INTERVAL_SECONDS", 0)
    asyncio.run(check_transports(local))


async def check_transports(settings):
    async with fixture_match(settings) as (key, sessions), serve() as (base, hub):
        async with sessions() as session:
            await tick(session, key)
            await tick(session, key)
        async with (
            asyncio.timeout(8),
            connect(base + "/api/socket.io/?EIO=4&transport=websocket", proxy=None) as sio,
            connect(
                f"{base}/ws?matchId={key}&since=1", origin="http://localhost:3000", proxy=None
            ) as native,
        ):
            hello = await sio.recv()
            assert hello[0] == "0" and json.loads(hello[1:])["pingInterval"] == 20000
            await sio.send("40" + json.dumps({"matchId": key, "since": 1}))
            assert (await sio.recv()).startswith("40")
            for seq in (2, 3):
                if seq == 3:
                    async with sessions() as session:
                        await tick(session, key)  # no Redis notification
                event = json.loads(await native.recv())
                assert event["seq"] == seq
                packet = await sio.recv()
                ack, body = packet.split("[", 1)
                assert ack.startswith("42")
                assert json.loads("[" + body) == ["ball", event]
                await sio.send("43" + ack[2:] + "[]")
            assert len(hub.rooms[key].queues) == 2
            await native.send("ping")
            assert json.loads(await native.recv()) == {"type": "pong"}
            await native.send("not a command")
            await native.wait_closed()
            assert native.close_code == 1008
        async with asyncio.timeout(2):
            while hub.rooms:
                await asyncio.sleep(0.01)
        async with sessions() as session:
            await tick(session, key)
            await tick(session, key)
        async with connect(f"{base}/ws?matchId={key}&since=3", proxy=None) as resumed:
            async with asyncio.timeout(3):
                assert [json.loads(await resumed.recv())["seq"] for _ in range(2)] == [4, 5]

        async with (
            asyncio.timeout(5),
            connect(base + "/api/socket.io/?EIO=4&transport=websocket", proxy=None) as sio,
        ):
            await sio.recv()
            await sio.send("40" + json.dumps({"matchId": key, "since": 5, "leaderboard": True}))
            assert (await sio.recv()).startswith("40")
            ack, payload = (await sio.recv()).split("[", 1)
            name, snapshot = json.loads("[" + payload)
            assert name == snapshot["type"] == "leaderboard"
            assert snapshot["entries"] == [] and snapshot["through_seq"] == 5
            await sio.send("43" + ack[2:] + "[]")
