import asyncio
import json
import os
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from redis.exceptions import RedisError
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.dependencies import get_session
from app.database.session import create_engine, database_url
from app.main import create_app
from app.modules.admin.grant_admin import grant_admin
from app.modules.auth.repository import get_or_create_user
from app.modules.users.models import User

LOGIN = {"email": "fan@example.com", "password": "test-pass-123"}
SIGNUP = {**LOGIN, "name": "  Test Fan  "}
IDENTITY = {
    "id": str(uuid4()),
    "email": LOGIN["email"],
    "user_metadata": {"name": "Test Fan", "role": "admin"},
    "role": "authenticated",
}
SESSION = {"access_token": "test-access", "refresh_token": "private-refresh", "user": IDENTITY}
AUTH = {"Authorization": "Bearer test-access"}


def auth_app(monkeypatch, handler, database=None):
    settings = Settings(
        _env_file=None,
        database_url=database,
        redis_url=None,
        supabase_url="https://project.example",
        supabase_publishable_key="test-key",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    redis = AsyncMock()
    redis.eval.return_value = -1
    monkeypatch.setattr("app.main.create_redis_client", lambda settings: redis)
    monkeypatch.setattr(
        "app.main.create_auth_client",
        lambda settings: httpx.AsyncClient(
            base_url="https://project.example/auth/v1/",
            headers={"apikey": "test-key"},
            transport=httpx.MockTransport(handler),
        ),
    )
    return create_app()


@pytest.fixture
def client(monkeypatch):
    def handle(request):
        assert request.headers["apikey"] == "test-key"
        if request.url.path == "/auth/v1/user":
            assert request.headers["Authorization"] == AUTH["Authorization"]
            return httpx.Response(200, json=IDENTITY)
        assert "authorization" not in request.headers
        if request.url.path == "/auth/v1/signup":
            assert json.loads(request.content) == {**LOGIN, "data": {"name": "Test Fan"}}
        else:
            assert request.url.path == "/auth/v1/token"
            assert request.url.params["grant_type"] == "password"
            assert json.loads(request.content) == LOGIN
        return httpx.Response(200, json=SESSION)

    async def empty_session():
        async with AsyncSession() as session:
            yield session

    app = auth_app(monkeypatch, handle)
    app.dependency_overrides[get_session] = empty_session
    user = User(id=UUID(IDENTITY["id"]), name="Test Fan", role="fan")
    monkeypatch.setattr("app.modules.auth.service.get_or_create_user", AsyncMock(return_value=user))
    with TestClient(app) as client:
        yield client


def test_auth_contract_and_role_source(client):
    expected = {"id": IDENTITY["id"], "email": LOGIN["email"], "name": "Test Fan", "role": "fan"}
    for path, body in [("signup", SIGNUP), ("login", LOGIN)]:
        response = client.post(f"/api/auth/{path}", json=body)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {"token": "test-access", "user": expected}
        cookies = response.headers.get_list("set-cookie")
        assert any(
            c.startswith("kb_session=test-access;") and "HttpOnly" in c and "Path=/api/auth" in c
            for c in cookies
        )
        assert any(
            c.startswith("kb_refresh=private-refresh;") and "HttpOnly" in c and "Path=/api/auth" in c
            for c in cookies
        )
    assert client.get("/api/auth/me", headers=AUTH).json() == expected
    assert client.post("/api/matches/demo/simulate", headers=AUTH).status_code == 403


def test_session_refresh_and_logout_cookies(monkeypatch):
    calls = []

    def handle(request):
        calls.append((request.method, request.url.path, request.url.params.get("grant_type")))
        if request.url.path == "/auth/v1/token":
            grant = request.url.params.get("grant_type")
            payload = json.loads(request.content)
            if grant == "password":
                return httpx.Response(200, json=SESSION)
            assert grant == "refresh_token"
            if payload == {"refresh_token": "expired-refresh"}:
                return httpx.Response(400, json={"error_code": "refresh_token_not_found"})
            if payload == {"refresh_token": "outage-refresh"}:
                return httpx.Response(503, json={"msg": "down"})
            assert payload == {"refresh_token": "private-refresh"}
            return httpx.Response(
                200,
                json={
                    "access_token": "rotated-access",
                    "refresh_token": "rotated-refresh",
                    "expires_in": 3600,
                    "user": IDENTITY,
                },
            )
        assert request.url.path == "/auth/v1/user"
        if request.headers["Authorization"] == "Bearer test-access":
            return httpx.Response(200, json=IDENTITY)
        return httpx.Response(401, json={"error_code": "bad_jwt"})

    async def empty_session():
        async with AsyncSession() as session:
            yield session

    app = auth_app(monkeypatch, handle)
    app.dependency_overrides[get_session] = empty_session
    user = User(id=UUID(IDENTITY["id"]), name="Test Fan", role="fan")
    monkeypatch.setattr("app.modules.auth.service.get_or_create_user", AsyncMock(return_value=user))

    with TestClient(app) as client:
        assert client.post("/api/auth/refresh").status_code == 401
        assert (
            client.post("/api/auth/refresh", headers={"origin": "https://evil.example"}).status_code
            == 403
        )
        assert (
            client.post("/api/auth/logout", headers={"origin": "https://evil.example"}).status_code
            == 403
        )

        # Valid access cookie restores session without calling refresh_token.
        login = client.post("/api/auth/login", json=LOGIN)
        assert login.status_code == 200
        restored = client.post("/api/auth/refresh", headers={"origin": "http://localhost:3000"})
        assert restored.status_code == 200
        assert restored.json()["token"] == "test-access"
        assert ("POST", "/auth/v1/token", "refresh_token") not in calls

        # Expired access cookie falls back to refresh_token and rotates both cookies.
        client.cookies.clear()
        rotated = client.post(
            "/api/auth/refresh",
            headers={
                "origin": "http://localhost:3000",
                "cookie": "kb_session=stale-access; kb_refresh=private-refresh",
            },
        )
        assert rotated.status_code == 200
        assert rotated.json()["token"] == "rotated-access"
        set_cookies = rotated.headers.get_list("set-cookie")
        assert any(c.startswith("kb_session=rotated-access;") for c in set_cookies)
        assert any(c.startswith("kb_refresh=rotated-refresh;") for c in set_cookies)

        # Transient provider outage keeps cookies intact.
        outage = client.post(
            "/api/auth/refresh",
            headers={"cookie": "kb_refresh=outage-refresh"},
        )
        assert outage.status_code == 503
        assert not any("Max-Age=0" in c for c in outage.headers.get_list("set-cookie"))

        # Invalid refresh token returns 401 and clears cookies.
        expired = client.post(
            "/api/auth/refresh",
            headers={"cookie": "kb_refresh=expired-refresh"},
        )
        assert expired.status_code == 401
        assert len([c for c in expired.headers.get_list("set-cookie") if "Max-Age=0" in c]) == 2

        # Logout clears both cookies.
        out = client.post("/api/auth/logout", headers={"origin": "http://localhost:3000"})
        assert out.status_code == 200
        assert out.json() == {"status": "ok"}
        assert len([c for c in out.headers.get_list("set-cookie") if "Max-Age=0" in c]) == 2


def test_password_recovery(monkeypatch):
    origin = "http://localhost:3000"
    email = {"email": LOGIN["email"]}
    password = {"password": LOGIN["password"]}
    calls = []

    def handle(request):
        calls.append(request.method)
        if request.url.path == "/auth/v1/recover":
            assert request.url.params["redirect_to"] == f"{origin}/reset-password"
            assert json.loads(request.content) == email
            return httpx.Response(200, json={})
        assert request.url.path == "/auth/v1/user"
        assert request.headers["Authorization"] == AUTH["Authorization"]
        assert json.loads(request.content) == password
        return httpx.Response(200, json=IDENTITY)

    with TestClient(auth_app(monkeypatch, handle)) as client:
        forgot = "/api/auth/forgot-password"
        reset = "/api/auth/reset-password"
        assert (
            client.post(forgot, headers={"origin": "https://other.example"}, json=email).status_code
            == 403
        )
        response = client.post(forgot, headers={"origin": origin}, json=email)
        assert response.json() == {"status": "ok"}
        assert response.headers["cache-control"] == "no-store"
        assert client.post(reset, json=password).status_code == 401
        assert client.post(reset, headers=AUTH, json={"password": "short"}).status_code == 422
        assert client.post(reset, headers=AUTH, json=password).json() == {"status": "ok"}
    assert calls == ["POST", "PUT"]


def test_account_settings_email_and_profile_update(monkeypatch):
    def handle(request):
        assert request.url.path == "/auth/v1/user"
        assert request.headers["Authorization"] == AUTH["Authorization"]
        payload = json.loads(request.content)
        if "email" in payload:
            if payload["email"] == "taken@gmail.com":
                return httpx.Response(422, json={"error_code": "email_exists"})
            return httpx.Response(200, json={**IDENTITY, "email": payload["email"]})
        assert payload == {"data": {"name": "Updated Fan"}}
        return httpx.Response(200, json={**IDENTITY, "user_metadata": {"name": "Updated Fan"}})

    async def empty_session():
        async with AsyncSession() as session:
            yield session

    app = auth_app(monkeypatch, handle)
    app.dependency_overrides[get_session] = empty_session
    updated = User(id=UUID(IDENTITY["id"]), name="Updated Fan", role="fan")
    monkeypatch.setattr(
        "app.modules.auth.service.update_user_name", AsyncMock(return_value=updated)
    )
    with TestClient(app) as client:
        assert (
            client.post("/api/auth/change-email", json={"email": "new@gmail.com"}).status_code
            == 401
        )
        assert (
            client.post(
                "/api/auth/change-email", headers=AUTH, json={"email": "bad-email"}
            ).status_code
            == 422
        )
        conflict = client.post(
            "/api/auth/change-email", headers=AUTH, json={"email": "taken@gmail.com"}
        )
        assert conflict.status_code == 409
        changed = client.post(
            "/api/auth/change-email", headers=AUTH, json={"email": "new@gmail.com"}
        )
        assert changed.status_code == 200
        assert changed.headers["cache-control"] == "no-store"
        assert changed.json() == {"status": "ok", "pending_email": "new@gmail.com"}

        assert (
            client.post("/api/auth/update-profile", json={"name": "Updated Fan"}).status_code == 401
        )
        assert (
            client.post("/api/auth/update-profile", headers=AUTH, json={"name": "   "}).status_code
            == 422
        )
        profile = client.post(
            "/api/auth/update-profile", headers=AUTH, json={"name": "Updated Fan"}
        )
        assert profile.status_code == 200
        assert profile.json()["name"] == "Updated Fan"


@pytest.mark.parametrize(
    "changes",
    [
        {"name": "   "},
        {"password": "short"},
        {"email": "bad"},
        {"role": "admin"},
        {"password": "a" * 73},
        {"name": "x" * 81},
        {"password": "a" * 1025},
    ],
)
def test_invalid_signup_redacts_credentials(client, changes):
    body = {**SIGNUP, **changes}
    response = client.post("/api/auth/signup", json=body)
    assert response.status_code == 422
    assert body["password"] not in response.text
    assert "input" not in response.json()


@pytest.mark.parametrize("authorization", ["", "Basic invalid", "Bearer ", "Bearer a b"])
def test_bearer_required(client, authorization):
    response = client.get("/api/auth/me", headers={"Authorization": authorization})
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    ("endpoint", "status", "body", "expected"),
    [
        ("signup", 200, IDENTITY, 403),
        ("signup", 422, {"error_code": "user_already_exists"}, 409),
        ("signup", 422, {"error_code": "weak_password"}, 422),
        ("login", 400, {"error_code": "invalid_credentials"}, 401),
        ("login", 400, {"error_code": "email_not_confirmed"}, 403),
        ("login", 429, {}, 429),
        ("login", 502, {}, 503),
        ("login", 200, {"refresh_token": "private"}, 503),
        ("me", 403, {"error_code": "bad_jwt"}, 401),
    ],
)
def test_provider_errors(client, endpoint, status, body, expected):
    client.app.state.auth_client.request = AsyncMock(
        return_value=httpx.Response(status, json={**body, "msg": "private provider details"})
    )
    if endpoint == "me":
        response = client.get("/api/auth/me", headers=AUTH)
    else:
        response = client.post(
            f"/api/auth/{endpoint}", json=SIGNUP if endpoint == "signup" else LOGIN
        )
    assert response.status_code == expected
    assert "private" not in response.text
    assert "token" not in response.json()


