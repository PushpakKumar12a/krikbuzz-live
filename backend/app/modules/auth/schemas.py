from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator


def display_name(value: str) -> str:
    value = value.strip()
    if not value or len(value) > 80 or not value.isprintable():
        raise ValueError("Invalid display name")
    return value


class RecoveryEmail(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    email: EmailStr


class Login(RecoveryEmail):
    password: Annotated[SecretStr, Field(min_length=1, max_length=1024)]


class NewPassword(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    password: SecretStr

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: SecretStr) -> SecretStr:
        password = value.get_secret_value()
        if len(password) < 8 or len(password.encode()) > 72:
            raise ValueError("Use at least 8 characters and at most 72 bytes")
        return value


class DisplayNameUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return display_name(value)


class Signup(Login, NewPassword, DisplayNameUpdate):
    pass


class Profile(BaseModel):
    id: UUID
    email: str
    name: str
    role: Literal["fan", "admin"]


class ConfirmSession(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    refresh_token: SecretStr | None = None
    expires_in: Annotated[int, Field(gt=0, le=86400)] = 3600


class AuthResponse(BaseModel):
    token: str = Field(repr=False)
    user: Profile
