from uuid import UUID

from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.fan_votes.models import FanVote
from app.modules.fan_votes.schemas import Reaction, TeamVote, Vote
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball


class Closed(Exception):
    pass


class MissingMatch(Exception):
    pass


async def record(session: AsyncSession, match_id: str, user_id: UUID, vote: Vote) -> bool:
    # Acquire the same shared lock as predictions before inspecting the latest ball.
    match = (
        await session.execute(
            select(Match.status, Match.last_seq)
            .where(Match.id == match_id)
            .with_for_update(read=True)
        )
    ).one_or_none()
    if match is None:
        raise MissingMatch
    ball = await session.get(Ball, (match_id, match.last_seq))
    if (
        match.status != "live"
        or not ball
        or vote.cycle != ball.cycle
        or ball.details.get("result") is not None
    ):
        raise Closed
    innings, over = 0, 0
    if isinstance(vote, Reaction):
        innings, over = vote.innings, vote.over
        if (innings, over) != (ball.innings, ball.over_number):
            raise Closed
    statement = (
        insert(FanVote)
        .values(
            match_id=match_id,
            user_id=user_id,
            cycle=vote.cycle,
            innings=innings,
            over_number=over,
            choice=vote.choice,
        )
        .on_conflict_do_nothing()
        .returning(FanVote.user_id)
    )
    return await session.scalar(statement) is not None


async def mine(session: AsyncSession, match_id: str, cycle: int, user_id: UUID) -> list[Vote]:
    rows = await session.scalars(
        select(FanVote).where(
            FanVote.match_id == match_id, FanVote.cycle == cycle, FanVote.user_id == user_id
        )
    )
    return [
        Reaction(cycle=cycle, innings=v.innings, over=v.over_number, choice=v.choice)
        if v.innings
        else TeamVote(cycle=cycle, choice=v.choice)
        for v in rows
    ]


async def snapshot(session: AsyncSession, match_id: str) -> dict | None:
    # Fetch only the live over and match poll. No fan identifiers leave the database.
    position = (
        await session.execute(
            select(Ball.cycle, Ball.innings, Ball.over_number)
            .join(Match, and_(Ball.match_id == Match.id, Ball.seq == Match.last_seq))
            .where(Match.id == match_id)
        )
    ).one_or_none()
    if position is None:
        return None
    cycle, innings, over = position
    rows = await session.execute(
        select(FanVote.choice, func.count())
        .where(
            FanVote.match_id == match_id,
            FanVote.cycle == cycle,
            or_(
                FanVote.innings == 0, and_(FanVote.innings == innings, FanVote.over_number == over)
            ),
        )
        .group_by(FanVote.choice)
    )
    counts = dict.fromkeys(("home", "away", "fire", "clap", "wow", "heart"), 0)
    counts.update(rows.all())
    return dict(
        type="fans",
        version=1,
        match_id=match_id,
        cycle=cycle,
        innings=innings,
        over=over,
        counts=counts,
    )
