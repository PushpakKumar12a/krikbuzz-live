from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.supabase import Identity, Session, SupabaseAuth
from app.modules.auth.exceptions import AuthUnavailable
from app.modules.auth.repository import get_or_create_user, update_user_name
from app.modules.auth.schemas import AuthResponse, Login, Profile, Signup, display_name


class AuthService:
    def __init__(self, provider: SupabaseAuth, session: AsyncSession):
        self.provider = provider
        self.session = session

    async def authenticate(self, credentials: Login) -> tuple[AuthResponse, Session]:
        session = await self.provider.authenticate(credentials)
        name = credentials.name if isinstance(credentials, Signup) else None
        profile = await self._profile(session.user, name)
        return AuthResponse(token=session.access_token, user=profile), session

    async def refresh_session(self, refresh_token: str) -> tuple[AuthResponse, Session]:
        session = await self.provider.refresh(refresh_token)
        profile = await self._profile(session.user)
        return AuthResponse(token=session.access_token, user=profile), session

    async def current_user(self, token: str) -> Profile:
        identity = await self.provider.verify(token)
        return await self._profile(identity)

    async def update_name(self, token: str, name: str) -> Profile:
        identity = await self.provider.update_name(token, name)
        try:
            async with self.session.begin():
                user = await update_user_name(self.session, identity.id, name)
                return Profile(id=user.id, name=user.name, email=identity.email, role=user.role)
        except (SQLAlchemyError, OSError):
            raise AuthUnavailable() from None

    async def _profile(self, identity: Identity, name: str | None = None) -> Profile:
        if name is None:
            candidate = identity.user_metadata.get("name")
            try:
                name = display_name(candidate) if isinstance(candidate, str) else "Fan"
            except ValueError:
                name = "Fan"
        try:
            async with self.session.begin():
                user = await get_or_create_user(self.session, identity.id, name)
                return Profile(id=user.id, name=user.name, email=identity.email, role=user.role)
        except (SQLAlchemyError, OSError):
            raise AuthUnavailable() from None
