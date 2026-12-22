"""Pure transitions. The caller supplies the outcome, including the chosen bowler."""

from dataclasses import replace

from app.modules.scoring.domain import (
    BALLS_PER_OVER,
    PLAYERS_PER_SIDE,
    Batter,
    Bowler,
    Delivery,
    Extras,
    Innings,
    Over,
    Team,
    Wicket,
)


def start_innings(batting: Team, bowling: Team, overs_limit: int) -> Innings:
    if batting.code == bowling.code or set(batting.players).intersection(bowling.players):
        raise ValueError("Opposing teams must be distinct and cannot share players")
    if type(overs_limit) is not int or overs_limit < 1:
        raise ValueError("Overs limit must be a positive integer")
    return Innings(
        batting_team=batting,
        bowling_team=bowling,
        overs_limit=overs_limit,
        batting=tuple(Batter(player) for player in batting.players),
        bowling=tuple(Bowler(player) for player in bowling.players),
        striker_id=batting.players[0],
        non_striker_id=batting.players[1],
    )


def start_chase(first: Innings) -> Innings:
    if not first.complete or first.target is not None:
        raise ValueError("A chase requires a completed first innings")
    chase = start_innings(first.bowling_team, first.batting_team, first.overs_limit)
    return replace(chase, target=first.runs + 1)


def _validate(state: Innings, ball: Delivery) -> None:
    if state.complete:
        raise ValueError("The innings is complete")
    if type(ball.bowler_id) is not int or ball.bowler_id not in state.bowling_team.players:
        raise ValueError("Bowler must belong to the fielding team")
    over = state.last_over
    if over and over.complete and over.bowler_id == ball.bowler_id:
        raise ValueError("A bowler cannot bowl consecutive overs")
    if over and not over.complete and over.bowler_id != ball.bowler_id:
        raise ValueError("A bowler must finish the over")
    if state.overs_limit == 20:
        bowler = state.bowling[state.bowling_team.players.index(ball.bowler_id)]
        if bowler.legal_balls >= 4 * BALLS_PER_OVER:
            raise ValueError("A T20 bowler cannot start a fifth over")

    extra = ball.extras
    counts = (ball.bat_runs, extra.wides, extra.no_balls, extra.byes, extra.leg_byes)
    if any(type(value) is not int or value < 0 for value in counts):
        raise ValueError("Run counts must be nonnegative integers")
    if ball.bat_runs not in (0, 1, 2, 3, 4, 6) or extra.no_balls > 1:
        raise ValueError("Invalid bat runs or no-ball penalty")
    if extra.wides > 5 or extra.byes > 4 or extra.leg_byes > 4:
        raise ValueError("Unsupported extras total")
    if extra.wides and (extra.no_balls or ball.bat_runs or extra.byes or extra.leg_byes):
        raise ValueError("A wide cannot include other runs")
    if sum(bool(runs) for runs in (ball.bat_runs, extra.byes, extra.leg_byes)) > 1:
        raise ValueError("Bat runs, byes and leg-byes are mutually exclusive")

    if ball.wicket is not None and not isinstance(ball.wicket, Wicket):
        raise ValueError("Unknown dismissal")
    if ball.wicket == Wicket.RUN_OUT:
        if type(ball.run_out_id) is not int or ball.run_out_id not in (
            state.striker_id,
            state.non_striker_id,
        ):
            raise ValueError("A run-out must identify one of the active batters")
        if ball.running_runs >= 4:
            raise ValueError("A boundary cannot include a run-out")
    elif ball.run_out_id is not None:
        raise ValueError("Only a run-out can specify a dismissed player")
    if ball.bowler_wicket:
        if extra.no_balls or state.free_hit:
            raise ValueError("No bowler wicket on a no-ball or free hit")
        if ball.running_runs or (extra.wides and ball.wicket != Wicket.STUMPED):
            raise ValueError("Invalid runs or extras for this dismissal")


