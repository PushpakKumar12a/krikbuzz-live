from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.commentary import repository
from app.modules.commentary.schemas import CommentaryList

router = APIRouter(prefix="/api/matches", tags=["commentary"])
Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/{match_id}/commentary")
async def get_commentary(
    match_id: str,
    session: Session,
    since: Annotated[int, Query(ge=0, le=2**63 - 1)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> CommentaryList:
    try:
        items = await repository.list_commentary(session, match_id, since=since, limit=limit)
    except (SQLAlchemyError, OSError):
        raise HTTPException(503, "Commentary unavailable") from None
    if items is None:
        raise HTTPException(404, "Match not found")
    return CommentaryList(commentary=items)
