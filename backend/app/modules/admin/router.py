from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.auth.dependencies import require_admin
from app.realtime.broadcaster import publish_pending
from app.simulator.coordinator import MatchNotFound, Tick, tick

router = APIRouter(tags=["admin"], dependencies=[Depends(require_admin)])


@router.post("/api/matches/{match_id}/simulate")
async def simulate(
    match_id: str, request: Request, session: Annotated[AsyncSession, Depends(get_session)]
) -> Tick:
    """Attempt one due delivery without resetting the match or bypassing the clock."""
    try:
        result = await tick(session, match_id)
        await publish_pending(
            request.app.state.sessions, request.app.state.redis, match_id=match_id
        )
        return result
    except MatchNotFound:
        raise HTTPException(404, "Match not found") from None
    except (SQLAlchemyError, OSError, ValueError):
        raise HTTPException(503, "Simulation unavailable") from None
