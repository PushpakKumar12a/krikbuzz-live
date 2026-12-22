"""Immutable scorecards and delivery inputs for a two-innings limited-overs match."""

from dataclasses import dataclass
from enum import StrEnum

BALLS_PER_OVER = 6
PLAYERS_PER_SIDE = 11


def format_overs(legal_balls: int) -> str:
    overs, balls = divmod(legal_balls, BALLS_PER_OVER)
    return f"{overs}.{balls}"


def _rate(runs: int, balls: int, scale: int = BALLS_PER_OVER) -> float | None:
    return round(runs * scale / balls, 2) if balls else None


class Wicket(StrEnum):
    BOWLED = "bowled"
    CAUGHT = "caught"
    LBW = "lbw"
    STUMPED = "stumped"
    RUN_OUT = "run_out"


@dataclass(frozen=True)
class Team:
    code: str
    players: tuple[int, ...]  # Player IDs in batting order.

    def __post_init__(self) -> None:
        if not self.code.strip() or not isinstance(self.players, tuple):
            raise ValueError("Supply a team code and an immutable batting order")
        if len(self.players) != PLAYERS_PER_SIDE or len(set(self.players)) != PLAYERS_PER_SIDE:
            raise ValueError("A side needs eleven distinct players")
        if any(type(player) is not int or player <= 0 for player in self.players):
            raise ValueError("Player IDs must be positive integers")


@dataclass(frozen=True)
class Extras:
    wides: int = 0  # Includes the automatic penalty.
    no_balls: int = 0
    byes: int = 0
    leg_byes: int = 0

    @property
    def total(self) -> int:
        return self.wides + self.no_balls + self.byes + self.leg_byes

    def __add__(self, other: "Extras") -> "Extras":
        return Extras(
            self.wides + other.wides,
            self.no_balls + other.no_balls,
            self.byes + other.byes,
            self.leg_byes + other.leg_byes,
        )


@dataclass(frozen=True)
class Delivery:
    bowler_id: int
    bat_runs: int = 0
    extras: Extras = Extras()
    wicket: Wicket | None = None
    run_out_id: int | None = None

    @property
    def legal(self) -> bool:
        return not (self.extras.wides or self.extras.no_balls)

    @property
    def total(self) -> int:
        return self.bat_runs + self.extras.total

    @property
    def running_runs(self) -> int:
        # The automatic wide/no-ball penalty never changes ends.
        return self.total - int(not self.legal)

    @property
    def charged_to_bowler(self) -> int:
        return self.bat_runs + self.extras.wides + self.extras.no_balls

    @property
    def bowler_wicket(self) -> bool:
        return self.wicket is not None and self.wicket != Wicket.RUN_OUT


@dataclass(frozen=True)
class Batter:
    player_id: int
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0
    dismissal: Wicket | None = None
    dismissed_by: int | None = None

    @property
    def strike_rate(self) -> float | None:
        return _rate(self.runs, self.balls, 100)


@dataclass(frozen=True)
class Bowler:
    player_id: int
    legal_balls: int = 0
    runs: int = 0
    wickets: int = 0
    maidens: int = 0
    wides: int = 0
    no_balls: int = 0

    @property
    def overs(self) -> str:
        return format_overs(self.legal_balls)

    @property
    def economy(self) -> float | None:
        return _rate(self.runs, self.legal_balls)


@dataclass(frozen=True)
class Over:
    number: int
    bowler_id: int
    legal_balls: int = 0
    runs: int = 0
    charged: int = 0
    wickets: int = 0

    @property
    def complete(self) -> bool:
        return self.legal_balls == BALLS_PER_OVER


@dataclass(frozen=True)
class Result:
    winner: str | None  # None for a tie.
    by_runs: int = 0
    by_wickets: int = 0


@dataclass(frozen=True)
class Innings:
    batting_team: Team
    bowling_team: Team
    overs_limit: int
    batting: tuple[Batter, ...]
    bowling: tuple[Bowler, ...]
    striker_id: int | None
    non_striker_id: int | None
    target: int | None = None
    extras: Extras = Extras()
    free_hit: bool = False
    last_over: Over | None = None
    last_delivery: Delivery | None = None

    @property
    def runs(self) -> int:
        return sum(batter.runs for batter in self.batting) + self.extras.total

    @property
    def wickets(self) -> int:
        return sum(batter.dismissal is not None for batter in self.batting)

    @property
    def legal_balls(self) -> int:
        return sum(bowler.legal_balls for bowler in self.bowling)

    @property
    def overs(self) -> str:
        return format_overs(self.legal_balls)

    @property
    def balls_left(self) -> int:
        return self.overs_limit * BALLS_PER_OVER - self.legal_balls

    @property
    def complete(self) -> bool:
        return (
            self.wickets == PLAYERS_PER_SIDE - 1
            or self.balls_left == 0
            or (self.target is not None and self.runs >= self.target)
        )

    @property
    def current_rate(self) -> float | None:
        return _rate(self.runs, self.legal_balls)

    @property
    def required_rate(self) -> float | None:
        if self.target is None or self.complete:
            return None
        return _rate(self.target - self.runs, self.balls_left)

    @property
    def result(self) -> Result | None:
        if self.target is None or not self.complete:
            return None
        if self.runs >= self.target:
            return Result(self.batting_team.code, by_wickets=PLAYERS_PER_SIDE - 1 - self.wickets)
        margin = self.target - 1 - self.runs
        return Result(self.bowling_team.code, by_runs=margin) if margin else Result(None)
