from datetime import timedelta
from uuid import UUID

from sqlalchemy import cast, delete, func, literal, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.matches.models import Match
from app.modules.notifications.models import PushDelivery, PushPreference, PushSubscription
from app.modules.notifications.schemas import PushSubscriptionInput, WicketNotificationPayload
from app.modules.notifications.sender import SubscriptionTarget
from app.modules.players.models import Player
from app.modules.scoring.models import Ball
from app.modules.teams.models import Team


class EndpointConflict(Exception):
    pass


class MatchNotFoundError(Exception):
    pass


async def enqueue_wicket_push(session: AsyncSession, match_id: str, seq: int) -> int:
    """Queue one wicket alert per enabled subscription idempotently."""
    subscribers = select(
        PushPreference.subscription_id,
        cast(literal(match_id), Ball.match_id.type),
        cast(literal(seq), Ball.seq.type),
    ).where(PushPreference.match_id == match_id, PushPreference.enabled.is_(True))
    result = await session.execute(
        insert(PushDelivery)
        .from_select(["subscription_id", "match_id", "seq"], subscribers)
        .on_conflict_do_nothing(
            index_elements=[
                PushDelivery.subscription_id,
                PushDelivery.match_id,
                PushDelivery.seq,
            ]
        )
    )
    return int(result.rowcount or 0)


async def set_match_preference(
    session: AsyncSession,
    *,
    user_id: UUID,
    match_id: str,
    subscription: PushSubscriptionInput,
    enabled: bool,
) -> PushSubscription:
    match = await session.get(Match, match_id)
    if match is None:
        raise MatchNotFoundError(match_id)

    now = await session.scalar(select(func.statement_timestamp()))
    existing = await session.scalar(
        select(PushSubscription)
        .where(PushSubscription.endpoint == subscription.endpoint)
        .with_for_update()
    )
    if existing is not None:
        if existing.user_id != user_id:
            raise EndpointConflict("Subscription endpoint is registered to another account")
        existing.p256dh = subscription.keys.p256dh
        existing.auth = subscription.keys.auth
        existing.updated_at = now
        sub = existing
    else:
        sub = PushSubscription(
            user_id=user_id,
            endpoint=subscription.endpoint,
            p256dh=subscription.keys.p256dh,
            auth=subscription.keys.auth,
            created_at=now,
            updated_at=now,
        )
        session.add(sub)
        await session.flush()

    await session.execute(
        insert(PushPreference)
        .values(
            subscription_id=sub.id,
            match_id=match_id,
            enabled=enabled,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=[PushPreference.subscription_id, PushPreference.match_id],
            set_={"enabled": enabled, "updated_at": now},
        )
    )
    return sub


async def get_match_status(
    session: AsyncSession, *, user_id: UUID, match_id: str
) -> tuple[bool, int]:
    match = await session.get(Match, match_id)
    if match is None:
        raise MatchNotFoundError(match_id)
    sub_count = int(
        await session.scalar(
            select(func.count(PushSubscription.id)).where(PushSubscription.user_id == user_id)
        )
        or 0
    )
    enabled_count = int(
        await session.scalar(
            select(func.count(PushPreference.subscription_id))
            .join(PushSubscription, PushSubscription.id == PushPreference.subscription_id)
            .where(
                PushSubscription.user_id == user_id,
                PushPreference.match_id == match_id,
                PushPreference.enabled.is_(True),
            )
        )
        or 0
    )
    return enabled_count > 0, sub_count


async def delete_subscription(session: AsyncSession, *, user_id: UUID, endpoint: str) -> bool:
    result = await session.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
    )
    return (result.rowcount or 0) > 0


async def claim_next_delivery(
    session: AsyncSession, *, lease_seconds: int = 30, match_id: str | None = None
) -> tuple[int, str, int, int] | None:
    """Claim one due push delivery with SKIP LOCKED for multi-worker safety."""
    now = await session.scalar(select(func.statement_timestamp()))
    query = (
        select(PushDelivery)
        .where(
            PushDelivery.status.in_(("pending", "processing")),
            PushDelivery.next_attempt_at <= now,
        )
        .order_by(
            PushDelivery.next_attempt_at,
            PushDelivery.match_id,
            PushDelivery.seq,
            PushDelivery.subscription_id,
        )
        .limit(1)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    if match_id is not None:
        query = query.where(PushDelivery.match_id == match_id)
    row = await session.scalar(query)
    if row is None:
        return None
    row.status = "processing"
    row.attempts += 1
    row.next_attempt_at = now + timedelta(seconds=lease_seconds)
    row.updated_at = now
    await session.flush()
    return row.subscription_id, row.match_id, row.seq, row.attempts


async def load_delivery_context(
    session: AsyncSession, subscription_id: int, match_id: str, seq: int
) -> tuple[SubscriptionTarget, WicketNotificationPayload] | None:
    sub = await session.get(PushSubscription, subscription_id)
    ball = await session.get(Ball, (match_id, seq))
    if sub is None or ball is None:
        return None
    details = ball.details
    if not details.get("wicket"):
        return None
    team_name = (
        await session.scalar(select(Team.name).where(Team.code == details["batting_team"]))
        or details["batting_team"]
    )
    dismissed_id = details.get("dismissed_id") or details["striker_id"]
    batter_name = (
        await session.scalar(select(Player.name).where(Player.id == dismissed_id)) or "Batter"
    )
    dismissal = str(details["wicket"]).replace("_", " ")
    score = details["score"]
    payload = WicketNotificationPayload(
        title=f"WICKET! {team_name} {score['runs']}/{score['wickets']}",
        body=f"{batter_name} is out ({dismissal}) at {score['overs']} ov.",
        url=f"/matches/{match_id}",
        tag=f"wicket:{match_id}:{seq}",
    )
    target = SubscriptionTarget(
        id=sub.id,
        endpoint=sub.endpoint,
        p256dh=sub.p256dh,
        auth=sub.auth,
    )
    return target, payload


async def mark_sent(session: AsyncSession, subscription_id: int, match_id: str, seq: int) -> None:
    now = await session.scalar(select(func.statement_timestamp()))
    await session.execute(
        update(PushDelivery)
        .where(
            PushDelivery.subscription_id == subscription_id,
            PushDelivery.match_id == match_id,
            PushDelivery.seq == seq,
        )
        .values(status="sent", last_error=None, next_attempt_at=now, updated_at=now)
    )


async def mark_retry_or_failed(
    session: AsyncSession,
    subscription_id: int,
    match_id: str,
    seq: int,
    error_code: str,
    *,
    attempts: int,
    max_attempts: int = 5,
    retry_after_seconds: float | None = None,
) -> None:
    now = await session.scalar(select(func.statement_timestamp()))
    terminal = attempts >= max_attempts
    delay = (
        min(60.0, max(1.0, retry_after_seconds))
        if retry_after_seconds is not None
        else min(60.0, float(2**attempts))
    )
    await session.execute(
        update(PushDelivery)
        .where(
            PushDelivery.subscription_id == subscription_id,
            PushDelivery.match_id == match_id,
            PushDelivery.seq == seq,
            PushDelivery.status == "processing",
        )
        .values(
            status="failed" if terminal else "pending",
            last_error=error_code[:64],
            next_attempt_at=now if terminal else now + timedelta(seconds=delay),
            updated_at=now,
        )
    )


async def delete_expired_subscription(session: AsyncSession, subscription_id: int) -> None:
    await session.execute(delete(PushSubscription).where(PushSubscription.id == subscription_id))
