"""Asynchronous worker that delivers deduplicated Web Push wicket alerts."""

import asyncio
import logging

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.database.session import create_engine
from app.modules.notifications import repository
from app.modules.notifications.sender import PushSender, WebPushSender

logger = logging.getLogger(__name__)
DEFAULT_MAX_ATTEMPTS = 5
DEFAULT_LEASE_SECONDS = 30
IDLE_SECONDS = 0.5


def create_sender_from_settings() -> WebPushSender | None:
    settings = get_settings()
    if (
        not settings.vapid_public_key
        or settings.vapid_private_key is None
        or not settings.vapid_subject
    ):
        return None
    return WebPushSender(
        vapid_private_key=settings.vapid_private_key.get_secret_value(),
        vapid_subject=settings.vapid_subject,
    )


async def process_once(
    sessions: async_sessionmaker[AsyncSession],
    sender: PushSender,
    *,
    max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    lease_seconds: int = DEFAULT_LEASE_SECONDS,
    match_id: str | None = None,
) -> bool:
    """Claim and send one wicket push notification outside DB transactions."""
    async with sessions.begin() as session:
        job = await repository.claim_next_delivery(
            session, lease_seconds=lease_seconds, match_id=match_id
        )
    if job is None:
        return False

    subscription_id, m_id, seq, attempts = job
    async with sessions() as session:
        context = await repository.load_delivery_context(session, subscription_id, m_id, seq)
    if context is None:
        async with sessions.begin() as session:
            await repository.mark_sent(session, subscription_id, m_id, seq)
        return True

    target, payload = context
    result = await sender.send(target, payload)
    async with sessions.begin() as session:
        if result.status == "sent":
            await repository.mark_sent(session, subscription_id, m_id, seq)
            logger.info("Wicket push sent match=%s seq=%d sub=%d", m_id, seq, subscription_id)
        elif result.status == "expired":
            await repository.delete_expired_subscription(session, subscription_id)
            logger.info("Removed expired push subscription sub=%d", subscription_id)
        else:
            await repository.mark_retry_or_failed(
                session,
                subscription_id,
                m_id,
                seq,
                result.error_code or "PushError",
                attempts=attempts,
                max_attempts=max_attempts,
                retry_after_seconds=result.retry_after,
            )
            logger.warning(
                "Wicket push deferred match=%s seq=%d sub=%d attempt=%d reason=%s",
                m_id,
                seq,
                subscription_id,
                attempts,
                result.error_code,
            )
    return True


async def run_worker(
    sessions: async_sessionmaker[AsyncSession],
    sender: PushSender,
    *,
    max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    lease_seconds: int = DEFAULT_LEASE_SECONDS,
) -> None:
    backoff = 0.25
    while True:
        try:
            worked = await process_once(
                sessions,
                sender,
                max_attempts=max_attempts,
                lease_seconds=lease_seconds,
            )
            backoff = 0.25
            if not worked:
                await asyncio.sleep(IDLE_SECONDS)
        except (SQLAlchemyError, OSError) as exc:
            logger.warning("Push worker database error: %s", type(exc).__name__)
            await asyncio.sleep(backoff)
            backoff = min(2.0, backoff * 2)


async def main() -> None:
    sender = create_sender_from_settings()
    if sender is None:
        logger.warning("VAPID keys are not configured; push worker exiting")
        return
    settings = get_settings()
    engine = create_engine(settings)
    try:
        await run_worker(async_sessionmaker(engine, expire_on_commit=False), sender)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
