from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.commentary import repository, summary_repository
from app.modules.commentary.schemas import CommentaryList, InningsSummaryList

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


@router.get("/{match_id}/summaries")
async def get_summaries(
    match_id: str,
    response: Response,
    session: Session,
    cycle: Annotated[int | None, Query(ge=1, le=2**31 - 1)] = None,
) -> InningsSummaryList:
    response.headers["Cache-Control"] = "no-store"
    try:
        data = await summary_repository.list_summaries(session, match_id, cycle=cycle)
    except (SQLAlchemyError, OSError):
        raise HTTPException(503, "Summaries unavailable") from None
    if data is None:
        raise HTTPException(404, "Match not found")
    return data
