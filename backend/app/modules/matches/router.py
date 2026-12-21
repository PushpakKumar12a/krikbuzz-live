from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.matches.repository import list_matches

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
