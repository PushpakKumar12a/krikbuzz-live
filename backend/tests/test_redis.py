from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from redis.asyncio.connection import SSLConnection
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core.config import Settings
from app.infrastructure.redis.client import create_redis_client
from app.main import create_app


def test_upstash_uses_tls() -> None:
    url = "rediss://default:test-password@sample.upstash.io:6379"
    settings = Settings(_env_file=None, redis_url=url)
    client = create_redis_client(settings)
    assert client.connection_pool.connection_class is SSLConnection
    assert "test-password" not in repr(settings)


@pytest.mark.parametrize(
    "url",
    [
        "https://sample.upstash.io",
        "redis://default:test-password@sample.upstash.io:6379",
        "rediss://sample.upstash.io",
        "rediss://default:test-password@sample.upstash.io:6379?ssl_cert_reqs=none",
        "rediss://default:test-password@sample.upstash.io:bad",
    ],
)
def test_rejects_invalid_remote_redis_settings(url: str) -> None:
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, redis_url=url)
    assert "test-password" not in str(error.value)


def test_local_redis_allowed() -> None:
    settings = Settings(_env_file=None, redis_url="redis://localhost:6379/0")
    assert create_redis_client(settings) is not None


def test_unconfigured_redis(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(_env_file=None, redis_url=None)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    with TestClient(create_app()) as client:
        assert client.get("/api/ready/redis").status_code == 503
        assert client.get("/api/health").json() == {"status": "ok"}


def test_redis_readiness_and_cleanup(monkeypatch: pytest.MonkeyPatch) -> None:
    redis = AsyncMock()
    redis.ping.side_effect = [True, RedisConnectionError("private detail"), TimeoutError()]
    monkeypatch.setattr("app.main.create_redis_client", lambda settings: redis)
    with TestClient(create_app()) as client:
        assert client.get("/api/ready/redis").json() == {"status": "ok"}
        for _ in range(2):
            response = client.get("/api/ready/redis")
            assert response.status_code == 503
            assert response.json() == {"detail": "Redis unavailable"}
        assert client.get("/api/health").json() == {"status": "ok"}
    redis.aclose.assert_awaited_once()