def _credit_until_win(state: Innings, ball: Delivery) -> Delivery:
    """Stop at the winning penalty or completed run. Credit a winning boundary in full."""
    if state.target is None:
        return ball
    needed = state.target - state.runs
    if ball.total < needed:
        return ball
    extra = ball.extras
    if needed == 1 and not ball.legal:
        penalty = Extras(wides=1) if extra.wides else Extras(no_balls=1)
        return Delivery(ball.bowler_id, extras=penalty)
    if ball.running_runs >= 4:
        return ball
    completed = needed - int(not ball.legal)
    return Delivery(
        ball.bowler_id,
        bat_runs=completed if ball.bat_runs else 0,
        extras=Extras(
            wides=needed if extra.wides else 0,
            no_balls=extra.no_balls,
            byes=completed if extra.byes else 0,
            leg_byes=completed if extra.leg_byes else 0,
        ),
    )


def _score_over(previous: Over | None, ball: Delivery) -> Over:
    over = previous
    if not over or over.complete:
        over = Over(over.number + 1 if over else 1, ball.bowler_id)
    return replace(
        over,
        legal_balls=over.legal_balls + int(ball.legal),
        runs=over.runs + ball.total,
        charged=over.charged + ball.charged_to_bowler,
        wickets=over.wickets + int(ball.wicket is not None),
    )


def _score_batting(state: Innings, ball: Delivery, dismissed: int | None) -> tuple[Batter, ...]:
    batters = list(state.batting)
    order = state.batting_team.players
    assert state.striker_id is not None
    index = order.index(state.striker_id)
    striker = batters[index]
    batters[index] = replace(
        striker,
        runs=striker.runs + ball.bat_runs,
        balls=striker.balls + int(not ball.extras.wides),
        fours=striker.fours + int(ball.bat_runs == 4),
        sixes=striker.sixes + int(ball.bat_runs == 6),
    )
    if dismissed is not None:
        index = order.index(dismissed)
        batters[index] = replace(
            batters[index],
            dismissal=ball.wicket,
            dismissed_by=ball.bowler_id if ball.bowler_wicket else None,
        )
    return tuple(batters)


def _score_bowling(state: Innings, ball: Delivery, over: Over) -> tuple[Bowler, ...]:
    bowlers = list(state.bowling)
    index = state.bowling_team.players.index(ball.bowler_id)
    bowler = bowlers[index]
    bowlers[index] = replace(
        bowler,
        legal_balls=bowler.legal_balls + int(ball.legal),
        runs=bowler.runs + ball.charged_to_bowler,
        wickets=bowler.wickets + int(ball.bowler_wicket),
        maidens=bowler.maidens + int(over.complete and over.charged == 0),
        wides=bowler.wides + ball.extras.wides,
        no_balls=bowler.no_balls + ball.extras.no_balls,
    )
    return tuple(bowlers)


def score_delivery(state: Innings, delivery: Delivery) -> Innings:
    """Return the next snapshot. Only the credited outcome belongs in a future ball event."""
    _validate(state, delivery)
    ball = _credit_until_win(state, delivery)
    over = _score_over(state.last_over, ball)
    striker, partner = state.striker_id, state.non_striker_id
    dismissed = striker if ball.bowler_wicket else ball.run_out_id
    if ball.running_runs % 2:
        striker, partner = partner, striker
    if dismissed is not None and state.wickets + 1 < PLAYERS_PER_SIDE - 1:
        incoming = state.batting_team.players[state.wickets + 2]
        if dismissed == striker:
            striker = incoming
        else:
            partner = incoming
    if over.complete:
        striker, partner = partner, striker

    updated = replace(
        state,
        striker_id=striker,
        non_striker_id=partner,
        batting=_score_batting(state, ball, dismissed),
        bowling=_score_bowling(state, ball, over),
        extras=state.extras + ball.extras,
        free_hit=bool(ball.extras.no_balls) or (state.free_hit and not ball.legal),
        last_over=over,
        last_delivery=ball,
    )
    if updated.complete:
        return replace(updated, striker_id=None, non_striker_id=None, free_hit=False)
    return updated
