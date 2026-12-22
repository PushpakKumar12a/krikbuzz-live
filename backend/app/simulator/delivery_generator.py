"""Seeded fictional outcomes. The scoring engine decides what gets credited."""

from random import Random

from app.modules.scoring.domain import BALLS_PER_OVER, Delivery, Extras, Innings, Wicket


def generate_delivery(state: Innings, *, seed: str) -> Delivery:
    if state.complete:
        raise ValueError("Cannot generate a ball for a finished innings")
    rng = Random(seed)
    over = state.legal_balls // BALLS_PER_OVER
    # Rotate the last five players. An illegal ball never advances this rotation.
    bowler = state.bowling_team.players[-1 - over % 5]
    chance = rng.random()
    if chance < 0.035:
        return Delivery(bowler, extras=Extras(wides=rng.choices([1, 2, 5], [94, 5, 1])[0]))
    if chance < 0.05:
        return Delivery(bowler, rng.choice([0, 0, 1, 2, 4, 6]), Extras(no_balls=1))
    if chance < 0.07:
        runs = rng.choice([1, 1, 1, 2, 4])
        return Delivery(bowler, extras=rng.choice([Extras(byes=runs), Extras(leg_byes=runs)]))

    # Relative weights for dots, singles, twos, threes, fours, sixes and wickets.
    if state.balls_left <= 24 or (state.required_rate or 0) > 10:
        weights = (22, 33, 12, 1, 16, 9, 7)
    elif over < 6:
        weights = (36, 32, 7, 1, 14, 5, 5)
    else:
        weights = (34, 39, 9, 1, 10, 3, 4)
    outcome = rng.choices([0, 1, 2, 3, 4, 6, None], weights)[0]
    if outcome is not None:
        return Delivery(bowler, outcome)
    wicket = rng.choices(
        [Wicket.CAUGHT, Wicket.BOWLED, Wicket.LBW, Wicket.STUMPED, Wicket.RUN_OUT],
        [55, 22, 9, 4, 10],
    )[0]
    if wicket == Wicket.RUN_OUT:
        dismissed = rng.choice([state.striker_id, state.non_striker_id])
        return Delivery(bowler, rng.choice([0, 0, 1]), wicket=wicket, run_out_id=dismissed)
    if state.free_hit:
        return Delivery(bowler)
    return Delivery(bowler, wicket=wicket)
