"""Asynchronous worker that generates and broadcasts per-ball commentary."""

import asyncio
import logging

from redis.asyncio import Redis
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.ai.exceptions import AIError, ProviderRateLimited
from app.ai.factory import create_provider
from app.ai.providers.base import LLMProvider
from app.ai.services.commentary import fallback_commentary, generate_commentary
from app.core.config import get_settings
from app.database.session import create_engine
from app.infrastructure.redis.client import create_redis_client
from app.modules.commentary import repository
from app.realtime.broadcaster import publish_commentary_pending

logger = logging.getLogger(__name__)
DEFAULT_MAX_JOB_ATTEMPTS = 5
DEFAULT_LEASE_SECONDS = 30
IDLE_SECONDS = 0.5


async def process_once(
    sessions: async_sessionmaker[AsyncSession],
    provider: LLMProvider | None,
    redis: Redis | None = None,
    *,
    max_job_attempts: int = DEFAULT_MAX_JOB_ATTEMPTS,
    lease_seconds: int = DEFAULT_LEASE_SECONDS,
    match_id: str | None = None,
) -> bool:
    """Process one due commentary job outside DB transactions and retry pending broadcasts."""
    async with sessions.begin() as session:
        job = await repository.claim_next(session, lease_seconds=lease_seconds, match_id=match_id)
    if job is None:
        async with sessions.begin() as session:
            await repository.backfill_missing(session, limit=50, match_id=match_id)
        await publish_commentary_pending(sessions, redis)
        return False

    match_id, seq, attempts = job
    async with sessions() as session:
        facts = await repository.load_facts(session, match_id, seq)
    if facts is None:
        await publish_commentary_pending(sessions, redis)
        return True

    try:
        line = await generate_commentary(provider, facts)
    except AIError as exc:
        retry_after = exc.retry_after if isinstance(exc, ProviderRateLimited) else None
        fallback = fallback_commentary(facts)
        async with sessions.begin() as session:
            await repository.save_fallback(
                session,
                match_id,
                seq,
                fallback,
                type(exc).__name__,
                attempts=attempts,
                max_job_attempts=max_job_attempts,
                retry_after_seconds=retry_after,
            )
        logger.info(
            "Commentary fallback stored match=%s seq=%d attempt=%d reason=%s",
            match_id,
            seq,
            attempts,
            type(exc).__name__,
        )
    else:
        model = getattr(provider, "model", None)
        async with sessions.begin() as session:
            await repository.save_ai(session, match_id, seq, line, model)
        logger.info("AI commentary stored match=%s seq=%d", match_id, seq)

    await publish_commentary_pending(sessions, redis)
    return True


async def run_worker(
    sessions: async_sessionmaker[AsyncSession],
    provider: LLMProvider | None,
    redis: Redis | None = None,
    *,
    max_job_attempts: int = DEFAULT_MAX_JOB_ATTEMPTS,
    lease_seconds: int = DEFAULT_LEASE_SECONDS,
) -> None:
    backoff = 0.25
    while True:
        try:
            worked = await process_once(
                sessions,
                provider,
                redis,
                max_job_attempts=max_job_attempts,
                lease_seconds=lease_seconds,
            )
            backoff = 0.25
            if not worked:
                await asyncio.sleep(IDLE_SECONDS)
        except (SQLAlchemyError, OSError) as exc:
            logger.warning("Commentary worker database error: %s", type(exc).__name__)
            await asyncio.sleep(backoff)
            backoff = min(2.0, backoff * 2)


async def main() -> None:
    settings = get_settings()
    engine = create_engine(settings)
    redis = create_redis_client(settings)
    provider = create_provider(settings)
    try:
        await run_worker(async_sessionmaker(engine, expire_on_commit=False), provider, redis)
    finally:
        if provider is not None:
            await provider.aclose()
        await engine.dispose()
        if redis is not None:
            await redis.aclose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
