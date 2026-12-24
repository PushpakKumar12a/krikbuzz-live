"""Opt in with TEST_DATABASE_URL. The two-server check also requires TEST_REDIS_URL."""

import asyncio
import json
import os
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime
from statistics import quantiles
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from redis.exceptions import ConnectionError as RedisUnavailable
from sqlalchemy import delete
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker
from starlette.websockets import WebSocketDisconnect
from websockets.asyncio.client import connect

from app.ai.providers.groq import Groq
from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.infrastructure.redis.client import create_redis_client
from app.main import create_app
from app.modules.chat import repository as chat_repository
from app.modules.chat.models import ChatMessage, ChatRoom
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.realtime import broadcaster, match_rooms
from app.simulator.coordinator import tick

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
            await session.execute(delete(ChatMessage).where(ChatMessage.match_id == key))
            await session.execute(delete(ChatRoom).where(ChatRoom.match_id == key))
            await session.execute(delete(Ball).where(Ball.match_id == key))
            await session.execute(delete(Match).where(Match.id == key))
        await engine.dispose()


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


@asynccontextmanager
async def chat_fan(settings, monkeypatch):
    fan = uuid4()

    def identity(request):
        assert request.headers["Authorization"] == "Bearer test-fan"
        return httpx.Response(
            200,
            json={
                "id": str(fan),
                "email": "private@example.test",
                "user_metadata": {"name": "Tester"},
            },
        )

    def verdict(request):
        message = json.loads(json.loads(request.content)["messages"][1]["content"])["text"]
        if message == "unavailable":
            return httpx.Response(429)
        content = json.dumps({"allow": message != "blocked"})
        return httpx.Response(
            200, json={"choices": [{"finish_reason": "stop", "message": {"content": content}}]}
        )

    def mock_client(handler):
        return httpx.AsyncClient(
            base_url="https://example.test/", transport=httpx.MockTransport(handler)
        )

    monkeypatch.setattr("app.main.create_auth_client", lambda _: mock_client(identity))
    monkeypatch.setattr(
        "app.main.create_provider",
        lambda *_, **__: Groq(mock_client(verdict), "openai/gpt-oss-20b"),
    )
    engine = create_engine(settings)
    try:
        yield {"Authorization": "Bearer test-fan"}
    finally:
        async with engine.begin() as conn:
            await conn.execute(delete(User).where(User.id == fan))
        await engine.dispose()


def test_fan_votes_are_private_unique_and_scoped_to_the_current_over(local, monkeypatch):
    from app.simulator import coordinator

    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)

    async def check():
        async with (
            chat_fan(local, monkeypatch) as auth,
            fixture_match(local) as (key, sessions),
            serve() as (base, _),
            httpx.AsyncClient(base_url=base.replace("ws://", "http://"), trust_env=False) as client,
        ):
            path = f"/api/matches/{key}/fan-votes"
            reaction = {"cycle": 1, "innings": 1, "over": 1, "choice": "fire"}
            poll = {"cycle": 1, "choice": "home"}
            assert (await client.post(path, json=poll)).status_code == 401
            assert (await client.get(path + "/me?cycle=1")).status_code == 401
            client.headers.update(auth)
            assert (await client.post(path, json=poll)).status_code == 409
            async with sessions() as session:
                await tick(session, key)
            for bad in [
                dict(poll, user_id="fake"),
                dict(poll, choice="fire"),
                dict(reaction, choice="free text"),
                dict(reaction, over=True),
            ]:
                assert (await client.post(path, json=bad)).status_code == 422
            for stale in [dict(poll, cycle=2), dict(reaction, over=2), dict(reaction, innings=2)]:
                assert (await client.post(path, json=stale)).status_code == 409
            url = f"{base}/ws?matchId={key}&since=1"
            async with (
                connect(url + "&fans=1", proxy=None) as ws,
                connect(url, proxy=None) as plain,
                asyncio.timeout(12),
            ):
                first = json.loads(await ws.recv())
                assert first["type"] == "fans" and sum(first["counts"].values()) == 0
                responses = await asyncio.gather(
                    *(client.post(path, json=reaction) for _ in range(3))
                )
                assert sorted(r.status_code for r in responses) == [200, 409, 409]
                event = json.loads(await ws.recv())
                assert event["counts"]["fire"] == 1 and "user_id" not in event
                assert (await client.post(path, json=poll)).status_code == 200
                assert (await client.post(path, json=dict(poll, choice="away"))).status_code == 409
                assert json.loads(await ws.recv())["counts"]["home"] == 1
                personal = await client.get(path + "/me?cycle=1")
                assert sorted(personal.json(), key=lambda v: v["choice"]) == [reaction, poll]
                for _ in range(20):
                    async with sessions() as session:
                        result = await tick(session, key)
                        ball = await session.get(Ball, (key, result.last_seq))
                        if ball.over_number == 2:
                            break
                assert ball.over_number == 2
                assert json.loads(await plain.recv())["seq"] == 2
                assert (await client.post(path, json=reaction)).status_code == 409
            async with (
                connect(f"{base}/ws?matchId={key}&since={ball.seq}&fans=1", proxy=None) as replay,
                asyncio.timeout(5),
            ):
                latest = json.loads(await replay.recv())
                assert latest["over"] == 2 and latest["counts"]["fire"] == 0
                assert latest["counts"]["home"] == 1
                assert (await client.post(path, json=dict(reaction, over=2))).status_code == 200

    asyncio.run(check())


