from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.teams.repository import list_teams

router = APIRouter(prefix="/api/teams", tags=["teams"])


class TeamLineup(BaseModel):
    code: str
    name: str
    players: list[str]


@router.get("", response_model=list[TeamLineup])
async def teams(session: Annotated[AsyncSession, Depends(get_session)]):
    """Return public team rosters in batting order."""
    try:
        return await list_teams(session)
    except (DBAPIError, PoolTimeout, OSError) as exc:
        raise HTTPException(status_code=503, detail="Team data unavailable") from exc
