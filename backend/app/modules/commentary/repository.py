from datetime import timedelta

from sqlalchemy import and_, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.services.commentary import BallFacts
from app.modules.commentary.models import BallCommentary
from app.modules.commentary.schemas import CommentaryEvent
from app.modules.matches.models import Match
from app.modules.players.models import Player
from app.modules.scoring.models import Ball
from app.modules.teams.models import Team


async def enqueue_ball(session: AsyncSession, match_id: str, seq: int) -> None:
    """Queue one commentary job idempotently without blocking delivery writes."""
    await session.execute(
        insert(BallCommentary)
        .values(match_id=match_id, seq=seq)
        .on_conflict_do_nothing(index_elements=[BallCommentary.match_id, BallCommentary.seq])
    )


async def backfill_missing(
    session: AsyncSession, limit: int = 50, *, match_id: str | None = None
) -> int:
    """Enqueue any balls created before commentary jobs existed or after a missed enqueue."""
    missing = (
        select(Ball.match_id, Ball.seq)
        .outerjoin(
            BallCommentary,
            and_(BallCommentary.match_id == Ball.match_id, BallCommentary.seq == Ball.seq),
        )
        .where(BallCommentary.seq.is_(None))
        .order_by(Ball.match_id, Ball.seq)
        .limit(limit)
    )
    if match_id is not None:
        missing = missing.where(Ball.match_id == match_id)
    rows = (await session.execute(missing)).all()
    if not rows:
        return 0
    await session.execute(
        insert(BallCommentary)
        .values([{"match_id": match_id, "seq": seq} for match_id, seq in rows])
        .on_conflict_do_nothing(index_elements=[BallCommentary.match_id, BallCommentary.seq])
    )
    return len(rows)


