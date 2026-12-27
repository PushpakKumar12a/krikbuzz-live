from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from app.infrastructure.supabase import Session, SupabaseAuth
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
    ConfirmSession,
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


SESSION_COOKIE = "kb_session"
REFRESH_COOKIE = "kb_refresh"
REFRESH_MAX_AGE = 60 * 60 * 24 * 30
COOKIE_PATH = "/api/auth"


def _is_secure_request(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    if proto:
        return proto == "https"
    return request.url.scheme == "https"


def _check_cookie_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin or origin in request.app.state.frontend_origins:
        return
    parsed = urlsplit(origin)
    host = (
        request.headers.get("x-forwarded-host", request.headers.get("host", ""))
        .split(",")[0]
        .strip()
    )
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    if not (parsed.scheme and parsed.netloc and parsed.scheme == proto and parsed.netloc == host):
        raise AuthError(403, "Untrusted request origin")


def _set_auth_cookies(response: Response, request: Request, session: Session) -> None:
    secure = _is_secure_request(request)
    response.set_cookie(
        SESSION_COOKIE,
        session.access_token,
        max_age=session.expires_in,
        httponly=True,
        secure=secure,
        samesite="lax",
        path=COOKIE_PATH,
    )
    if session.refresh_token:
        response.set_cookie(
            REFRESH_COOKIE,
            session.refresh_token,
            max_age=REFRESH_MAX_AGE,
            httponly=True,
            secure=secure,
            samesite="lax",
            path=COOKIE_PATH,
        )


def _clear_auth_cookies(response: Response, request: Request) -> None:
    secure = _is_secure_request(request)
    for name in (SESSION_COOKIE, REFRESH_COOKIE):
        response.delete_cookie(
            name,
            path=COOKIE_PATH,
            httponly=True,
            secure=secure,
            samesite="lax",
        )


@router.post("/signup", dependencies=[Depends(check_attempts)])
async def signup(
    request: Request, response: Response, credentials: Signup, service: Service
) -> AuthResponse:
    auth, session = await service.authenticate(credentials)
    _set_auth_cookies(response, request, session)
    return auth


@router.post("/login", dependencies=[Depends(check_attempts)])
async def login(
    request: Request, response: Response, credentials: Login, service: Service
) -> AuthResponse:
    auth, session = await service.authenticate(credentials)
    _set_auth_cookies(response, request, session)
    return auth


def _unauthorized_clear(request: Request, detail: str) -> JSONResponse:
    err = JSONResponse(
        {"detail": detail},
        status_code=401,
        headers={"Cache-Control": "no-store", "WWW-Authenticate": "Bearer"},
    )
    _clear_auth_cookies(err, request)
    return err


@router.post("/refresh")
async def refresh(request: Request, response: Response, service: Service):
    _check_cookie_origin(request)
    access_token = request.cookies.get(SESSION_COOKIE)
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    if access_token:
        try:
            profile = await service.current_user(access_token)
            return AuthResponse(token=access_token, user=profile)
        except AuthError as exc:
            if exc.status != 401:
                raise
    if refresh_token:
        try:
            auth, session = await service.refresh_session(refresh_token)
            _set_auth_cookies(response, request, session)
            return auth
        except AuthError as exc:
            if exc.status == 401:
                return _unauthorized_clear(request, exc.detail)
            raise
    return _unauthorized_clear(request, "No active session")


@router.post("/confirm-session", dependencies=[Depends(check_attempts)])
async def confirm_session(
    request: Request,
    response: Response,
    body: ConfirmSession,
    token: Annotated[str, Depends(get_token)],
    service: Service,
) -> AuthResponse:
    _check_cookie_origin(request)
    profile = await service.current_user(token)
    if body.refresh_token is not None:
        raw_refresh = body.refresh_token.get_secret_value().strip()
        if raw_refresh:
            auth, session = await service.refresh_session(raw_refresh)
            if auth.user.id != profile.id:
                raise AuthError(401, "Invalid or expired session")
            _set_auth_cookies(response, request, session)
            return auth
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=body.expires_in,
        httponly=True,
        secure=_is_secure_request(request),
        samesite="lax",
        path=COOKIE_PATH,
    )
    return AuthResponse(token=token, user=profile)


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict[str, str]:
    _check_cookie_origin(request)
    _clear_auth_cookies(response, request)
    return {"status": "ok"}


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