def test_fan_votes_wake_another_instance(local, monkeypatch):
    uri = os.getenv("TEST_REDIS_URL")
    if not uri:
        pytest.skip("Requires TEST_REDIS_URL")
    settings = Settings(_env_file=None, database_url=local.database_url, redis_url=uri)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(broadcaster, "CHANNEL", "krikbuzz:check:" + uuid4().hex)
    monkeypatch.setattr(match_rooms, "VOTE_RECOVERY_SECONDS", 60)

    async def check():
        async with (
            chat_fan(settings, monkeypatch) as auth,
            fixture_match(settings) as (key, sessions),
            serve() as (first, _),
            serve() as (second, _),
            httpx.AsyncClient(headers=auth, timeout=8, trust_env=False) as client,
        ):
            async with sessions() as session:
                await tick(session, key)
            async with (
                connect(f"{first}/ws?matchId={key}&since=1&fans=1", proxy=None) as viewer,
                asyncio.timeout(10),
            ):
                assert json.loads(await viewer.recv())["counts"]["away"] == 0
                url = second.replace("ws://", "http://") + f"/api/matches/{key}/fan-votes"
                response = await client.post(url, json={"cycle": 1, "choice": "away"})
                assert response.status_code == 200
                assert json.loads(await viewer.recv())["counts"]["away"] == 1

    asyncio.run(check())


