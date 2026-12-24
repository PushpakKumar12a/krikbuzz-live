from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.fan_votes import repository
from app.modules.fan_votes.schemas import Vote
from app.modules.fan_votes.service import cast_vote

router = APIRouter(prefix="/api/matches", tags=["fan votes"])
Session = Annotated[AsyncSession, Depends(get_session)]
Fan = Annotated[Profile, Depends(current_user)]


@router.get("/{match_id}/fan-votes/me")
async def my_votes(
    match_id: str,
    cycle: Annotated[int, Query(ge=1, le=2**31 - 1)],
    response: Response,
    user: Fan,
    session: Session,
) -> list[Vote]:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await repository.mine(session, match_id, cycle, user.id)
    except (SQLAlchemyError, OSError):
        raise HTTPException(503, "Votes unavailable") from None


@router.post("/{match_id}/fan-votes")
async def vote(
    match_id: str, body: Vote, request: Request, response: Response, user: Fan, session: Session
) -> Vote:
    response.headers["Cache-Control"] = "no-store"
    try:
        await cast_vote(session, match_id, user.id, body, request.app.state.hub)
    except repository.MissingMatch:
        raise HTTPException(404, "Match not found") from None
    except repository.Closed:
        raise HTTPException(409, "Voting closed or already recorded") from None
    except (SQLAlchemyError, OSError):
        raise HTTPException(503, "Voting unavailable") from None
    return body
