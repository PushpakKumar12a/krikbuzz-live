"""Integration tests for Web Push subscriptions, wicket queueing and worker cleanup."""

import asyncio
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import Settings
from app.database.session import create_engine, database_url
from app.modules.commentary.models import BallCommentary, InningsSummary
from app.modules.matches.models import Match
from app.modules.notifications import repository as repo
from app.modules.notifications.models import PushDelivery, PushPreference, PushSubscription
from app.modules.notifications.schemas import PushKeys, PushSubscriptionInput
from app.modules.notifications.sender import SendResult
from app.modules.scoring.models import Ball
from app.modules.users.models import User
from app.simulator import coordinator
from app.workers.push_worker import process_once


class _FakeSender:
    def __init__(self, results: list[SendResult]):
        self._results = list(results)
        self.sent = []

    async def send(self, target, payload):
        self.sent.append((target, payload))
        return self._results.pop(0) if self._results else SendResult("sent")


@pytest.fixture
def local(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires seeded local krikbuzz_test database")
    settings = Settings(_env_file=None, database_url=url, redis_url=None)
    db = database_url(settings)
    if db.host not in {"localhost", "127.0.0.1", "::1"} or db.database != "krikbuzz_test":
        pytest.fail("Use an isolated loopback krikbuzz_test database")
    monkeypatch.setattr(coordinator, "INTERVAL_SECONDS", 0)
    return settings


@asynccontextmanager
async def push_fixture(settings):
    engine = create_engine(settings)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    match_id = uuid4().hex
    user_a = uuid4()
    user_b = uuid4()
    try:
        async with sessions.begin() as session:
            session.add_all(
                [
                    User(id=user_a, name="Fan A", role="fan"),
                    User(id=user_b, name="Fan B", role="fan"),
                    Match(id=match_id, home_code="MBR", away_code="BLZ", overs_limit=2),
                ]
            )
        yield match_id, user_a, user_b, sessions
    finally:
        async with sessions.begin() as session:
            await session.execute(delete(PushDelivery).where(PushDelivery.match_id == match_id))
            await session.execute(delete(PushPreference).where(PushPreference.match_id == match_id))
            await session.execute(
                delete(PushSubscription).where(PushSubscription.user_id.in_((user_a, user_b)))
            )
            await session.execute(delete(InningsSummary).where(InningsSummary.match_id == match_id))
            await session.execute(delete(BallCommentary).where(BallCommentary.match_id == match_id))
            await session.execute(delete(Ball).where(Ball.match_id == match_id))
            await session.execute(delete(Match).where(Match.id == match_id))
            await session.execute(delete(User).where(User.id.in_((user_a, user_b))))
        await engine.dispose()


def _sub(token: str) -> PushSubscriptionInput:
    return PushSubscriptionInput(
        endpoint=f"https://fcm.googleapis.com/fcm/send/{token}",
        keys=PushKeys(p256dh="BOr_test_p256dh_key_value_1234567890", auth="authSecret123456"),
    )


def test_wicket_push_queue_dedup_conflict_retry_and_expired_cleanup(local):
    async def check():
        async with push_fixture(local) as (match_id, user_a, user_b, sessions):
            sub_input = _sub(uuid4().hex)
            async with sessions.begin() as session:
                sub = await repo.set_match_preference(
                    session,
                    user_id=user_a,
                    match_id=match_id,
                    subscription=sub_input,
                    enabled=True,
                )
                sub_id = sub.id

            # Another user cannot hijack the same endpoint.
            with pytest.raises(repo.EndpointConflict):
                async with sessions.begin() as session:
                    await repo.set_match_preference(
                        session,
                        user_id=user_b,
                        match_id=match_id,
                        subscription=sub_input,
                        enabled=True,
                    )

            async with sessions() as session:
                enabled, count = await repo.get_match_status(
                    session, user_id=user_a, match_id=match_id
                )
            assert (enabled, count) == (True, 1)

            # Seed one wicket ball and verify duplicate enqueue stays idempotent.
            wicket_seq = None
            async with sessions.begin() as session:
                session.add(
                    Ball(
                        match_id=match_id,
                        seq=1,
                        cycle=1,
                        innings=1,
                        over_number=1,
                        recorded_at=datetime.now(UTC),
                        details={
                            "batting_team": "MBR",
                            "striker_id": 1,
                            "dismissed_id": 1,
                            "wicket": "bowled",
                            "score": {"runs": 4, "wickets": 1, "overs": "0.1"},
                        },
                    )
                )
                await session.flush()
                assert await repo.enqueue_wicket_push(session, match_id, 1) == 1
                assert await repo.enqueue_wicket_push(session, match_id, 1) == 0
                wicket_seq = 1

            async with sessions() as session:
                queued = await session.scalar(
                    select(func.count())
                    .select_from(PushDelivery)
                    .where(PushDelivery.match_id == match_id, PushDelivery.seq == wicket_seq)
                )
            assert queued == 1

            # Transient error schedules retry without deleting the subscription.
            sender = _FakeSender([SendResult("retry", "HTTP_503", retry_after=0)])
            assert await process_once(sessions, sender, match_id=match_id) is True
            assert len(sender.sent) == 1
            _, payload = sender.sent[0]
            assert payload.url == f"/matches/{match_id}"
            assert payload.tag == f"wicket:{match_id}:{wicket_seq}"
            assert "WICKET!" in payload.title

            # Expired response (410) removes the subscription and cascades its deliveries.
            async with sessions.begin() as session:
                row = await session.get(PushDelivery, (sub_id, match_id, wicket_seq))
                assert row is not None and row.status == "pending"
                row.next_attempt_at = await session.scalar(select(func.statement_timestamp()))
            expired_sender = _FakeSender([SendResult("expired", "HTTP_410")])
            assert await process_once(sessions, expired_sender, match_id=match_id) is True

            async with sessions() as session:
                assert await session.get(PushSubscription, sub_id) is None
                remaining = await session.scalar(
                    select(func.count())
                    .select_from(PushDelivery)
                    .where(PushDelivery.match_id == match_id)
                )
            assert remaining == 0

    asyncio.run(check())
