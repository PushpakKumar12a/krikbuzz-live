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

from app.modules.chat import repository as chat_log
from app.modules.commentary import repository as commentary_log
from app.modules.fan_votes import repository as votes
from app.modules.leaderboard.repository import UnknownCycle, standings
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.realtime.broadcaster import listen

logger = logging.getLogger(__name__)
PAGE_SIZE = 128
QUEUE_SIZE = 32
RECOVERY_SECONDS = 0.6
VOTE_RECOVERY_SECONDS = 5
COMMENTARY_RECOVERY_SECONDS = 3
COMMENTARY_TAIL = 50


class InvalidSubscription(Exception):
    pass


class FeedUnavailable(Exception):
    pass


@dataclass
class Room:
    queues: set[asyncio.Queue] = field(default_factory=set)
    viewers: set[asyncio.Queue] = field(default_factory=set)
    fans: dict[asyncio.Queue, dict | None] = field(default_factory=dict)
    votes_changed: asyncio.Event = field(default_factory=asyncio.Event)
    vote_reader: asyncio.Task | None = None
    vote_snapshot: dict | None = None
    commentary: dict[asyncio.Queue, dict[int, tuple[str, str, str]]] = field(default_factory=dict)
    commentary_changed: asyncio.Event = field(default_factory=asyncio.Event)
    commentary_reader: asyncio.Task | None = None
    refresh: asyncio.Event = field(default_factory=asyncio.Event)
    rankings: asyncio.Task | None = None
    snapshot: dict | None = None
    wake: asyncio.Event = field(default_factory=asyncio.Event)
    cursor: int | None = None
    reader: asyncio.Task | None = None

    def broadcast(self, event: dict | None, *, leaderboard: bool = False) -> None:
        for queue in tuple(self.viewers if leaderboard else self.queues):
            if queue.full():
                # Disconnect this consumer. It can resume from its own last applied sequence.
                self.queues.remove(queue)
                self.viewers.discard(queue)
                self.fans.pop(queue, None)
                self.commentary.pop(queue, None)
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait(None)
            else:
                queue.put_nowait(event)


