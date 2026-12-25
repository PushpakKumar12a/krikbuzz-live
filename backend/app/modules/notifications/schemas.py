import ipaddress
import re
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator

_BASE64URL = re.compile(r"^[A-Za-z0-9_-]+=*$")


def validate_push_endpoint(value: str) -> str:
    url = urlsplit(value)
    if url.scheme != "https" or not url.hostname:
        raise ValueError("Push endpoint must be an HTTPS URL")
    if url.username or url.password or url.fragment:
        raise ValueError("Push endpoint must not include credentials or fragments")
    host = url.hostname.lower()
    if host == "localhost" or host.endswith(".localhost"):
        raise ValueError("Push endpoint host is not allowed")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip is not None and not ip.is_global:
        raise ValueError("Push endpoint IP address must be public")
    return value


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=20, max_length=256)
    auth: str = Field(min_length=12, max_length=128)

    @field_validator("p256dh", "auth")
    @classmethod
    def check_base64url(cls, value: str) -> str:
        if not _BASE64URL.fullmatch(value):
            raise ValueError("Push key must be base64url encoded")
        return value


class PushSubscriptionInput(BaseModel):
    endpoint: str = Field(min_length=16, max_length=1024)
    keys: PushKeys

    @field_validator("endpoint")
    @classmethod
    def check_endpoint(cls, value: str) -> str:
        return validate_push_endpoint(value)


class PushConfigResponse(BaseModel):
    configured: bool
    public_key: str | None = None


class MatchNotificationUpdate(BaseModel):
    subscription: PushSubscriptionInput
    enabled: bool = True


class MatchNotificationStatus(BaseModel):
    configured: bool
    enabled: bool
    subscriptions: int = 0


class UnsubscribeRequest(BaseModel):
    endpoint: str = Field(min_length=16, max_length=1024)

    @field_validator("endpoint")
    @classmethod
    def check_endpoint(cls, value: str) -> str:
        return validate_push_endpoint(value)


class WicketNotificationPayload(BaseModel):
    title: str
    body: str
    url: str
    tag: str