def test_chat_contract_and_replay(local, monkeypatch):
    redis = AsyncMock()
    redis.eval.return_value = 0
    redis.publish.side_effect = RedisUnavailable()

    # Replace the limiter and publisher only. Exercise room recovery without a subscriber.
    async def check():
        async with (
            chat_fan(local, monkeypatch) as auth,
            fixture_match(local) as (key, _),
            fixture_match(local) as (other, _),
        ):
            path = f"/api/matches/{key}/chat"
            with TestClient(create_app()) as client:
                client.app.state.redis = redis
                assert client.post(path, json={"text": "nice"}).status_code == 401
                client.headers.update(auth)
                assert (
                    client.post("/api/matches/missing/chat", json={"text": "hello"}).status_code
                    == 404
                )
                for bad in [
                    {"text": " "},
                    {"text": "secret", "name": "spoof"},
                    {"text": "a" * 401},
                ]:
                    response = client.post(path, json=bad)
                    assert response.status_code == 422 and "secret" not in response.text
                assert client.get(path + "?limit=101").status_code == 422
                assert client.post(path, json={"text": "blocked"}).status_code == 422
                assert client.post(path, json={"text": "unavailable"}).status_code == 503
                redis.eval.return_value = 4
                limited = client.post(path, json={"text": "hello"})
                assert limited.status_code == 429 and limited.headers["retry-after"] == "4"
                redis.eval.return_value = 0
                original = chat_repository.append

                async def fail_before_commit(*args):
                    await original(*args)
                    raise SQLAlchemyError("forced rollback")

                with monkeypatch.context() as fault:
                    fault.setattr(chat_repository, "append", fail_before_commit)
                    assert client.post(path, json={"text": "rollback"}).status_code == 503
                assert not client.get(path).json()["messages"]
                redis.publish.assert_not_awaited()

                events = []
                for i in range(3):
                    response = client.post(path, json={"text": f"  Shot {i}!  "})
                    assert response.status_code == 200
                    event = response.json()
                    assert event["type"] == "chat" and event["seq"] == i + 1
                    assert event["name"] == "Tester" and event["text"] == f"Shot {i}!"
                    assert "email" not in event and "user_id" not in event
                    events.append(event)
                assert redis.publish.await_count == 3
                assert client.get(f"/api/matches/{other}/chat").json()["messages"] == []
                assert client.get(path + "?limit=2").json() == {
                    "messages": events[1:],
                    "next_before": 2,
                }
                assert client.get(path + "?before=2").json() == {
                    "messages": events[:1],
                    "next_before": None,
                }
                assert client.get(f"/api/matches/{key}/balls?since=0").json() == {"balls": []}
            # A fresh process must be able to replay even if the original publisher failed.
            async with (
                serve() as (base, _),
                connect(f"{base}/ws?matchId={key}&feed=chat&since=1", proxy=None) as ws,
                asyncio.timeout(5),
            ):
                assert [json.loads(await ws.recv()) for _ in range(2)] == events[1:]

    asyncio.run(check())


def test_chat_cross_instance_limit_and_broadcast(local, monkeypatch):
    uri = os.getenv("TEST_REDIS_URL")
    if not uri:
        pytest.skip("Requires TEST_REDIS_URL")
    settings = Settings(_env_file=None, database_url=local.database_url, redis_url=uri)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(broadcaster, "CHAT_CHANNEL", "krikbuzz:check:" + uuid4().hex)
    monkeypatch.setattr(match_rooms, "RECOVERY_SECONDS", 60)

    async def check():
        async with (
            chat_fan(settings, monkeypatch) as auth,
            fixture_match(settings) as (key, _),
            serve() as (first, _),
            serve() as (second, _),
            httpx.AsyncClient(headers=auth, timeout=8, trust_env=False) as client,
            connect(f"{first}/ws?matchId={key}&feed=chat&since=0", proxy=None) as native,
            connect(f"{second}/api/socket.io/?EIO=4&transport=websocket", proxy=None) as sio,
        ):
            async with asyncio.timeout(15):
                await sio.recv()
                await sio.send("40" + json.dumps({"matchId": key, "feed": "chat", "since": 0}))
                assert (await sio.recv()).startswith("40")
                paths = [
                    url.replace("ws://", "http://") + f"/api/matches/{key}/chat"
                    for url in (first, second)
                ]

                async def check_both(message):
                    assert json.loads(await native.recv()) == message
                    ack, packet = (await sio.recv()).split("[", 1)
                    assert json.loads("[" + packet) == ["chat", message]
                    await sio.send("43" + ack[2:] + "[]")

                # A single write on server two must wake server one without a local write.
                first_post = await client.post(paths[1], json={"text": "Opening ball"})
                assert first_post.status_code == 200
                await check_both(first_post.json())
                replies = await asyncio.gather(
                    *(client.post(paths[i % 2], json={"text": f"Shot {i}"}) for i in range(9))
                )
                assert sorted(r.status_code for r in replies) == [200] * 4 + [429] * 5
                saved = (await client.get(paths[0])).json()["messages"]
                assert [m["seq"] for m in saved] == [1, 2, 3, 4, 5]
                for message in saved[1:]:
                    await check_both(message)

    asyncio.run(check())
