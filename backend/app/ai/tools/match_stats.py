"""Allowlisted deterministic cricket statistics tools built from stored match deliveries."""

from dataclasses import dataclass
from typing import Literal

from app.modules.scoring.domain import (
    BALLS_PER_OVER,
    Delivery,
    Extras,
    Innings,
    Team,
    Wicket,
    format_overs,
)
from app.modules.scoring.rules import score_delivery, start_chase, start_innings


@dataclass(frozen=True, slots=True)
class DeliveryRecord:
    innings: int
    over_number: int
    batting_team: str
    bowler_id: int
    bat_runs: int
    wides: int
    no_balls: int
    byes: int
    leg_byes: int
    wicket: str | None
    dismissed_id: int | None


@dataclass(frozen=True, slots=True)
class OverSummary:
    innings: int
    over: int
    bowler_id: int
    runs: int
    wickets: int
    legal_balls: int


@dataclass(frozen=True, slots=True)
class MatchSnapshot:
    cycle: int
    team_names: dict[str, str]
    player_names: dict[int, str]
    player_teams: dict[int, str]
    innings: tuple[Innings, ...]
    overs: tuple[OverSummary, ...]

    @property
    def has_balls(self) -> bool:
        return bool(self.overs)

    def team_name(self, code: str) -> str:
        return self.team_names.get(code, code)

    def player_name(self, player_id: int) -> str:
        return self.player_names.get(player_id, f"Player {player_id}")


def _to_delivery(record: DeliveryRecord) -> Delivery:
    wicket = Wicket(record.wicket) if record.wicket else None
    run_out_id = record.dismissed_id if wicket == Wicket.RUN_OUT else None
    return Delivery(
        bowler_id=record.bowler_id,
        bat_runs=record.bat_runs,
        extras=Extras(
            wides=record.wides,
            no_balls=record.no_balls,
            byes=record.byes,
            leg_byes=record.leg_byes,
        ),
        wicket=wicket,
        run_out_id=run_out_id,
    )


def build_snapshot(
    *,
    cycle: int,
    home: Team,
    away: Team,
    overs_limit: int,
    team_names: dict[str, str],
    player_names: dict[int, str],
    records: list[DeliveryRecord],
) -> MatchSnapshot:
    player_teams = {pid: home.code for pid in home.players}
    player_teams.update({pid: away.code for pid in away.players})
    if not records:
        return MatchSnapshot(
            cycle=cycle,
            team_names=team_names,
            player_names=player_names,
            player_teams=player_teams,
            innings=(),
            overs=(),
        )

    first_batting = home if records[0].batting_team == home.code else away
    first_bowling = away if first_batting is home else home

    first = start_innings(first_batting, first_bowling, overs_limit)
    second: Innings | None = None
    overs: list[OverSummary] = []

    def push_over(innings_no: int, state: Innings) -> None:
        last = state.last_over
        if last is None:
            return
        summary = OverSummary(
            innings=innings_no,
            over=last.number,
            bowler_id=last.bowler_id,
            runs=last.runs,
            wickets=last.wickets,
            legal_balls=last.legal_balls,
        )
        if overs and overs[-1].innings == innings_no and overs[-1].over == last.number:
            overs[-1] = summary
        else:
            overs.append(summary)

    for rec in records:
        if rec.innings == 1:
            first = score_delivery(first, _to_delivery(rec))
            push_over(1, first)
        else:
            if second is None:
                second = start_chase(first)
            second = score_delivery(second, _to_delivery(rec))
            push_over(2, second)

    innings_tuple = (first, second) if second is not None else (first,)
    return MatchSnapshot(
        cycle=cycle,
        team_names=team_names,
        player_names=player_names,
        player_teams=player_teams,
        innings=innings_tuple,
        overs=tuple(overs),
    )


