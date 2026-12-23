from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.leaderboard.repository import UnknownCycle, history, standings
from app.modules.leaderboard.schemas import History, Leaderboard

router = APIRouter(prefix="/api/matches", tags=["leaderboard"])
Session = Annotated[AsyncSession, Depends(get_session)]
Cycle = Annotated[int | None, Query(ge=1, le=2**31 - 1)]


@router.get("/{match_id}/leaderboard")
async def leaderboard(
    match_id: str,
    response: Response,
    session: Session,
    cycle: Cycle = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=2**31 - 1)] = 0,
) -> Leaderboard:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await standings(session, match_id, cycle, limit=limit, offset=offset)
    except UnknownCycle:
        raise HTTPException(404, "Match cycle not found") from None
    except (SQLAlchemyError, OSError, ValueError):
        raise HTTPException(503, "Leaderboard unavailable") from None


@router.get("/{match_id}/predictions/me")
async def my_predictions(
    match_id: str,
    response: Response,
    session: Session,
    user: Annotated[Profile, Depends(current_user)],
    cycle: Cycle = None,
) -> History:
    response.headers["Cache-Control"] = "private, no-store"
    try:
        return await history(session, match_id, user.id, cycle)
    except UnknownCycle:
        raise HTTPException(404, "Match cycle not found") from None
    except (SQLAlchemyError, OSError, ValueError):
        raise HTTPException(503, "Prediction history unavailable") from None
