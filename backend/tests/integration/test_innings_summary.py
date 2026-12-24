"""Integration tests for deduplicated 3-highlight innings summaries."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.ai.exceptions import InvalidStructuredOutput
from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.modules.commentary import summary_repository as repo
from app.modules.commentary.models import BallCommentary, InningsSummary
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.simulator import coordinator
from app.workers.summary_worker import process_once

from .server import serve


@pytest.fixture
def local(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires seeded local krikbuzz_test database")
    settings = Settings(_env_file=None, database_url=url, redis_url=None)
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    return settings


@asynccontextmanager
async def short_match(settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    key = uuid4().hex
    try:
        async with sessions.begin() as session:
            session.add(Match(id=key, home_code="MBR", away_code="BLZ", overs_limit=1))
        yield key, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(InningsSummary).where(InningsSummary.match_id == key))
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == key))
            await session.execute(delete(Ball).where(Ball.match_id == key))
            await session.execute(delete(Match).where(Match.id == key))
        await engine.dispose()


def test_innings_summary_is_deduplicated_strictly_three_and_served_over_http(local):
    async def check():
        async with (
            short_match(local) as (key, sessions),
            serve() as (base, _),
            httpx.AsyncClient(base_url=base.replace("ws://", "http://"), trust_env=False) as client,
        ):
            assert (await client.get(f"/api/matches/{uuid4().hex}/summaries")).status_code == 404

            # Play until 1st innings completes (1-over match).
            completed_seq = None
            for _ in range(25):
                async with sessions() as session:
                    tick = await coordinator.tick(session, key)
                    ball = await session.get(Ball, (key, tick.last_seq))
                    if ball.details["innings_complete"]:
                        completed_seq = ball.seq
                        break
            assert completed_seq is not None

            # Duplicate enqueue attempts keep exactly one summary row.
            async with sessions.begin() as session:
                await repo.enqueue_summary(session, key, 1, 1, completed_seq)
                await repo.enqueue_summary(session, key, 1, 1, completed_seq)
                count = await session.scalar(
                    select(func.count()).where(InningsSummary.match_id == key)
                )
                assert count == 1

            # DB constraint rejects anything other than exactly 3 highlights.
            with pytest.raises(IntegrityError):
                async with sessions.begin() as session:
                    await session.execute(
                        text(
                            "UPDATE krikbuzz.innings_summaries "
                            "SET source = 'ai', highlights = '[\"only one\"]'::jsonb "
                            "WHERE match_id = :m AND cycle = 1 AND innings = 1"
                        ),
                        {"m": key},
                    )

            # Fallback runs on bad provider output and stays visible via HTTP.
            bad_provider = AsyncMock()
            bad_provider.complete.side_effect = InvalidStructuredOutput()
            assert await process_once(sessions, bad_provider, match_id=key) is True
            fb = await client.get(f"/api/matches/{key}/summaries?cycle=1")
            assert fb.status_code == 200
            item = fb.json()["summaries"][0]
            assert item["source"] == "fallback" and len(item["highlights"]) == 3

            # Delete and backfill recovers the completed innings summary row.
            async with sessions.begin() as session:
                await session.execute(delete(InningsSummary).where(InningsSummary.match_id == key))
            async with sessions.begin() as session:
                assert await repo.backfill_missing_summaries(session, match_id=key) == 1

            # Valid AI generation writes exactly 3 grounded highlights and marks complete.
            async with sessions() as session:
                facts = await repo.load_summary_facts(session, key, 1, 1)
            assert facts is not None
            ai_lines = [
                f"{facts.batting_team} made {facts.runs}/{facts.wickets} ({facts.overs} ov).",
                f"Extras totaled {facts.extras_total} with {facts.total_fours} fours.",
                f"Innings {facts.innings} closed at run rate {facts.run_rate}.",
            ]
            ai_provider = AsyncMock()
            ai_provider.model = "test-model"
            ai_provider.complete.return_value = json.dumps({"highlights": ai_lines})
            assert await process_once(sessions, ai_provider, match_id=key) is True

            res = await client.get(f"/api/matches/{key}/summaries")
            assert res.status_code == 200
            body = res.json()
            assert body["cycle"] == 1 and len(body["summaries"]) == 1
            summary = body["summaries"][0]
            assert summary["source"] == "ai" and summary["status"] == "complete"
            assert summary["highlights"] == ai_lines

            # No duplicate job runs after completion.
            assert await process_once(sessions, ai_provider, match_id=key) is False

    asyncio.run(check())
