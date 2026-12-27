import asyncio
from uuid import UUID

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.core.config import Settings
from app.modules.auth.exceptions import AuthError, AuthUnavailable
from app.modules.auth.schemas import Login, Signup


class Identity(BaseModel):
    id: UUID
    email: str = Field(min_length=1)
    user_metadata: dict = Field(default_factory=dict)


class Session(BaseModel):
    access_token: str = Field(min_length=1, repr=False)
    refresh_token: str | None = Field(default=None, repr=False)
    expires_in: int = Field(default=3600, gt=0)
    user: Identity


def create_auth_client(settings: Settings) -> httpx.AsyncClient | None:
    if not settings.supabase_url or not settings.supabase_publishable_key:
        return None
    return httpx.AsyncClient(
        base_url=f"{settings.supabase_url}/auth/v1/",
        headers={"apikey": settings.supabase_publishable_key.get_secret_value()},
        timeout=httpx.Timeout(6, connect=3),
    )


class SupabaseAuth:
    def __init__(self, client: httpx.AsyncClient):
        self.client = client

    async def _request(self, method: str, path: str, **kwargs) -> dict:
        try:
            async with asyncio.timeout(8):
                response = await self.client.request(method, path, **kwargs)
        except (httpx.HTTPError, TimeoutError):
            raise AuthUnavailable() from None

        if response.status_code == 429:
            raise AuthError(429, "Too many attempts. Try again later.", retry_after=60)
        if response.status_code >= 500 or response.is_redirect:
            raise AuthUnavailable()
        if path == "user" and response.status_code in {400, 401, 403, 404}:
            raise AuthError(401, "Invalid or expired token")
        if path.startswith("token?grant_type=refresh_token") and response.status_code in {
            400,
            401,
            403,
        }:
            raise AuthError(401, "Invalid or expired session")
        try:
            body = response.json()
        except ValueError:
            raise AuthUnavailable() from None
        if not isinstance(body, dict):
            raise AuthUnavailable()
        if response.is_success:
            return body

        code = body.get("error_code")
        if path == "recover" and code == "user_not_found":
            return {}
        if code in ("user_already_exists", "email_exists"):
            raise AuthError(
                409,
                "That email address is already in use."
                if method == "PUT" and path == "user"
                else "Unable to create this account. Try signing in.",
            )
        if method == "PUT" and path == "user" and response.status_code in {400, 422}:
            if code == "same_password":
                raise AuthError(422, "Choose a different password")
            raise AuthError(422, "Check your account details and try again")
        if code == "email_not_confirmed":
            raise AuthError(403, "Confirm your email before signing in")
        if code == "invalid_credentials":
            raise AuthError(401, "Invalid email or password")
        if response.status_code in {400, 422} and path == "signup":
            raise AuthError(422, "Check your email and password requirements")
        raise AuthUnavailable()

    async def authenticate(self, credentials: Login) -> Session:
        payload = {
            "email": str(credentials.email),
            "password": credentials.password.get_secret_value(),
        }
        signup = isinstance(credentials, Signup)
        if signup:
            payload["data"] = {"name": credentials.name}
        path = "signup" if signup else "token?grant_type=password"
        body = await self._request("POST", path, json=payload)
        if signup and body.get("id") and not body.get("access_token"):
            raise AuthError(403, "Confirm your email before signing in")
        try:
            return Session.model_validate(body)
        except ValidationError:
            raise AuthUnavailable() from None

    async def send_recovery_email(self, email: str, redirect: str) -> None:
        await self._request(
            "POST", "recover", params={"redirect_to": redirect}, json={"email": email}
        )

    async def update_password(self, token: str, password: str) -> None:
        await self._request(
            "PUT", "user", headers={"Authorization": f"Bearer {token}"}, json={"password": password}
        )

    async def update_email(self, token: str, email: str) -> None:
        await self._request(
            "PUT", "user", headers={"Authorization": f"Bearer {token}"}, json={"email": email}
        )

    async def update_name(self, token: str, name: str) -> Identity:
        body = await self._request(
            "PUT",
            "user",
            headers={"Authorization": f"Bearer {token}"},
            json={"data": {"name": name}},
        )
        try:
            return Identity.model_validate(body)
        except ValidationError:
            raise AuthUnavailable() from None

    async def verify(self, token: str) -> Identity:
        body = await self._request("GET", "user", headers={"Authorization": f"Bearer {token}"})
        try:
            return Identity.model_validate(body)
        except ValidationError:
            raise AuthUnavailable() from None

    async def refresh(self, refresh_token: str) -> Session:
        body = await self._request(
            "POST",
            "token?grant_type=refresh_token",
            json={"refresh_token": refresh_token},
        )
        try:
            return Session.model_validate(body)
        except ValidationError:
            raise AuthUnavailable() from None
