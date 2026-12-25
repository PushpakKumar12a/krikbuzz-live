import re
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", env_ignore_empty=True, hide_input_in_errors=True
    )

    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    supabase_url: str | None = None
    supabase_publishable_key: SecretStr | None = None
    database_url: SecretStr | None = None
    database_ca_pem: SecretStr | None = None
    simulator_secret: SecretStr | None = None
    redis_url: SecretStr | None = None
    groq_api_key: SecretStr | None = None
    groq_moderation_model: str = "openai/gpt-oss-20b"
    ai_provider: Literal["groq"] = "groq"
    ai_model: str | None = None
    ai_timeout_seconds: float = Field(default=6.0, gt=0, le=30)
    ai_max_retries: int = Field(default=1, ge=0, le=3)
    vapid_public_key: str | None = None
    vapid_private_key: SecretStr | None = None
    vapid_subject: str | None = None

    @field_validator("vapid_subject")
    @classmethod
    def validate_vapid_subject(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not (value.startswith("mailto:") and "@" in value) and not value.startswith("https://"):
            raise ValueError("Use a mailto: email or https:// URL for VAPID_SUBJECT")
        return value

    @field_validator("simulator_secret")
    @classmethod
    def validate_simulator_secret(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None and not re.fullmatch(
            r"[A-Za-z0-9._~-]{32,8192}", value.get_secret_value()
        ):
            raise ValueError("Use a random URL-safe simulator secret with 32 to 8192 characters")
        return value

    @field_validator("supabase_url")
    @classmethod
    def validate_supabase_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        url = urlsplit(value)
        local = url.hostname in {"localhost", "127.0.0.1", "::1"}
        if not url.hostname or (url.scheme != "https" and not (local and url.scheme == "http")):
            raise ValueError("Use an HTTPS Supabase project URL")
        if url.username or url.password or url.path not in {"", "/"} or url.query or url.fragment:
            raise ValueError("Use the Supabase project origin")
        return value.rstrip("/")

    @field_validator("redis_url")
    @classmethod
    def validate_redis_url(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        try:
            uri = urlsplit(value.get_secret_value())
            port = uri.port
        except ValueError:
            raise ValueError("Invalid Redis connection URI") from None

        if not uri.hostname or port == 0 or uri.query or uri.fragment:
            raise ValueError("Provide a Redis host and a valid port without URL options")
        if uri.path not in {"", "/"} and not uri.path[1:].isdigit():
            raise ValueError("Invalid Redis database number")
        if uri.scheme == "redis" and uri.hostname in {"localhost", "127.0.0.1", "::1", "redis"}:
            return value
        if uri.scheme != "rediss" or not uri.password:
            raise ValueError("Use the authenticated rediss:// TCP connection URI for Upstash")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
