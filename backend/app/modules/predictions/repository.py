from uuid import UUID

from sqlalchemy import case, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.matches.models import Match
from app.modules.predictions.domain import Bucket, Window, next_window, points_for
from app.modules.predictions.models import Prediction
from app.modules.scoring.models import Ball


class MatchNotFound(Exception):
    pass


class WindowClosed(Exception):
    pass


class InconsistentMatch(Exception):
    pass


async def open_window(session: AsyncSession, match_id: str, *, lock: bool = False) -> Window:
    statement = select(Match.status, Match.last_seq, Match.overs_limit).where(Match.id == match_id)
    if lock:
        # Multiple fans can submit together. The simulator's FOR UPDATE waits for all of them.
        statement = statement.with_for_update(read=True)
    match = (await session.execute(statement)).one_or_none()
    if match is None:
        raise MatchNotFound
    if match.status == "completed":
        raise WindowClosed
    if not match.last_seq:
        return next_window(None, match.overs_limit, False)

    # Read the recorded delivery after acquiring the lock, including any tick we waited for.
    last = await session.get(Ball, (match_id, match.last_seq))
    if last is None or not isinstance(last.details.get("innings_complete"), bool):
        raise InconsistentMatch
    position = Window(last.cycle, last.innings, last.over_number)
    return next_window(position, match.overs_limit, last.details["innings_complete"])


async def insert_prediction(
    session: AsyncSession, match_id: str, user_id: UUID, window: Window, bucket: Bucket
) -> bool:
    statement = (
        insert(Prediction)
        .values(
            match_id=match_id,
            user_id=user_id,
            cycle=window.cycle,
            innings=window.innings,
            over_number=window.over,
            bucket=bucket.value,
        )
        .on_conflict_do_nothing()
        .returning(Prediction.user_id)
    )
    return await session.scalar(statement) is not None


async def settle_predictions(
    session: AsyncSession,
    match_id: str,
    position: Window,
    seq: int,
    *,
    completed_runs: int | None,
    innings_complete: bool,
) -> None:
    """Use the caller's scoring transaction. Never increment an existing award."""
    pending = update(Prediction).where(
        Prediction.match_id == match_id,
        Prediction.cycle == position.cycle,
        Prediction.innings == position.innings,
        Prediction.settled_seq.is_(None),
    )
    if completed_runs is not None:
        awards = {bucket.value: points_for(bucket, completed_runs) for bucket in Bucket}
        await session.execute(
            pending.where(Prediction.over_number == position.over).values(
                settled_seq=seq,
                actual_runs=completed_runs,
                points=case(awards, value=Prediction.bucket),
            )
        )
    if innings_complete:
        # Void an unfinished over and any forecast for an over that will never start.
        await session.execute(
            pending.where(Prediction.over_number >= position.over).values(settled_seq=seq)
        )