def _select_innings(
    snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]
) -> list[tuple[int, Innings]]:
    if scope == "1":
        return [(1, snapshot.innings[0])] if snapshot.innings else []
    if scope == "2":
        return [(2, snapshot.innings[1])] if len(snapshot.innings) > 1 else []
    return list(enumerate(snapshot.innings, start=1))


def _format_score(snapshot: MatchSnapshot, innings_no: int, inn: Innings) -> str:
    team = snapshot.team_name(inn.batting_team.code)
    prefix = f"{team} {inn.runs}/{inn.wickets} ({inn.overs} ov)"
    if inn.target is not None:
        if inn.complete and inn.result is not None:
            if inn.result.winner is None:
                return f"{prefix}. Match tied."
            winner = snapshot.team_name(inn.result.winner)
            if inn.result.by_runs:
                unit = "run" if inn.result.by_runs == 1 else "runs"
                return f"{prefix}. {winner} won by {inn.result.by_runs} {unit}."
            if inn.result.by_wickets:
                unit = "wicket" if inn.result.by_wickets == 1 else "wickets"
                return f"{prefix}. {winner} won by {inn.result.by_wickets} {unit}."
            return f"{prefix}. {winner} won."
        needed = max(0, inn.target - inn.runs)
        balls_left = max(0, inn.overs_limit * BALLS_PER_OVER - inn.legal_balls)
        return f"{prefix}, chasing {inn.target} ({needed} needed from {balls_left} balls)."
    if inn.complete:
        return f"{prefix} (innings complete)."
    return f"{prefix} (innings {innings_no})."