async def claim_next(
    session: AsyncSession, *, lease_seconds: int = 30, match_id: str | None = None
) -> tuple[str, int, int] | None:
    """Claim one due job or expired lease using SKIP LOCKED so workers never block each other."""
    now = await session.scalar(select(func.statement_timestamp()))
    query = (
        select(BallCommentary)
        .where(
            BallCommentary.status.in_(("pending", "processing")),
            BallCommentary.next_attempt_at <= now,
        )
        .order_by(BallCommentary.next_attempt_at, BallCommentary.match_id, BallCommentary.seq)
        .limit(1)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    if match_id is not None:
        query = query.where(BallCommentary.match_id == match_id)
    row = await session.scalar(query)
    if row is None:
        return None
    row.status = "processing"
    row.attempts += 1
    row.next_attempt_at = now + timedelta(seconds=lease_seconds)
    row.updated_at = now
    await session.flush()
    return row.match_id, row.seq, row.attempts


async def load_facts(session: AsyncSession, match_id: str, seq: int) -> BallFacts | None:
    ball = await session.get(Ball, (match_id, seq))
    if ball is None:
        return None
    details = ball.details
    score = details["score"]
    extras = details["extras"]
    team_name = await session.scalar(select(Team.name).where(Team.code == details["batting_team"]))
    player_ids = {details["striker_id"], details["bowler_id"]}
    dismissed_id = details.get("dismissed_id")
    if dismissed_id is not None:
        player_ids.add(dismissed_id)
    names = dict(
        (
            await session.execute(select(Player.id, Player.name).where(Player.id.in_(player_ids)))
        ).all()
    )
    return BallFacts(
        match_id=match_id,
        seq=seq,
        cycle=ball.cycle,
        innings=ball.innings,
        over=ball.over_number,
        batting_team=team_name or details["batting_team"],
        striker=names.get(details["striker_id"], f"Batter {details['striker_id']}"),
        bowler=names.get(details["bowler_id"], f"Bowler {details['bowler_id']}"),
        dismissed=names.get(dismissed_id) if dismissed_id is not None else None,
        bat_runs=details["bat_runs"],
        total_runs=details["runs"],
        wides=extras["wides"],
        no_balls=extras["no_balls"],
        byes=extras["byes"],
        leg_byes=extras["leg_byes"],
        wicket=details.get("wicket"),
        legal=details["legal"],
        free_hit=details.get("free_hit", False),
        over_complete=details["over_complete"],
        over_runs=details["over_runs"],
        score_runs=score["runs"],
        score_wickets=score["wickets"],
        overs=score["overs"],
        legal_balls=score["legal_balls"],
        target=score.get("target"),
        innings_complete=details["innings_complete"],
        result=details.get("result"),
    )


async def save_ai(
    session: AsyncSession, match_id: str, seq: int, text: str, model: str | None
) -> bool:
    """Persist verified AI commentary idempotently without reverting to fallback."""
    now = await session.scalar(select(func.statement_timestamp()))
    result = await session.execute(
        update(BallCommentary)
        .where(
            BallCommentary.match_id == match_id,
            BallCommentary.seq == seq,
            BallCommentary.status == "processing",
        )
        .values(
            status="complete",
            source="ai",
            text=text,
            model=model,
            last_error=None,
            next_attempt_at=now,
            updated_at=now,
            pending_publish=True,
        )
    )
    return result.rowcount == 1


async def save_fallback(
    session: AsyncSession,
    match_id: str,
    seq: int,
    text: str,
    error_code: str,
    *,
    attempts: int,
    max_job_attempts: int = 5,
    retry_after_seconds: float | None = None,
) -> bool:
    """Store clearly labeled fallback text and schedule bounded recovery retries."""
    now = await session.scalar(select(func.statement_timestamp()))
    existing = await session.get(BallCommentary, (match_id, seq), populate_existing=True)
    if existing is None or existing.status != "processing" or existing.source == "ai":
        return False
    terminal = attempts >= max_job_attempts
    delay = (
        min(60.0, max(1.0, retry_after_seconds))
        if retry_after_seconds is not None
        else min(60.0, float(2**attempts))
    )
    changed = existing.text != text or existing.source != "fallback"
    existing.status = "fallback" if terminal else "pending"
    existing.source = "fallback"
    existing.text = text
    existing.model = None
    existing.last_error = error_code[:64]
    existing.next_attempt_at = now if terminal else now + timedelta(seconds=delay)
    existing.updated_at = now
    if changed:
        existing.pending_publish = True
    await session.flush()
    return True


async def pending_publications(session: AsyncSession, limit: int = 50) -> list[tuple[str, int]]:
    rows = await session.execute(
        select(BallCommentary.match_id, BallCommentary.seq)
        .where(BallCommentary.pending_publish, BallCommentary.text.is_not(None))
        .order_by(BallCommentary.match_id, BallCommentary.seq)
        .limit(limit)
    )
    return list(rows.all())


async def mark_published(session: AsyncSession, match_id: str, seq: int) -> None:
    await session.execute(
        update(BallCommentary)
        .where(BallCommentary.match_id == match_id, BallCommentary.seq == seq)
        .values(pending_publish=False)
    )


async def list_commentary(
    session: AsyncSession, match_id: str, *, since: int = 0, limit: int = 200
) -> list[CommentaryEvent] | None:
    rows = await session.scalars(
        select(BallCommentary)
        .where(
            BallCommentary.match_id == match_id,
            BallCommentary.seq > since,
            BallCommentary.text.is_not(None),
        )
        .order_by(BallCommentary.seq)
        .limit(limit)
    )
    events = [
        CommentaryEvent(
            match_id=row.match_id,
            seq=row.seq,
            text=row.text or "",
            source=row.source or "fallback",
            status="pending" if row.status == "processing" else row.status,
            updated_at=row.updated_at,
        )
        for row in rows
    ]
    if not events and await session.scalar(select(Match.id).where(Match.id == match_id)) is None:
        return None
    return events
