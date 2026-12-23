from uuid import UUID

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.leaderboard.schemas import History, Leaderboard, Pick, Standing
from app.modules.matches.models import Match
from app.modules.predictions.models import Prediction
from app.modules.scoring.models import Ball
from app.modules.users.models import User


class UnknownCycle(Exception):
    pass


async def position(session: AsyncSession, match_id: str, cycle: int | None) -> tuple[int, int]:
    row = (
        await session.execute(
            select(Match.last_seq, Ball.cycle)
            .outerjoin(Ball, and_(Ball.match_id == Match.id, Ball.seq == Match.last_seq))
            .where(Match.id == match_id)
        )
    ).one_or_none()
    if row is None:
        raise UnknownCycle
    if row.last_seq and row.cycle is None:
        raise ValueError("Missing latest delivery")
    current = row.cycle or 1
    if cycle is not None and cycle > current:
        raise UnknownCycle
    return cycle or current, row.last_seq


async def standings(
    session: AsyncSession,
    match_id: str,
    cycle: int | None = None,
    *,
    limit: int = 50,
    offset: int = 0,
) -> Leaderboard:
    cycle, seq = await position(session, match_id, cycle)
    points = func.sum(Prediction.points)
    correct = func.count().filter(Prediction.points == 10)
    # Freeze the aggregate at the observed delivery, even if a new over settles mid-request.
    rows = await session.execute(
        select(User.name, points, correct, func.count())
        .join(User, User.id == Prediction.user_id)
        .where(
            Prediction.match_id == match_id,
            Prediction.cycle == cycle,
            Prediction.settled_seq <= seq,
            Prediction.points.is_not(None),
        )
        .group_by(User.id)
        .order_by(points.desc(), correct.desc(), func.max(Prediction.submitted_at), User.id)
        .offset(offset)
        .limit(limit)
    )
    entries = [
        Standing(
            rank=rank,
            name=name,
            points=total,
            correct=hits,
            scored=count,
            accuracy=round(100 * hits / count, 1),
        )
        for rank, (name, total, hits, count) in enumerate(rows, start=offset + 1)
    ]
    return Leaderboard(match_id=match_id, cycle=cycle, through_seq=seq, entries=entries)


async def history(
    session: AsyncSession, match_id: str, user_id: UUID, cycle: int | None
) -> History:
    cycle, _ = await position(session, match_id, cycle)
    rows = await session.scalars(
        select(Prediction)
        .where(
            Prediction.match_id == match_id,
            Prediction.cycle == cycle,
            Prediction.user_id == user_id,
        )
        .order_by(Prediction.innings.desc(), Prediction.over_number.desc())
    )
    picks = [
        Pick(
            innings=p.innings,
            over=p.over_number,
            bucket=p.bucket,
            status="pending" if p.settled_seq is None else "void" if p.points is None else "scored",
            actual_runs=p.actual_runs,
            points=p.points,
        )
        for p in rows
    ]
    awards = [p.points for p in picks if p.points is not None]
    correct = awards.count(10)
    return History(
        cycle=cycle,
        points=sum(awards),
        scored=len(awards),
        correct=correct,
        accuracy=round(100 * correct / len(awards), 1) if awards else None,
        predictions=picks,
    )
