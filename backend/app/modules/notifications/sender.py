import asyncio
import json
from dataclasses import dataclass
from typing import Literal, Protocol

from pywebpush import WebPushException, webpush

from app.modules.notifications.schemas import WicketNotificationPayload

SendStatus = Literal["sent", "retry", "expired"]


@dataclass(frozen=True)
class SubscriptionTarget:
    id: int
    endpoint: str
    p256dh: str
    auth: str


@dataclass(frozen=True)
class SendResult:
    status: SendStatus
    error_code: str | None = None
    retry_after: float | None = None


class PushSender(Protocol):
    async def send(
        self, target: SubscriptionTarget, payload: WicketNotificationPayload
    ) -> SendResult: ...


def _parse_retry_after(value: str | None) -> float | None:
    if not value:
        return None
    try:
        parsed = float(value)
    except ValueError:
        return None
    return min(60.0, max(1.0, parsed))


class WebPushSender:
    """Thin async wrapper around pywebpush with bounded timeout and short live TTL."""

    def __init__(
        self,
        *,
        vapid_private_key: str,
        vapid_subject: str,
        timeout_seconds: float = 8.0,
        ttl_seconds: int = 300,
    ) -> None:
        self._vapid_private_key = vapid_private_key
        self._vapid_subject = vapid_subject
        self._timeout = timeout_seconds
        self._ttl = ttl_seconds

    def _send_sync(
        self, target: SubscriptionTarget, payload: WicketNotificationPayload
    ) -> SendResult:
        try:
            webpush(
                subscription_info={
                    "endpoint": target.endpoint,
                    "keys": {"p256dh": target.p256dh, "auth": target.auth},
                },
                data=json.dumps(payload.model_dump()),
                vapid_private_key=self._vapid_private_key,
                vapid_claims={"sub": self._vapid_subject},
                ttl=self._ttl,
                timeout=self._timeout,
            )
            return SendResult("sent")
        except WebPushException as exc:
            status = getattr(exc, "status_code", None)
            if status is None and exc.response is not None:
                status = exc.response.status_code
            if status in (404, 410):
                return SendResult("expired", f"HTTP_{status}")
            retry_after = _parse_retry_after(getattr(exc, "retry_after", None))
            code = f"HTTP_{status}" if status is not None else "WebPushException"
            return SendResult("retry", code, retry_after)
        except (OSError, TimeoutError, ValueError) as exc:
            return SendResult("retry", type(exc).__name__)

    async def send(
        self, target: SubscriptionTarget, payload: WicketNotificationPayload
    ) -> SendResult:
        return await asyncio.to_thread(self._send_sync, target, payload)