def answer_score_summary(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    return " ".join(_format_score(snapshot, no, inn) for no, inn in selected)


def answer_top_scorer(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    totals: dict[int, tuple[int, int, int, int]] = {}
    for _, inn in selected:
        for b in inn.batting:
            runs, balls, fours, sixes = totals.get(b.player_id, (0, 0, 0, 0))
            totals[b.player_id] = (runs + b.runs, balls + b.balls, fours + b.fours, sixes + b.sixes)
    best_runs = max(v[0] for v in totals.values())
    if best_runs == 0:
        return "No batter has scored a run yet in the selected innings."
    leaders = [pid for pid, vals in totals.items() if vals[0] == best_runs]
    if len(leaders) == 1:
        pid = leaders[0]
        runs, balls, fours, sixes = totals[pid]
        f_unit = "four" if fours == 1 else "fours"
        s_unit = "six" if sixes == 1 else "sixes"
        return (
            f"{snapshot.player_name(pid)} is the top scorer with {runs} runs "
            f"off {balls} balls ({fours} {f_unit}, {sixes} {s_unit})."
        )
    names = ", ".join(snapshot.player_name(pid) for pid in leaders)
    return f"Top scorers are tied on {best_runs} runs: {names}."


def answer_wickets_fallen(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    if len(selected) == 1:
        no, inn = selected[0]
        unit = "wicket" if inn.wickets == 1 else "wickets"
        verb = "has" if inn.wickets == 1 else "have"
        return (
            f"{inn.wickets} {unit} {verb} fallen in innings {no} "
            f"({snapshot.team_name(inn.batting_team.code)} {inn.runs}/{inn.wickets})."
        )
    total = sum(inn.wickets for _, inn in selected)
    breakdown = ", ".join(
        f"{snapshot.team_name(inn.batting_team.code)}: {inn.wickets}" for _, inn in selected
    )
    unit = "wicket" if total == 1 else "wickets"
    verb = "has" if total == 1 else "have"
    return f"{total} {unit} {verb} fallen in total ({breakdown})."


def answer_run_rate(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    no, inn = selected[-1]
    team = snapshot.team_name(inn.batting_team.code)
    if inn.current_rate is None:
        return (
            f"No legal delivery has been bowled in innings {no} yet, "
            "so the run rate is unavailable."
        )
    text = (
        f"{team}'s current run rate is {inn.current_rate:.2f} "
        f"({inn.runs}/{inn.wickets} in {inn.overs} ov)."
    )
    if inn.target is not None and not inn.complete and inn.required_rate is not None:
        text += f" Required run rate is {inn.required_rate:.2f} to reach {inn.target}."
    return text


def answer_most_economical(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    spells: dict[int, tuple[int, int, int]] = {}
    for _, inn in selected:
        for bowl in inn.bowling:
            balls, runs, wickets = spells.get(bowl.player_id, (0, 0, 0))
            spells[bowl.player_id] = (
                balls + bowl.legal_balls,
                runs + bowl.runs,
                wickets + bowl.wickets,
            )
    qualified = [
        (round(runs * BALLS_PER_OVER / balls, 2), pid, balls, runs, wickets)
        for pid, (balls, runs, wickets) in spells.items()
        if balls >= BALLS_PER_OVER
    ]
    if not qualified:
        return "No bowler has completed a full over yet, so an economical spell cannot be compared."
    best_econ = min(item[0] for item in qualified)
    leaders = [item for item in qualified if item[0] == best_econ]
    if len(leaders) == 1:
        econ, pid, balls, runs, wickets = leaders[0]
        return (
            f"{snapshot.player_name(pid)} has the most economical spell with {econ:.2f} "
            f"({format_overs(balls)} ov, {runs} runs, {wickets} wickets)."
        )
    names = ", ".join(snapshot.player_name(item[1]) for item in leaders)
    return f"Most economical spell is tied at {best_econ:.2f}: {names}."


def answer_top_wicket_taker(snapshot: MatchSnapshot, scope: Literal["any", "1", "2"]) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    totals: dict[int, tuple[int, int, int]] = {}
    for _, inn in selected:
        for bowl in inn.bowling:
            wickets, runs, balls = totals.get(bowl.player_id, (0, 0, 0))
            totals[bowl.player_id] = (
                wickets + bowl.wickets,
                runs + bowl.runs,
                balls + bowl.legal_balls,
            )
    best_wkts = max(v[0] for v in totals.values())
    if best_wkts == 0:
        return "No bowler has taken a wicket yet in the selected innings."
    leaders = [pid for pid, vals in totals.items() if vals[0] == best_wkts]
    unit = "wicket" if best_wkts == 1 else "wickets"
    if len(leaders) == 1:
        pid = leaders[0]
        wickets, runs, balls = totals[pid]
        return (
            f"{snapshot.player_name(pid)} leads with {wickets} {unit} "
            f"for {runs} runs in {format_overs(balls)} overs."
        )
    names = ", ".join(snapshot.player_name(pid) for pid in leaders)
    return f"Top wicket-takers are tied on {best_wkts} {unit}: {names}."


def _resolve_player(snapshot: MatchSnapshot, query: str) -> int | str:
    cleaned = " ".join(query.split()).casefold()
    if not cleaned:
        return "Please name a player in this match."
    exact = [pid for pid, name in snapshot.player_names.items() if name.casefold() == cleaned]
    if len(exact) == 1:
        return exact[0]
    if len(cleaned) < 3:
        return f"No unique player matching '{query}' was found in this match."
    partial = [pid for pid, name in snapshot.player_names.items() if cleaned in name.casefold()]
    if len(partial) == 1:
        return partial[0]
    if len(partial) > 1:
        options = ", ".join(snapshot.player_name(pid) for pid in partial[:4])
        return f"Multiple players match '{query}': {options}. Please use the full name."
    return f"No player matching '{query}' is playing in this match."


def answer_player_boundaries(
    snapshot: MatchSnapshot, player_name: str, scope: Literal["any", "1", "2"]
) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    resolved = _resolve_player(snapshot, player_name)
    if isinstance(resolved, str):
        return resolved
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    fours = sixes = 0
    for _, inn in selected:
        for b in inn.batting:
            if b.player_id == resolved:
                fours += b.fours
                sixes += b.sixes
    total = fours + sixes
    f_unit = "four" if fours == 1 else "fours"
    s_unit = "six" if sixes == 1 else "sixes"
    b_unit = "boundary" if total == 1 else "boundaries"
    return (
        f"{snapshot.player_name(resolved)} has hit {total} {b_unit} "
        f"({fours} {f_unit} and {sixes} {s_unit})."
    )


def answer_player_stats(
    snapshot: MatchSnapshot, player_name: str, scope: Literal["any", "1", "2"]
) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    resolved = _resolve_player(snapshot, player_name)
    if isinstance(resolved, str):
        return resolved
    selected = _select_innings(snapshot, scope)
    if not selected:
        return "The 2nd innings has not started yet."
    name = snapshot.player_name(resolved)
    bat_runs = bat_balls = fours = sixes = 0
    bowl_balls = bowl_runs = wickets = 0
    for _, inn in selected:
        for b in inn.batting:
            if b.player_id == resolved:
                bat_runs += b.runs
                bat_balls += b.balls
                fours += b.fours
                sixes += b.sixes
        for bowl in inn.bowling:
            if bowl.player_id == resolved:
                bowl_balls += bowl.legal_balls
                bowl_runs += bowl.runs
                wickets += bowl.wickets
    parts: list[str] = []
    if bat_balls or bat_runs:
        sr = round(bat_runs * 100 / bat_balls, 2) if bat_balls else 0.0
        f_unit = "four" if fours == 1 else "fours"
        s_unit = "six" if sixes == 1 else "sixes"
        parts.append(
            f"Batting: {bat_runs} runs off {bat_balls} balls "
            f"({fours} {f_unit}, {sixes} {s_unit}, SR {sr:.2f})"
        )
    if bowl_balls or bowl_runs or wickets:
        econ = (
            f", econ {round(bowl_runs * BALLS_PER_OVER / bowl_balls, 2):.2f}" if bowl_balls else ""
        )
        w_unit = "wicket" if wickets == 1 else "wickets"
        parts.append(
            f"Bowling: {wickets} {w_unit} for {bowl_runs} runs "
            f"in {format_overs(bowl_balls)} ov{econ}"
        )
    if not parts:
        return f"{name} has not batted or bowled yet in the selected innings."
    return f"{name} — " + "; ".join(parts) + "."


def answer_runs_needed(snapshot: MatchSnapshot) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    if len(snapshot.innings) < 2:
        return "This match is still in the 1st innings, so there is no chase target yet."
    chase = snapshot.innings[1]
    if chase.complete:
        return _format_score(snapshot, 2, chase)
    assert chase.target is not None
    needed = max(0, chase.target - chase.runs)
    balls_left = max(0, chase.overs_limit * BALLS_PER_OVER - chase.legal_balls)
    team = snapshot.team_name(chase.batting_team.code)
    rate_text = (
        f" (required rate {chase.required_rate:.2f})" if chase.required_rate is not None else ""
    )
    return f"{team} need {needed} runs from {balls_left} balls to reach {chase.target}{rate_text}."


def answer_over_summary(
    snapshot: MatchSnapshot, scope: Literal["any", "1", "2"], over_number: int
) -> str:
    if not snapshot.has_balls:
        return "No deliveries have been bowled in this match yet."
    if over_number < 1:
        return "Please specify a valid over number."
    target_innings = len(snapshot.innings) if scope == "any" else int(scope)
    if target_innings > len(snapshot.innings):
        return f"Innings {target_innings} has not started yet."
    for summary in snapshot.overs:
        if summary.innings == target_innings and summary.over == over_number:
            unit = "run" if summary.runs == 1 else "runs"
            w_unit = "wicket" if summary.wickets == 1 else "wickets"
            status = "complete" if summary.legal_balls == BALLS_PER_OVER else "in progress"
            return (
                f"Innings {target_innings}, over {over_number} ({status}, bowled by "
                f"{snapshot.player_name(summary.bowler_id)}): {summary.runs} {unit}, "
                f"{summary.wickets} {w_unit}."
            )
    return f"Over {over_number} has not been bowled in innings {target_innings} yet."
