import asyncio
import os
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.main import create_app
from app.modules.matches.models import Match
from app.modules.players.models import Player
from app.modules.users.models import User
from seeds.seed import seed_demo


def test_postgres_url() -> None:
    settings = Settings(_env_file=None, database_url="postgresql://user:p%40ss@db.example/test")
    url = database_url(settings)
    assert url.drivername == "postgresql+asyncpg"
    assert url.password == "p@ss"
    assert url.query["ssl"] == "require"


def test_custom_database_ca_requires_hostname_verification() -> None:
    settings = Settings(
        _env_file=None,
        database_url="postgresql://db.example/test?sslmode=verify-full&sslrootcert=ca.crt",
    )
    url = database_url(settings)
    assert url.query == {"ssl": "verify-full", "sslrootcert": "ca.crt"}


def test_database_ca_from_environment() -> None:
    settings = Settings(
        _env_file=None,
        database_url="postgresql://db.example/test?sslmode=verify-full",
        database_ca_pem="line1\\nline2",
    )
    with (
        patch("app.database.session.ssl.create_default_context") as context,
        patch("app.database.session.create_async_engine") as engine,
    ):
        create_engine(settings)
        context.assert_called_once_with(cadata="line1\nline2")
        assert engine.call_args.kwargs["connect_args"]["ssl"] is context.return_value


def test_database_ca_rejects_missing_hostname_verification() -> None:
    settings = Settings(
        _env_file=None,
        database_url="postgresql://db.example/test",
        database_ca_pem="certificate",
    )
    with pytest.raises(ValueError, match="verify-full"):
        create_engine(settings)


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://remote.example/db?sslmode=disable",
        "postgresql://remote.example/db?sslmode=require&sslrootcert=ca.crt",
        "https://example.org",
    ],
)
def test_invalid_database_url(url: str) -> None:
    with pytest.raises(ValueError):
        database_url(Settings(_env_file=None, database_url=url))


def test_supabase_transaction_pooler_disables_prepared_cache() -> None:
    from sqlalchemy.pool import NullPool

    url = (
        "postgresql://user:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
    )
    settings = Settings(_env_file=None, database_url=url)
    with patch("app.database.session.create_async_engine") as engine:
        create_engine(settings)
        kwargs = engine.call_args.kwargs
        assert kwargs["poolclass"] is NullPool
        assert kwargs["connect_args"]["statement_cache_size"] == 0
        assert kwargs["connect_args"]["prepared_statement_cache_size"] == 0


def test_matches_without_database(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(_env_file=None, database_url=None, redis_url=None)
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    with TestClient(create_app()) as client:
        assert client.get("/api/matches").status_code == 503
        assert client.get("/api/teams").status_code == 503
        assert client.get("/api/health").json() == {"status": "ok"}


def test_migrated_database(monkeypatch: pytest.MonkeyPatch) -> None:
    uri = os.getenv("TEST_DATABASE_URL")
    if not uri:
        pytest.skip("Set TEST_DATABASE_URL to a migrated, seeded local test database")
    settings = Settings(_env_file=None, database_url=uri, redis_url=None)
    url = database_url(settings)
    if url.host not in {"127.0.0.1", "localhost", "::1"} or url.database != "krikbuzz_test":
        pytest.fail("Integration tests require a loopback krikbuzz_test database")

    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    with TestClient(create_app()) as client:
        response = client.get("/api/matches")
        assert response.status_code == 200
        demo = next(item for item in response.json() if item["id"] == "demo")
        assert demo["home_team"] != demo["away_team"]
        assert demo["overs_limit"] == 20
        teams = client.get("/api/teams").json()
        assert {team["name"] for team in teams} == {demo["home_team"], demo["away_team"]}
        assert all(len(team["players"]) == 11 for team in teams)
        assert next(t for t in teams if t["code"] == "MBR")["players"][:2] == [
            "Kabir Rao",
            "Amar Nair",
        ]

    asyncio.run(check_constraints(settings))


async def check_constraints(settings: Settings) -> None:
    engine = create_engine(settings)
    try:
        # Roll back all changes, including the simulated match progress.
        async with AsyncSession(engine) as session:
            match = await session.get(Match, "demo")
            match.last_seq = 42
            match.status = "live"
            await session.flush()
            await seed_demo(session)
            await session.refresh(match)
            assert (match.last_seq, match.status) == (42, "live")
            counts = await session.execute(
                select(Player.team_code, func.count()).group_by(Player.team_code)
            )
            assert dict(counts.all()) == {"MBR": 11, "BLZ": 11}
            user = User(id=uuid4(), name="Fan")
            session.add(user)
            await session.flush()
            assert user.role == "fan"
            invalid_rows = [
                User(id=uuid4(), name="Fan", role="owner"),
                Player(team_code="MBR", name="Duplicate", batting_order=1),
                Player(team_code="MBR", name="Outside XI", batting_order=12),
                Player(team_code="NONE", name="Unknown team", batting_order=1),
                Match(id="same", home_code="MBR", away_code="MBR", overs_limit=20),
            ]
            for row in invalid_rows:
                with pytest.raises(IntegrityError):
                    async with session.begin_nested():
                        session.add(row)
                        await session.flush()
    finally:
        await engine.dispose()
