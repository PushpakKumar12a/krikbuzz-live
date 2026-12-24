from datetime import timedelta

from sqlalchemy import and_, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.services.innings_summary import InningsFacts, extract_innings_facts
from app.modules.commentary.models import InningsSummary
from app.modules.commentary.schemas import InningsSummaryItem, InningsSummaryList
from app.modules.matches.ask_router import load_snapshot
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball


async def enqueue_summary(
    session: AsyncSession, match_id: str, cycle: int, innings: int, completed_seq: int
) -> None:
    """Queue exactly one summary per (match_id, cycle, innings)."""
    await session.execute(
        insert(InningsSummary)
        .values(
            match_id=match_id,
            cycle=cycle,
            innings=innings,
            completed_seq=completed_seq,
        )
        .on_conflict_do_nothing(
            index_elements=[
                InningsSummary.match_id,
                InningsSummary.cycle,
                InningsSummary.innings,
            ]
        )
    )


async def backfill_missing_summaries(
    session: AsyncSession, limit: int = 20, *, match_id: str | None = None
) -> int:
    """Enqueue completed innings missing a summary row."""
    query = (
        select(Ball.match_id, Ball.cycle, Ball.innings, Ball.seq)
        .outerjoin(
            InningsSummary,
            and_(
                InningsSummary.match_id == Ball.match_id,
                InningsSummary.cycle == Ball.cycle,
                InningsSummary.innings == Ball.innings,
            ),
        )
        .where(
            Ball.details["innings_complete"].as_boolean().is_(True),
            InningsSummary.match_id.is_(None),
        )
        .order_by(Ball.match_id, Ball.cycle, Ball.innings, Ball.seq)
        .limit(limit)
    )
    if match_id is not None:
        query = query.where(Ball.match_id == match_id)
    rows = (await session.execute(query)).all()
    if not rows:
        return 0
    await session.execute(
        insert(InningsSummary)
        .values(
            [
                {
                    "match_id": m,
                    "cycle": c,
                    "innings": i,
                    "completed_seq": s,
                }
                for m, c, i, s in rows
            ]
        )
        .on_conflict_do_nothing(
            index_elements=[
                InningsSummary.match_id,
                InningsSummary.cycle,
                InningsSummary.innings,
            ]
        )
    )
    return len(rows)


async def claim_next_summary(
    session: AsyncSession, *, lease_seconds: int = 45, match_id: str | None = None
) -> tuple[str, int, int, int] | None:
    now = await session.scalar(select(func.statement_timestamp()))
    query = (
        select(InningsSummary)
        .where(
            InningsSummary.status.in_(("pending", "processing")),
            InningsSummary.next_attempt_at <= now,
        )
        .order_by(
            InningsSummary.next_attempt_at,
            InningsSummary.match_id,
            InningsSummary.cycle,
            InningsSummary.innings,
        )
        .limit(1)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    if match_id is not None:
        query = query.where(InningsSummary.match_id == match_id)
    row = await session.scalar(query)
    if row is None:
        return None
    row.status = "processing"
    row.attempts += 1
    row.next_attempt_at = now + timedelta(seconds=lease_seconds)
    row.updated_at = now
    await session.flush()
    return row.match_id, row.cycle, row.innings, row.attempts


async def load_summary_facts(
    session: AsyncSession, match_id: str, cycle: int, innings: int
) -> InningsFacts | None:
    snapshot = await load_snapshot(session, match_id, cycle=cycle)
    if snapshot is None:
        return None
    return extract_innings_facts(snapshot, innings)


async def save_ai_summary(
    session: AsyncSession,
    match_id: str,
    cycle: int,
    innings: int,
    highlights: list[str],
    model: str | None,
) -> bool:
    now = await session.scalar(select(func.statement_timestamp()))
    result = await session.execute(
        update(InningsSummary)
        .where(
            InningsSummary.match_id == match_id,
            InningsSummary.cycle == cycle,
            InningsSummary.innings == innings,
            InningsSummary.status == "processing",
        )
        .values(
            status="complete",
            source="ai",
            highlights=highlights,
            model=model,
            last_error=None,
            next_attempt_at=now,
            updated_at=now,
        )
    )
    return result.rowcount == 1


async def save_fallback_summary(
    session: AsyncSession,
    match_id: str,
    cycle: int,
    innings: int,
    highlights: list[str],
    error_code: str,
    *,
    attempts: int,
    max_job_attempts: int = 5,
    retry_after_seconds: float | None = None,
) -> bool:
    now = await session.scalar(select(func.statement_timestamp()))
    existing = await session.get(InningsSummary, (match_id, cycle, innings), populate_existing=True)
    if existing is None or existing.status != "processing" or existing.source == "ai":
        return False
    terminal = attempts >= max_job_attempts
    delay = (
        min(60.0, max(1.0, retry_after_seconds))
        if retry_after_seconds is not None
        else min(60.0, float(2**attempts))
    )
    existing.status = "fallback" if terminal else "pending"
    existing.source = "fallback"
    existing.highlights = highlights
    existing.model = None
    existing.last_error = error_code[:64]
    existing.next_attempt_at = now if terminal else now + timedelta(seconds=delay)
    existing.updated_at = now
    await session.flush()
    return True


async def list_summaries(
    session: AsyncSession, match_id: str, cycle: int | None = None
) -> InningsSummaryList | None:
    match = await session.get(Match, match_id)
    if match is None:
        return None
    if cycle is None:
        if match.last_seq:
            latest = await session.scalar(
                select(Ball.cycle).where(Ball.match_id == match_id, Ball.seq == match.last_seq)
            )
            cycle = latest or 1
        else:
            cycle = 1
    rows = await session.scalars(
        select(InningsSummary)
        .where(
            InningsSummary.match_id == match_id,
            InningsSummary.cycle == cycle,
            InningsSummary.highlights.is_not(None),
        )
        .order_by(InningsSummary.innings)
    )
    items = [
        InningsSummaryItem(
            cycle=row.cycle,
            innings=row.innings,
            completed_seq=row.completed_seq,
            highlights=row.highlights or [],
            source=row.source or "fallback",
            status="pending" if row.status == "processing" else row.status,
            updated_at=row.updated_at,
        )
        for row in rows
    ]
    return InningsSummaryList(match_id=match_id, cycle=cycle, summaries=items)
