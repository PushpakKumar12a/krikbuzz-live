from dataclasses import asdict, dataclass

from app.modules.scoring.domain import Innings, Team
from app.modules.scoring.rules import score_delivery, start_chase, start_innings
from app.simulator.delivery_generator import generate_delivery


@dataclass(frozen=True)
class Checkpoint:
    seq: int
    cycle: int
    score: Innings

    @property
    def innings(self) -> int:
        return 1 if self.score.target is None else 2


def initial_state(home: Team, away: Team, overs_limit: int) -> Checkpoint:
    return Checkpoint(0, 1, start_innings(home, away, overs_limit))


def advance(previous: Checkpoint, *, match_id: str) -> tuple[Checkpoint, dict]:
    """A terminal delivery remains visible until the next scheduled tick."""
    cycle, before = previous.cycle, previous.score
    if before.complete:
        if before.target is None:
            before = start_chase(before)
        else:
            # The previous chasing team opens the next cycle.
            cycle += 1
            before = start_innings(before.batting_team, before.bowling_team, before.overs_limit)

    seq = previous.seq + 1
    delivery = generate_delivery(before, seed=f"{match_id}:{seq}")
    after = score_delivery(before, delivery)
    ball = after.last_delivery
    over = after.last_over
    assert ball is not None and over is not None
    details = {
        "batting_team": before.batting_team.code,
        "striker_id": before.striker_id,
        "non_striker_id": before.non_striker_id,
        "next_striker_id": after.striker_id,
        "next_non_striker_id": after.non_striker_id,
        "bowler_id": ball.bowler_id,
        "bat_runs": ball.bat_runs,
        "extras": asdict(ball.extras),
        "runs": ball.total,
        "wicket": ball.wicket.value if ball.wicket else None,
        "dismissed_id": before.striker_id if ball.bowler_wicket else ball.run_out_id,
        "legal": ball.legal,
        "free_hit": before.free_hit,
        "over_complete": over.complete,
        "over_runs": over.runs,
        "score": {
            "runs": after.runs,
            "wickets": after.wickets,
            "legal_balls": after.legal_balls,
            "overs": after.overs,
            "current_rate": after.current_rate,
            "target": after.target,
            "required_rate": after.required_rate,
        },
        "innings_complete": after.complete,
        "result": asdict(after.result) if after.result else None,
    }
    return Checkpoint(seq, cycle, after), details
