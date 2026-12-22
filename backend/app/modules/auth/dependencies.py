from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.infrastructure.redis.rate_limiter import limit_auth_attempts
from app.infrastructure.supabase import SupabaseAuth
from app.modules.auth.exceptions import AuthError, AuthUnavailable
from app.modules.auth.schemas import Profile
from app.modules.auth.service import AuthService

bearer = HTTPBearer(auto_error=False)


async def check_attempts(request: Request) -> None:
    address = request.client.host if request.client else "unknown"
    await limit_auth_attempts(request.app.state.redis, address)


def get_auth_provider(request: Request) -> SupabaseAuth:
    client = request.app.state.auth_client
    if client is None:
        raise AuthUnavailable()
    return SupabaseAuth(client)


def get_auth_service(
    provider: Annotated[SupabaseAuth, Depends(get_auth_provider)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AuthService:
    return AuthService(provider, session)


def get_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    if credentials is None:
        raise AuthError(401, "Bearer token required")
    token = credentials.credentials
    if len(token) > 8192 or not token.isascii() or not token.isprintable() or " " in token:
        raise AuthError(401, "Invalid bearer token")
    return token


async def current_user(
    token: Annotated[str, Depends(get_token)],
    service: Annotated[AuthService, Depends(get_auth_service)],
) -> Profile:
    return await service.current_user(token)


def require_admin(user: Annotated[Profile, Depends(current_user)]) -> Profile:
    if user.role != "admin":
        raise AuthError(403, "Admin access required")
    return user
