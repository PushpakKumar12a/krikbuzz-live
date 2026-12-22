"""One ordered database reader per active match, shared by both transports."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.realtime.broadcaster import listen

logger = logging.getLogger(__name__)
PAGE_SIZE = 128
QUEUE_SIZE = 32
RECOVERY_SECONDS = 0.6


class InvalidSubscription(Exception):
    pass


class FeedUnavailable(Exception):
    pass


@dataclass
class Room:
    queues: set[asyncio.Queue] = field(default_factory=set)
    wake: asyncio.Event = field(default_factory=asyncio.Event)
    cursor: int | None = None
    reader: asyncio.Task | None = None

    def broadcast(self, event: dict | None) -> None:
        for queue in tuple(self.queues):
            if queue.full():
                # Disconnect this consumer. It can resume from its own last applied sequence.
                self.queues.remove(queue)
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait(None)
            else:
                queue.put_nowait(event)


class MatchHub:
    def __init__(self, sessions: async_sessionmaker | None, redis: Redis | None):
        self.sessions = sessions
        self.redis = redis
        self.rooms: dict[str, Room] = {}
        self.listener: asyncio.Task | None = None
        self.ready = asyncio.Event()

    def notify(self, match_id: str, seq: int) -> None:
        room = self.rooms.get(match_id)
        if room and (room.cursor is None or seq > room.cursor):
            room.wake.set()

    async def _page(self, match_id: str, after: int, through: int | None = None) -> list[dict]:
        query = select(Ball).where(Ball.match_id == match_id, Ball.seq > after)
        if through is not None:
            query = query.where(Ball.seq <= through)
        async with self.sessions() as session:
            balls = await session.scalars(query.order_by(Ball.seq).limit(PAGE_SIZE))
            return [ball.event() for ball in balls]

    async def _read(self, match_id: str, room: Room) -> None:
        try:
            while True:
                # A missed Redis message must never leave a quiet room stale forever.
                try:
                    await asyncio.wait_for(room.wake.wait(), RECOVERY_SECONDS)
                except TimeoutError:
                    pass
                room.wake.clear()
                batch = await self._page(match_id, room.cursor)
                for event in batch:
                    if event["seq"] != room.cursor + 1:
                        raise FeedUnavailable
                    room.cursor = event["seq"]
                    room.broadcast(event)
                if len(batch) == PAGE_SIZE:
                    room.wake.set()
        except (SQLAlchemyError, OSError, FeedUnavailable):
            logger.warning("Match reader interrupted match=%s", match_id)
            room.broadcast(None)

    async def _events(self, match_id: str, since: int, through: int, queue: asyncio.Queue):
        while since < through:
            batch = await self._page(match_id, since, through)
            if not batch:
                raise FeedUnavailable
            for event in batch:
                if event["seq"] != since + 1:
                    raise FeedUnavailable
                since = event["seq"]
                yield event
        while True:
            event = await queue.get()
            if event is None:
                raise FeedUnavailable
            if event["seq"] <= since:
                continue
            if event["seq"] != since + 1:
                raise FeedUnavailable
            since = event["seq"]
            yield event

    @asynccontextmanager
    async def subscribe(self, match_id: str, since: int) -> AsyncIterator[AsyncIterator[dict]]:
        if self.sessions is None:
            raise FeedUnavailable
        room = self.rooms.setdefault(match_id, Room())
        queue = asyncio.Queue(maxsize=QUEUE_SIZE)
        room.queues.add(queue)
        try:
            if self.redis is not None and self.listener is None:
                self.ready = asyncio.Event()
                self.listener = asyncio.create_task(listen(self.redis, self.ready, self.notify))
            if self.listener and not self.ready.is_set():
                try:
                    await asyncio.wait_for(self.ready.wait(), 0.8)
                except TimeoutError:
                    pass  # The shared database reader still works without Redis.
            async with self.sessions() as session:
                high = await session.scalar(select(Match.last_seq).where(Match.id == match_id))
            if high is None or since > high:
                raise InvalidSubscription
            if room.reader is None or room.reader.done():
                room.cursor = high
                room.reader = asyncio.create_task(self._read(match_id, room))
            # Another join or live read may have advanced the room during the snapshot.
            through = max(room.cursor, high)
            logger.info("Subscribed match=%s active=%d", match_id, len(room.queues))
            yield self._events(match_id, since, through, queue)
        finally:
            room.queues.discard(queue)
            tasks = []
            if not room.queues and self.rooms.get(match_id) is room:
                self.rooms.pop(match_id)
                if room.reader:
                    tasks.append(room.reader)
            if not self.rooms and self.listener:
                tasks.append(self.listener)
                self.listener = None
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    async def close(self) -> None:
        tasks = [room.reader for room in self.rooms.values() if room.reader]
        if self.listener:
            tasks.append(self.listener)
        for room in self.rooms.values():
            room.broadcast(None)
        self.rooms.clear()
        self.listener = None
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
