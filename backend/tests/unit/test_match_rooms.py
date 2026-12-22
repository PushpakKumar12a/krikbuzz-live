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

            async def subscribe(self, channel):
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