def test_rate_limit_and_redis_outage(client):
    client.app.state.redis.eval.side_effect = [23, RedisError()]
    client.app.state.auth_client.request = AsyncMock()
    blocked = client.post("/api/auth/signup", json=SIGNUP)
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "23"
    assert client.post("/api/auth/login", json=LOGIN).status_code == 503
    client.app.state.auth_client.request.assert_not_awaited()


def test_auth_timeout_and_database_failure(client, monkeypatch):
    monkeypatch.setattr(
        "app.modules.auth.service.get_or_create_user",
        AsyncMock(side_effect=OperationalError("sql", {}, Exception("private"))),
    )
    response = client.post("/api/auth/signup", json=SIGNUP)
    assert response.status_code == 503
    assert SESSION["access_token"] not in response.text
    client.app.state.auth_client.request = AsyncMock(side_effect=httpx.ReadTimeout("private"))
    assert client.post("/api/auth/login", json=LOGIN).status_code == 503


def test_database_roles_and_repeated_login(monkeypatch):
    uri = os.getenv("TEST_DATABASE_URL")
    if not uri:
        pytest.skip("Requires a migrated local krikbuzz_test database")
    settings = Settings(_env_file=None, database_url=uri)
    url = database_url(settings)
    if url.host not in {"127.0.0.1", "localhost", "::1"} or url.database != "krikbuzz_test":
        pytest.fail("Integration tests require a loopback krikbuzz_test database")

    def handle(request):
        return httpx.Response(200, json=IDENTITY if request.method == "GET" else SESSION)

    app = auth_app(monkeypatch, handle, uri)
    with TestClient(app) as client:
        response = client.post("/api/auth/signup", json=SIGNUP)
        assert response.json()["user"]["role"] == "fan"
        assert client.post("/api/matches/demo/simulate", headers=AUTH).status_code == 403
        asyncio.run(promote_test_user(settings))
        assert client.post("/api/auth/login", json=LOGIN).json()["user"]["role"] == "admin"
        assert client.get("/api/auth/me", headers=AUTH).json()["role"] == "admin"
        tick = client.post("/api/matches/demo/simulate", headers=AUTH)
        assert tick.status_code == 200
        assert tick.json()["last_seq"] >= 1
        assert client.post("/api/matches/missing/simulate", headers=AUTH).status_code == 404


