from dataclasses import dataclass

from pydantic import TypeAdapter
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.commentary.repository import enqueue_ball
from app.modules.commentary.summary_repository import enqueue_summary
from app.modules.matches.models import Match
from app.modules.notifications.repository import enqueue_wicket_push
from app.modules.players.models import Player
from app.modules.predictions.domain import Window
from app.modules.predictions.repository import settle_predictions
from app.modules.scoring.domain import Team
from app.modules.scoring.models import Ball
from app.simulator.engine import Checkpoint, advance, initial_state

INTERVAL_SECONDS = 2.0
checkpoint_adapter = TypeAdapter(Checkpoint)


class MatchNotFound(Exception):
    pass


@dataclass(frozen=True)
class Tick:
    advanced: bool
    last_seq: int
    retry_after: float


async def _restore(session: AsyncSession, match: Match) -> Checkpoint:
    if match.simulation is not None:
        checkpoint = checkpoint_adapter.validate_python(match.simulation)
        if checkpoint.seq != match.last_seq or match.last_ball_at is None:
            raise ValueError("Inconsistent simulator checkpoint")
        return checkpoint
    if match.last_seq or match.last_ball_at is not None:
        raise ValueError("Missing simulator checkpoint")
    rows = (
        await session.execute(
            select(Player.team_code, Player.id)
            .where(Player.team_code.in_([match.home_code, match.away_code]))
            .order_by(Player.batting_order)
        )
    ).all()
    home = Team(match.home_code, tuple(pid for code, pid in rows if code == match.home_code))
    away = Team(match.away_code, tuple(pid for code, pid in rows if code == match.away_code))
    return initial_state(home, away, match.overs_limit)


async def tick(session: AsyncSession, match_id: str) -> Tick:
    """Serialize the due check, sequence allocation and score update on the match row."""
    async with session.begin():
        row = (
            await session.execute(
                select(Match, func.statement_timestamp())
                .where(Match.id == match_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        ).one_or_none()
        if row is None:
            raise MatchNotFound(match_id)
        match, now = row
        if match.last_ball_at is not None:
            remaining = INTERVAL_SECONDS - (now - match.last_ball_at).total_seconds()
            if remaining > 0:
                return Tick(False, match.last_seq, remaining)

        previous = await _restore(session, match)
        state, details = advance(previous, match_id=match_id)
        assert state.score.last_over is not None
        session.add(
            Ball(
                match_id=match_id,
                seq=state.seq,
                cycle=state.cycle,
                innings=state.innings,
                over_number=state.score.last_over.number,
                recorded_at=now,
                details=details,
            )
        )
        match.simulation = checkpoint_adapter.dump_python(state, mode="json")
        match.last_seq = state.seq
        match.last_ball_at = now
        match.status = "live"
        # Flush the delivery first so commentary and settlement FKs can reference it.
        await session.flush()
        await enqueue_ball(session, match_id, state.seq)
        if details.get("wicket"):
            await enqueue_wicket_push(session, match_id, state.seq)
        over = state.score.last_over
        if over.complete or state.score.complete:
            await settle_predictions(
                session,
                match_id,
                Window(state.cycle, state.innings, over.number),
                state.seq,
                completed_runs=over.runs if over.complete else None,
                innings_complete=state.score.complete,
            )
        if state.score.complete:
            await enqueue_summary(session, match_id, state.cycle, state.innings, state.seq)
    return Tick(True, state.seq, INTERVAL_SECONDS)
