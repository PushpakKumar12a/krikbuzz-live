from types import SimpleNamespace
from unittest.mock import patch

import pytest
from pydantic import ValidationError
from pywebpush import WebPushException

from app.modules.notifications.schemas import (
    PushKeys,
    PushSubscriptionInput,
    WicketNotificationPayload,
)
from app.modules.notifications.sender import SubscriptionTarget, WebPushSender

TARGET = SubscriptionTarget(
    id=1,
    endpoint="https://fcm.googleapis.com/fcm/send/sample-token-123",
    p256dh="BOr_test_p256dh_key_value_1234567890",
    auth="authSecret123456",
)
PAYLOAD = WicketNotificationPayload(
    title="WICKET! Mumbai Breakers 45/1",
    body="Kabir Rao is out (bowled) at 5.2 ov.",
    url="/matches/demo",
    tag="wicket:demo:32",
)


def test_push_subscription_validates_https_public_endpoint_and_keys():
    sub = PushSubscriptionInput(
        endpoint=TARGET.endpoint,
        keys=PushKeys(p256dh=TARGET.p256dh, auth=TARGET.auth),
    )
    assert sub.endpoint == TARGET.endpoint

    for bad_url in [
        "http://fcm.googleapis.com/fcm/send/insecure",
        "https://localhost/push/123456",
        "https://127.0.0.1/push/123456",
        "https://169.254.169.254/latest/meta-data",
        "https://10.0.0.5/internal/hook",
        "https://user:pass@fcm.googleapis.com/fcm/send/123",
    ]:
        with pytest.raises(ValidationError):
            PushSubscriptionInput(
                endpoint=bad_url,
                keys=PushKeys(p256dh=TARGET.p256dh, auth=TARGET.auth),
            )

    with pytest.raises(ValidationError):
        PushKeys(p256dh="invalid key with spaces!", auth=TARGET.auth)


def test_webpush_sender_maps_sent_expired_and_retry():
    sender = WebPushSender(
        vapid_private_key="fake-key",
        vapid_subject="mailto:admin@example.com",
    )

    with patch("app.modules.notifications.sender.webpush", return_value=None) as mock_push:
        result = sender._send_sync(TARGET, PAYLOAD)
        assert result.status == "sent"
        assert mock_push.call_args.kwargs["ttl"] == 300
        assert mock_push.call_args.kwargs["vapid_claims"] == {"sub": "mailto:admin@example.com"}

    for status in (404, 410):
        exc = WebPushException("gone", response=SimpleNamespace(status_code=status))
        with patch("app.modules.notifications.sender.webpush", side_effect=exc):
            result = sender._send_sync(TARGET, PAYLOAD)
            assert result.status == "expired"
            assert result.error_code == f"HTTP_{status}"

    exc_503 = WebPushException("unavailable", response=SimpleNamespace(status_code=503))
    with patch("app.modules.notifications.sender.webpush", side_effect=exc_503):
        result = sender._send_sync(TARGET, PAYLOAD)
        assert result.status == "retry"
        assert result.error_code == "HTTP_503"

    with patch("app.modules.notifications.sender.webpush", side_effect=TimeoutError("timed out")):
        result = sender._send_sync(TARGET, PAYLOAD)
        assert result.status == "retry"
        assert result.error_code == "TimeoutError"
