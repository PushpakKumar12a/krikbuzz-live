from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.infrastructure.supabase import SupabaseAuth
from app.modules.auth.dependencies import (
    check_attempts,
    current_user,
    get_auth_provider,
    get_auth_service,
    get_token,
)
from app.modules.auth.exceptions import AuthError
from app.modules.auth.schemas import (
    AuthResponse,
    DisplayNameUpdate,
    Login,
    NewPassword,
    Profile,
    RecoveryEmail,
    Signup,
)
from app.modules.auth.service import AuthService


def prevent_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/auth", tags=["auth"], dependencies=[Depends(prevent_caching)])
Service = Annotated[AuthService, Depends(get_auth_service)]
Provider = Annotated[SupabaseAuth, Depends(get_auth_provider)]


@router.post("/signup", dependencies=[Depends(check_attempts)])
async def signup(credentials: Signup, service: Service) -> AuthResponse:
    return await service.authenticate(credentials)


@router.post("/login", dependencies=[Depends(check_attempts)])
async def login(credentials: Login, service: Service) -> AuthResponse:
    return await service.authenticate(credentials)


@router.get("/me")
async def me(user: Annotated[Profile, Depends(current_user)]) -> Profile:
    return user


@router.post("/forgot-password", dependencies=[Depends(check_attempts)])
async def forgot_password(request: Request, body: RecoveryEmail, provider: Provider):
    origin = request.headers.get("origin")
    if not origin or origin not in request.app.state.frontend_origins:
        raise AuthError(403, "Untrusted recovery origin")
    await provider.send_recovery_email(str(body.email), f"{origin}/reset-password")
    return {"status": "ok"}


@router.post("/reset-password", dependencies=[Depends(check_attempts)])
async def reset_password(
    body: NewPassword, token: Annotated[str, Depends(get_token)], provider: Provider
):
    await provider.update_password(token, body.password.get_secret_value())
    return {"status": "ok"}


@router.post("/change-email", dependencies=[Depends(check_attempts)])
async def change_email(
    body: RecoveryEmail, token: Annotated[str, Depends(get_token)], provider: Provider
):
    await provider.update_email(token, str(body.email))
    return {"status": "ok", "pending_email": str(body.email)}


@router.post("/update-profile", dependencies=[Depends(check_attempts)])
async def update_profile(
    body: DisplayNameUpdate, token: Annotated[str, Depends(get_token)], service: Service
) -> Profile:
    return await service.update_name(token, body.name)