class MatchHub:
    def __init__(
        self, sessions: async_sessionmaker | None, redis: Redis | None, *, chat: bool = False
    ):
        self.sessions = sessions
        self.redis = redis
        self.chat = chat
        self.rooms: dict[str, Room] = {}
        self.listener: asyncio.Task | None = None
        self.ready = asyncio.Event()

    def notify(self, match_id: str, seq: int) -> None:
        room = self.rooms.get(match_id)
        if room and (room.cursor is None or seq > room.cursor):
            room.wake.set()

    def notify_votes(self, match_id: str) -> None:
        room = self.rooms.get(match_id)
        if room and room.fans:
            room.votes_changed.set()

    def notify_commentary(self, match_id: str, seq: int) -> None:
        room = self.rooms.get(match_id)
        if room and room.commentary and seq > 0:
            room.commentary_changed.set()

    async def _commentary(self, match_id: str, room: Room) -> None:
        # Poll outside the ball reader so AI commentary never delays live scores.
        while True:
            try:
                await asyncio.wait_for(room.commentary_changed.wait(), COMMENTARY_RECOVERY_SECONDS)
            except TimeoutError:
                pass
            room.commentary_changed.clear()
            if not room.commentary:
                continue
            since = max(0, (room.cursor or 0) - COMMENTARY_TAIL)
            try:
                async with asyncio.timeout(3), self.sessions() as session:
                    items = await commentary_log.list_commentary(
                        session, match_id, since=since, limit=COMMENTARY_TAIL + 50
                    )
            except (SQLAlchemyError, OSError):
                logger.warning("Commentary refresh deferred match=%s", match_id)
                await asyncio.sleep(0.5)
                continue
            if not items:
                continue
            for queue, sent in tuple(room.commentary.items()):
                for item in items:
                    marker = (item.source, item.status, item.text)
                    if sent.get(item.seq) == marker:
                        continue
                    if queue.qsize() >= QUEUE_SIZE // 2:
                        break
                    queue.put_nowait(item.model_dump(mode="json"))
                    sent[item.seq] = marker
                if len(sent) > COMMENTARY_TAIL * 2:
                    for old_seq in sorted(sent)[:-COMMENTARY_TAIL]:
                        sent.pop(old_seq, None)
            await asyncio.sleep(0.2)

    async def _votes(self, match_id: str, room: Room) -> None:
        # Collapse bursts into one snapshot per room, outside the ball reader.
        while True:
            try:
                await asyncio.wait_for(room.votes_changed.wait(), VOTE_RECOVERY_SECONDS)
            except TimeoutError:
                pass
            room.votes_changed.clear()
            try:
                async with asyncio.timeout(3), self.sessions() as session:
                    snapshot = await votes.snapshot(session, match_id)
            except (SQLAlchemyError, OSError):
                logger.warning("Vote refresh deferred match=%s", match_id)
                snapshot = {"type": "fans", "version": 1, "match_id": match_id, "unavailable": True}
            if snapshot:
                room.vote_snapshot = snapshot
                for queue, sent in room.fans.items():
                    # Retry skipped snapshots on the next refresh. Reserve space for balls.
                    if sent != snapshot and queue.qsize() < QUEUE_SIZE // 2:
                        queue.put_nowait(snapshot)
                        room.fans[queue] = snapshot
            await asyncio.sleep(0.2)

    async def _page(self, match_id: str, after: int, through: int | None = None) -> list[dict]:
        if self.chat:
            async with self.sessions() as session:
                page = await chat_log.messages(
                    session, match_id, PAGE_SIZE, after=after, through=through
                )
                return [message.model_dump(mode="json") for message in page]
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
                    if room.fans and any(
                        event.get(k) != (room.vote_snapshot or {}).get(k)
                        for k in ("cycle", "innings", "over")
                    ):
                        room.votes_changed.set()
                    if room.viewers and (
                        event.get("over_complete")
                        or event.get("innings_complete")
                        or not room.snapshot
                        or event["cycle"] != room.snapshot["cycle"]
                    ):
                        room.refresh.set()
                if len(batch) == PAGE_SIZE:
                    room.wake.set()
        except (SQLAlchemyError, OSError, FeedUnavailable):
            logger.warning("Match reader interrupted match=%s", match_id)
            room.broadcast(None)

    async def _rankings(self, match_id: str, room: Room) -> None:
        # One aggregate per active room, independent of the delivery reader and scoring.
        while True:
            await room.refresh.wait()
            room.refresh.clear()
            if not room.viewers:
                continue
            try:
                async with asyncio.timeout(3), self.sessions() as session:
                    board = await standings(session, match_id)
            except (SQLAlchemyError, OSError, ValueError, UnknownCycle):
                logger.warning("Leaderboard refresh deferred match=%s", match_id)
                await asyncio.sleep(1)
                room.refresh.set()
                continue
            room.snapshot = {"type": "leaderboard", "version": 1, **board.model_dump()}
            room.broadcast(room.snapshot, leaderboard=True)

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
        board_seq = -1
        while True:
            event = await queue.get()
            if event is None:
                raise FeedUnavailable
            if event["type"] == "fans":
                yield event
                continue
            if event["type"] == "commentary":
                yield event
                continue
            if event["type"] == "leaderboard":
                if event["through_seq"] > board_seq:
                    board_seq = event["through_seq"]
                    yield event
                continue
            if event["seq"] <= since:
                continue
            if event["seq"] != since + 1:
                raise FeedUnavailable
            since = event["seq"]
            yield event

    @asynccontextmanager
    async def subscribe(
        self,
        match_id: str,
        since: int,
        *,
        leaderboard: bool = False,
        fans: bool = False,
        commentary: bool = False,
    ) -> AsyncIterator[AsyncIterator[dict]]:
        if self.sessions is None:
            raise FeedUnavailable
        if self.chat and (leaderboard or fans or commentary):
            raise InvalidSubscription
        room = self.rooms.setdefault(match_id, Room())
        queue = asyncio.Queue(maxsize=QUEUE_SIZE)
        room.queues.add(queue)
        try:
            if self.redis is not None and self.listener is None:
                self.ready = asyncio.Event()
                self.listener = asyncio.create_task(
                    listen(
                        self.redis,
                        self.ready,
                        self.notify,
                        chat=self.chat,
                        notify_votes=self.notify_votes,
                        notify_commentary=self.notify_commentary,
                    )
                )
            if self.listener and not self.ready.is_set():
                try:
                    await asyncio.wait_for(self.ready.wait(), 0.8)
                except TimeoutError:
                    pass  # The shared database reader still works without Redis.
            async with self.sessions() as session:
                if self.chat:
                    high = await chat_log.cursor(session, match_id)
                else:
                    high = await session.scalar(select(Match.last_seq).where(Match.id == match_id))
            if high is None or since > high:
                raise InvalidSubscription
            if room.reader is None or room.reader.done():
                room.cursor = high
                room.reader = asyncio.create_task(self._read(match_id, room))
            # Another join or live read may have advanced the room during the snapshot.
            through = max(room.cursor, high)
            if fans and queue in room.queues:
                room.fans[queue] = None
                if room.vote_reader is None or room.vote_reader.done():
                    room.vote_reader = asyncio.create_task(self._votes(match_id, room))
                if room.vote_snapshot and not queue.full():
                    queue.put_nowait(room.vote_snapshot)
                    room.fans[queue] = room.vote_snapshot
                else:
                    room.votes_changed.set()
            if commentary and queue in room.queues:
                room.commentary[queue] = {}
                if room.commentary_reader is None or room.commentary_reader.done():
                    room.commentary_reader = asyncio.create_task(self._commentary(match_id, room))
                room.commentary_changed.set()
            if leaderboard and queue in room.queues:
                room.viewers.add(queue)
                if room.rankings is None or room.rankings.done():
                    room.rankings = asyncio.create_task(self._rankings(match_id, room))
                if room.snapshot and room.cursor == through and not queue.full():
                    queue.put_nowait(room.snapshot)
                else:
                    room.refresh.set()
            logger.info("Subscribed match=%s active=%d", match_id, len(room.queues))
            yield self._events(match_id, since, through, queue)
        finally:
            room.queues.discard(queue)
            room.viewers.discard(queue)
            room.fans.pop(queue, None)
            room.commentary.pop(queue, None)
            tasks = []
            if not room.commentary and room.commentary_reader:
                tasks.append(room.commentary_reader)
                room.commentary_reader = None
            if not room.fans and room.vote_reader:
                tasks.append(room.vote_reader)
                room.vote_reader = None
                room.vote_snapshot = None
            if not room.viewers and room.rankings:
                tasks.append(room.rankings)
                room.rankings = None
                room.snapshot = None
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
        tasks.extend(room.rankings for room in self.rooms.values() if room.rankings)
        tasks.extend(room.vote_reader for room in self.rooms.values() if room.vote_reader)
        tasks.extend(
            room.commentary_reader for room in self.rooms.values() if room.commentary_reader
        )
        if self.listener:
            tasks.append(self.listener)
        for room in self.rooms.values():
            room.broadcast(None)
        self.rooms.clear()
        self.listener = None
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
