from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.predictions.domain import Bucket, Window
from app.modules.predictions.repository import WindowClosed, insert_prediction, open_window


class DuplicatePrediction(Exception):
    pass


async def submit_prediction(
    session: AsyncSession,
    match_id: str,
    user_id: UUID,
    *,
    innings: int,
    over: int,
    bucket: Bucket,
    cycle: int | None = None,
) -> Window:
    async with session.begin():
        window = await open_window(session, match_id, lock=True)
        if (innings, over) != (window.innings, window.over):
            raise WindowClosed
        if cycle is not None and window.cycle != cycle:
            raise WindowClosed
        if not await insert_prediction(session, match_id, user_id, window, bucket):
            raise DuplicatePrediction
    return window
