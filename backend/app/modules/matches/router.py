from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.matches.repository import balls_since, list_matches, scorecard

router = APIRouter(prefix="/api/matches", tags=["matches"])


class MatchSummary(BaseModel):
    id: str
    status: str
    home_team: str
    away_team: str
    overs_limit: int
    last_seq: int


@router.get("", response_model=list[MatchSummary])
async def matches(session: Annotated[AsyncSession, Depends(get_session)]):
    try:
        return await list_matches(session)
    except (DBAPIError, PoolTimeout, OSError) as exc:
        raise HTTPException(status_code=503, detail="Match data unavailable") from exc


@router.get("/{match_id}/balls")
async def balls(
    match_id: str,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    since: Annotated[int, Query(ge=0, le=2**63 - 1)] = 0,
):
    response.headers["Cache-Control"] = "no-store"
    try:
        events = await balls_since(session, match_id, since)
    except (DBAPIError, PoolTimeout, OSError):
        raise HTTPException(503, "Match data unavailable") from None
    if events is None:
        raise HTTPException(404, "Match not found")
    return {"balls": events}


@router.get("/{match_id}/scorecard")
async def match_scorecard(
    match_id: str,
    cycle: Annotated[int, Query(ge=1, le=2**31 - 1)],
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    response.headers["Cache-Control"] = "no-store"
    try:
        snapshot = await scorecard(session, match_id, cycle)
    except (DBAPIError, PoolTimeout, OSError):
        raise HTTPException(503, "Scorecard unavailable") from None
    if snapshot is None:
        raise HTTPException(404, "Match cycle not found")
    return snapshot
