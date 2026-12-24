"""Asynchronous worker generating exactly three highlights per completed innings."""

import asyncio
import logging

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.ai.exceptions import AIError, ProviderRateLimited
from app.ai.factory import create_provider
from app.ai.providers.base import LLMProvider
from app.ai.services.innings_summary import fallback_highlights, generate_summary
from app.core.config import get_settings
from app.database.session import create_engine
from app.modules.commentary import summary_repository as repo

logger = logging.getLogger(__name__)
DEFAULT_MAX_JOB_ATTEMPTS = 5
DEFAULT_LEASE_SECONDS = 45
IDLE_SECONDS = 1.0


async def process_once(
    sessions: async_sessionmaker[AsyncSession],
    provider: LLMProvider | None,
    *,
    max_job_attempts: int = DEFAULT_MAX_JOB_ATTEMPTS,
    lease_seconds: int = DEFAULT_LEASE_SECONDS,
    match_id: str | None = None,
) -> bool:
    """Process one completed-innings summary job outside DB transactions."""
    async with sessions.begin() as session:
        job = await repo.claim_next_summary(session, lease_seconds=lease_seconds, match_id=match_id)
    if job is None:
        async with sessions.begin() as session:
            await repo.backfill_missing_summaries(session, limit=20, match_id=match_id)
        return False

    m_id, cycle, innings, attempts = job
    async with sessions() as session:
        facts = await repo.load_summary_facts(session, m_id, cycle, innings)
    if facts is None:
        return True

    try:
        highlights = await generate_summary(provider, facts)
    except AIError as exc:
        retry_after = exc.retry_after if isinstance(exc, ProviderRateLimited) else None
        fallback = fallback_highlights(facts)
        async with sessions.begin() as session:
            await repo.save_fallback_summary(
                session,
                m_id,
                cycle,
                innings,
                fallback,
                type(exc).__name__,
                attempts=attempts,
                max_job_attempts=max_job_attempts,
                retry_after_seconds=retry_after,
            )
        logger.info(
            "Innings summary fallback stored match=%s cycle=%d innings=%d reason=%s",
            m_id,
            cycle,
            innings,
            type(exc).__name__,
        )
    else:
        model = getattr(provider, "model", None)
        async with sessions.begin() as session:
            await repo.save_ai_summary(session, m_id, cycle, innings, highlights, model)
        logger.info(
            "AI innings summary stored match=%s cycle=%d innings=%d",
            m_id,
            cycle,
            innings,
        )
    return True


async def run_worker(
    sessions: async_sessionmaker[AsyncSession],
    provider: LLMProvider | None,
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
                max_job_attempts=max_job_attempts,
                lease_seconds=lease_seconds,
            )
            backoff = 0.25
            if not worked:
                await asyncio.sleep(IDLE_SECONDS)
        except (SQLAlchemyError, OSError) as exc:
            logger.warning("Summary worker database error: %s", type(exc).__name__)
            await asyncio.sleep(backoff)
            backoff = min(2.0, backoff * 2)


async def main() -> None:
    settings = get_settings()
    engine = create_engine(settings)
    provider = create_provider(settings)
    try:
        await run_worker(async_sessionmaker(engine, expire_on_commit=False), provider)
    finally:
        if provider is not None:
            await provider.aclose()
        await engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