async def promote_test_user(settings):
    engine = create_engine(settings)
    try:
        async with async_sessionmaker(engine).begin() as session:
            user_id = UUID(IDENTITY["id"])
            await grant_admin(session, user_id)
            user = await get_or_create_user(session, user_id, "Changed name")
            assert user.name == "Test Fan"
            assert user.role == "admin"
    finally:
        await engine.dispose()


def test_confirm_session_sets_cookies_and_checks_identity(client, monkeypatch):
    async def fake_user(_session, user_id, name):
        return User(id=user_id, name=name, role="fan")

    monkeypatch.setattr("app.modules.auth.service.get_or_create_user", fake_user)
    other = {**IDENTITY, "id": str(uuid4())}
    client.app.state.auth_client.request = AsyncMock(
        side_effect=[
            httpx.Response(200, json=IDENTITY),
            httpx.Response(
                200,
                json={
                    "access_token": "fresh-access",
                    "refresh_token": "fresh-ref",
                    "user": IDENTITY,
                },
            ),
        ]
    )
    ok = client.post(
        "/api/auth/confirm-session",
        headers={**AUTH, "Origin": "http://localhost:3000"},
        json={"refresh_token": "private-refresh", "expires_in": 3600},
    )
    assert ok.status_code == 200
    assert ok.json()["token"] == "fresh-access"
    set_cookies = ok.headers.get_list("set-cookie")
    assert any("kb_session=fresh-access" in c and "HttpOnly" in c for c in set_cookies)
    assert any("kb_refresh=fresh-ref" in c and "HttpOnly" in c for c in set_cookies)

    client.cookies.clear()
    client.app.state.auth_client.request = AsyncMock(
        side_effect=[
            httpx.Response(200, json=IDENTITY),
            httpx.Response(
                200,
                json={"access_token": "other-access", "refresh_token": "other-ref", "user": other},
            ),
        ]
    )
    mismatch = client.post(
        "/api/auth/confirm-session",
        headers={**AUTH, "Origin": "http://localhost:3000"},
        json={"refresh_token": "other-refresh"},
    )
    assert mismatch.status_code == 401
    assert mismatch.headers.get_list("set-cookie") == []

    untrusted = client.post(
        "/api/auth/confirm-session",
        headers={**AUTH, "Origin": "https://evil.example"},
        json={},
    )
    assert untrusted.status_code == 403
