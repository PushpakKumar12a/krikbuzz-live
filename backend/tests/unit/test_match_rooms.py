import asyncio
from contextlib import asynccontextmanager

import pytest
from redis.exceptions import ConnectionError as RedisUnavailable

from app.realtime.broadcaster import listen
from app.realtime.match_rooms import Room
from app.realtime.websocket import ConnectionLimit, InvalidSubscription, subscription


def test_overflow_only_disconnects_the_slow_client():
    slow, fast = asyncio.Queue(1), asyncio.Queue(1)
    room = Room(queues={slow, fast})
    for seq in range(1, 4):
        room.broadcast({"seq": seq})
        assert fast.get_nowait()["seq"] == seq
    assert slow.get_nowait() is None
    assert room.queues == {fast}


@pytest.mark.parametrize("cursor", [-1, 1.5, True, "1e3", 2**63, None, "٠"])
def test_invalid_cursor(cursor):
    with pytest.raises(InvalidSubscription):
        subscription("demo", cursor)


def test_connection_limit_is_per_host_and_expires(monkeypatch):
    limit = ConnectionLimit()
    assert all(limit.allow("one") for _ in range(120))
    assert not limit.allow("one")
    assert limit.allow("two")
    monkeypatch.setattr("app.realtime.websocket.monotonic", lambda: limit.started + 11)
    assert limit.allow("one")


def test_listener_recovers_after_failure_and_ignores_malformed_payloads():
    async def check():
        class Broker:
            attempts = 0
            messages = iter(
                [
                    {"type": "subscribe"},
                    {"type": "message", "data": "bad json"},
                    {"type": "message", "data": '["demo",true]'},
                    {"type": "message", "data": '["demo",2]'},
                ]
            )

            @asynccontextmanager
            async def pubsub(self):
                yield self

            async def subscribe(self, *channels):
                self.attempts += 1
                if self.attempts == 1:
                    raise RedisUnavailable

            async def get_message(self, timeout):
                if message := next(self.messages, None):
                    return message
                await asyncio.Event().wait()

        redis = Broker()
        ready = asyncio.Event()
        events = asyncio.Queue()
        task = asyncio.create_task(listen(redis, ready, lambda *args: events.put_nowait(args)))
        try:
            assert await asyncio.wait_for(events.get(), 2) == ("demo", 2)
            assert redis.attempts == 2 and ready.is_set()
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        assert not ready.is_set()

    asyncio.run(check())


def test_browser_leaving_during_upgrade_releases_subscription():
    from unittest.mock import AsyncMock, Mock

    from starlette.websockets import WebSocketDisconnect

    from app.realtime.websocket import websocket

    released = False

    @asynccontextmanager
    async def subscribe(*args, **kwargs):
        nonlocal released
        try:
            yield None
        finally:
            released = True

    ws = Mock()
    ws.headers.getlist.return_value = []
    ws.query_params = {"matchId": "demo", "leaderboard": "1"}
    ws.app.state.hub.subscribe = subscribe
    ws.accept = AsyncMock(side_effect=OSError)
    ws.close = AsyncMock(side_effect=WebSocketDisconnect(1006))
    asyncio.run(websocket(ws))
    assert released
    ws.close.assert_awaited_once_with(code=1013)


def test_listener_routes_vote_notices_only_on_match_hub():
    async def check():
        for is_chat in (False, True):

            class Broker:
                messages = iter(
                    [
                        {"type": "subscribe"},
                        {"type": "message", "data": '["demo","fans"]'},
                        {"type": "message", "data": '["demo",3]'},
                    ]
                )

                @asynccontextmanager
                async def pubsub(self):
                    yield self

                async def subscribe(self, *channels):
                    pass

                async def get_message(self, timeout):
                    if message := next(self.messages, None):
                        return message
                    await asyncio.Event().wait()

            ready = asyncio.Event()
            balls = asyncio.Queue()
            votes = []
            task = asyncio.create_task(
                listen(
                    Broker(),
                    ready,
                    lambda *args, q=balls: q.put_nowait(args),
                    chat=is_chat,
                    notify_votes=votes.append,
                )
            )
            try:
                assert await asyncio.wait_for(balls.get(), 2) == ("demo", 3)
                assert votes == ([] if is_chat else ["demo"])
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    asyncio.run(check())


def test_publish_votes_and_chat_tolerate_timeouts():
    from unittest.mock import AsyncMock

    from app.realtime.broadcaster import publish_chat, publish_votes

    async def check():
        redis = AsyncMock()
        redis.publish.side_effect = TimeoutError
        await publish_votes(redis, "demo")
        await publish_chat(redis, "demo", 1)
        assert redis.publish.await_count == 2

    asyncio.run(check())
