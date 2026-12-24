"""Redis carries committed high-water marks. PostgreSQL holds the actual events."""

import asyncio
import json
import logging
import random
from collections.abc import Callable

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.commentary import repository as commentary_repo
from app.modules.scoring.models import Ball

logger = logging.getLogger(__name__)
CHANNEL = "krikbuzz:balls:v1"
CHAT_CHANNEL = "krikbuzz:chat:v1"
COMMENTARY_CHANNEL = "krikbuzz:commentary:v1"


async def publish_pending(
    sessions: async_sessionmaker, redis: Redis | None, *, match_id: str | None = None
) -> None:
    """One notification covers all committed sequences up to that point in a match."""
    if redis is None:
        return
    try:
        async with asyncio.timeout(1.5):
            query = select(Ball.match_id, func.max(Ball.seq)).where(Ball.pending_publish)
            if match_id is not None:
                query = query.where(Ball.match_id == match_id)
            async with sessions() as session:
                pending = (await session.execute(query.group_by(Ball.match_id))).all()
            for match_id, seq in pending:
                await redis.publish(CHANNEL, json.dumps([match_id, seq]))
                # A crash before acknowledgement can repeat a notice. Receivers deduplicate.
                async with sessions.begin() as session:
                    await session.execute(
                        update(Ball)
                        .where(Ball.match_id == match_id, Ball.seq <= seq, Ball.pending_publish)
                        .values(pending_publish=False)
                    )
    except (RedisError, SQLAlchemyError, OSError) as exc:
        logger.warning("Ball publication deferred: %s", type(exc).__name__)


async def publish_chat(redis: Redis, match_id: str, seq: int) -> None:
    # The shared database reader also picks up commits after a lost notice or process exit.
    try:
        async with asyncio.timeout(1):
            await redis.publish(CHAT_CHANNEL, json.dumps([match_id, seq]))
    except (RedisError, OSError):
        logger.warning("Chat notification missed match=%s seq=%d", match_id, seq)


async def publish_votes(redis: Redis, match_id: str) -> None:
    try:
        async with asyncio.timeout(1):
            await redis.publish(CHANNEL, json.dumps([match_id, "fans"]))
    except (RedisError, OSError):
        logger.warning("Vote notification missed match=%s", match_id)


async def publish_commentary_pending(
    sessions: async_sessionmaker, redis: Redis | None, *, limit: int = 50
) -> None:
    """Publish committed commentary rows via outbox so missed Redis notices recover."""
    if redis is None:
        return
    try:
        async with asyncio.timeout(2):
            async with sessions() as session:
                pending = await commentary_repo.pending_publications(session, limit=limit)
            for match_id, seq in pending:
                await redis.publish(COMMENTARY_CHANNEL, json.dumps([match_id, seq]))
                async with sessions.begin() as session:
                    await commentary_repo.mark_published(session, match_id, seq)
    except (RedisError, SQLAlchemyError, OSError) as exc:
        logger.warning("Commentary publication deferred: %s", type(exc).__name__)


async def listen(
    redis: Redis,
    ready: asyncio.Event,
    notify: Callable[[str, int], None],
    *,
    chat: bool = False,
    notify_votes: Callable[[str], None] | None = None,
    notify_commentary: Callable[[str, int], None] | None = None,
) -> None:
    delay = 0.25
    channels = (CHAT_CHANNEL,) if chat else (CHANNEL, COMMENTARY_CHANNEL)
    while True:
        try:
            async with redis.pubsub() as subscriber:
                await subscriber.subscribe(*channels)
                subscribed: set[str] = set()
                while True:
                    message = await subscriber.get_message(timeout=1)
                    if not message:
                        continue
                    if message["type"] == "subscribe":
                        channel = message.get("channel")
                        if isinstance(channel, bytes):
                            channel = channel.decode("utf-8", errors="ignore")
                        if not isinstance(channel, str):
                            delay = 0.25
                            ready.set()
                        else:
                            subscribed.add(channel)
                            if len(subscribed) >= len(channels):
                                delay = 0.25
                                ready.set()
                    elif message["type"] == "message":
                        channel = message.get("channel")
                        if isinstance(channel, bytes):
                            channel = channel.decode("utf-8", errors="ignore")
                        try:
                            match, seq = json.loads(message["data"])
                        except (TypeError, ValueError):
                            continue
                        if channel == COMMENTARY_CHANNEL and not chat:
                            if (
                                notify_commentary
                                and isinstance(match, str)
                                and type(seq) is int
                                and seq > 0
                            ):
                                notify_commentary(match, seq)
                        elif isinstance(match, str) and type(seq) is int and seq > 0:
                            notify(match, seq)
                        elif isinstance(match, str) and seq == "fans" and not chat and notify_votes:
                            notify_votes(match)
        except (RedisError, OSError) as exc:
            logger.warning("Redis subscription interrupted: %s", type(exc).__name__)
        finally:
            ready.clear()
        await asyncio.sleep(random.uniform(delay / 2, delay))
        delay = min(delay * 2, 10)
