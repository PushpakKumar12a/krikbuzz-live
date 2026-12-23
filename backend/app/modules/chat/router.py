from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.providers.base import ProviderUnavailable
from app.ai.services.moderation import Blocked
from app.core.dependencies import get_session
from app.infrastructure.redis.chat_limit import LimitUnavailable, TooManyMessages
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.chat.repository import history
from app.modules.chat.schemas import ChatEvent, ChatHistory, ChatInput
from app.modules.chat.service import MatchNotFound, send_message

router = APIRouter(prefix="/api/matches", tags=["chat"])
Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/{match_id}/chat")
async def read_chat(
    match_id: str,
    response: Response,
    session: Session,
    before: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> ChatHistory:
    response.headers["Cache-Control"] = "no-store"
    try:
        page = await history(session, match_id, before, limit)
    except (SQLAlchemyError, OSError):
        raise HTTPException(503, "Chat unavailable") from None
    if page is None:
        raise HTTPException(404, "Match not found")
    return page


@router.post("/{match_id}/chat")
async def post_chat(
    match_id: str,
    body: ChatInput,
    request: Request,
    response: Response,
    user: Annotated[Profile, Depends(current_user)],
    session: Session,
) -> ChatEvent:
    response.headers["Cache-Control"] = "no-store"
    state = request.app.state
    try:
        return await send_message(
            session,
            match_id,
            user,
            body.text,
            redis=state.redis,
            provider=state.moderator,
            hub=state.chat_hub,
        )
    except MatchNotFound:
        raise HTTPException(404, "Match not found") from None
    except TooManyMessages as exc:
        raise HTTPException(
            429,
            "Five messages per ten seconds. Try again shortly.",
            headers={"Retry-After": str(exc.retry_after)},
        ) from None
    except Blocked:
        raise HTTPException(422, "Message blocked by moderation") from None
    except ProviderUnavailable:
        raise HTTPException(503, "Moderation unavailable. Please try again later.") from None
    except (LimitUnavailable, SQLAlchemyError, OSError):
        raise HTTPException(503, "Chat unavailable. Please try again later.") from None
