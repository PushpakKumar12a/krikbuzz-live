from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.notifications import repository
from app.modules.notifications.schemas import (
    MatchNotificationStatus,
    MatchNotificationUpdate,
    PushConfigResponse,
    UnsubscribeRequest,
)

router = APIRouter(tags=["notifications"])


def _public_key(request: Request) -> str | None:
    return getattr(request.app.state, "vapid_public_key", None)


@router.get("/api/push/config", response_model=PushConfigResponse)
async def push_config(request: Request) -> PushConfigResponse:
    key = _public_key(request)
    return PushConfigResponse(configured=bool(key), public_key=key)


@router.get(
    "/api/matches/{match_id}/notifications",
    response_model=MatchNotificationStatus,
)
async def notification_status(
    match_id: str,
    request: Request,
    response: Response,
    user: Annotated[Profile, Depends(current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> MatchNotificationStatus:
    response.headers["Cache-Control"] = "no-store"
    try:
        enabled, count = await repository.get_match_status(
            session, user_id=user.id, match_id=match_id
        )
    except repository.MatchNotFoundError:
        raise HTTPException(404, "Match not found") from None
    return MatchNotificationStatus(
        configured=bool(_public_key(request)),
        enabled=enabled,
        subscriptions=count,
    )


@router.post(
    "/api/matches/{match_id}/notifications",
    response_model=MatchNotificationStatus,
)
async def update_notification_preference(
    match_id: str,
    body: MatchNotificationUpdate,
    request: Request,
    response: Response,
    user: Annotated[Profile, Depends(current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> MatchNotificationStatus:
    response.headers["Cache-Control"] = "no-store"
    if not _public_key(request):
        raise HTTPException(503, "Push notifications are not configured")
    try:
        async with session.begin():
            await repository.set_match_preference(
                session,
                user_id=user.id,
                match_id=match_id,
                subscription=body.subscription,
                enabled=body.enabled,
            )
        enabled, count = await repository.get_match_status(
            session, user_id=user.id, match_id=match_id
        )
    except repository.MatchNotFoundError:
        raise HTTPException(404, "Match not found") from None
    except repository.EndpointConflict:
        raise HTTPException(409, "Push endpoint is already registered to another account") from None
    return MatchNotificationStatus(configured=True, enabled=enabled, subscriptions=count)


@router.post("/api/push/unsubscribe")
async def unsubscribe_device(
    body: UnsubscribeRequest,
    response: Response,
    user: Annotated[Profile, Depends(current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, bool]:
    response.headers["Cache-Control"] = "no-store"
    async with session.begin():
        removed = await repository.delete_subscription(
            session, user_id=user.id, endpoint=body.endpoint
        )
    return {"removed": removed}
