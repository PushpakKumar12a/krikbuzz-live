"""Use the same bounded transaction loop locally and in overlapping Vercel invocations."""

import asyncio
import logging
from time import monotonic

from redis.asyncio import Redis
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.database.session import create_engine
from app.infrastructure.redis.client import create_redis_client
from app.realtime.broadcaster import publish_pending
from app.simulator.coordinator import tick

logger = logging.getLogger(__name__)


async def run_demo(
    sessions: async_sessionmaker[AsyncSession],
    *,
    redis: Redis | None = None,
    duration: float | None = None,
) -> int:
    deadline = monotonic() + duration if duration is not None else None
    committed = 0
    backoff = 0.25
    while deadline is None or monotonic() < deadline:
        started = monotonic()
        try:
            async with sessions() as session:
                result = await tick(session, "demo")
            committed += int(result.advanced)
            if result.advanced:
                logger.info("Committed demo delivery seq=%d", result.last_seq)
            # Also retry earlier writes, including after a restart or an overlapping tick.
            await publish_pending(sessions, redis)
            backoff = 0.25
            # Account for time spent on the transaction without holding a session asleep.
            delay = max(0.05, result.retry_after - (monotonic() - started) + 0.02)
        except (SQLAlchemyError, OSError, TimeoutError) as exc:
            if deadline is not None and monotonic() + backoff >= deadline:
                raise
            logger.warning("Simulator database error: %s", type(exc).__name__)
            delay = backoff
            backoff = min(2.0, backoff * 2)
        if deadline is not None and monotonic() + delay >= deadline:
            break
        await asyncio.sleep(delay)
    return committed


async def main() -> None:
    settings = get_settings()
    engine = create_engine(settings)
    redis = create_redis_client(settings)
    try:
        await run_demo(async_sessionmaker(engine, expire_on_commit=False), redis=redis)
    finally:
        await engine.dispose()
        if redis is not None:
            await redis.aclose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
