from dataclasses import FrozenInstanceError

import pytest

from app.modules.scoring.domain import Delivery, Extras, Innings, Result, Team, Wicket
from app.modules.scoring.rules import score_delivery, start_chase, start_innings

HOME = Team("MBR", tuple(range(1, 12)))
AWAY = Team("BLZ", tuple(range(12, 23)))
DOT = Delivery(12)
WIDE = Delivery(12, extras=Extras(wides=1))
NO_BALL = Delivery(12, extras=Extras(no_balls=1))
OUT = Delivery(12, wicket=Wicket.BOWLED)


def play(state: Innings, *balls: Delivery) -> Innings:
    for ball in balls:
        state = score_delivery(state, ball)
    return state


def chase(first_runs: int) -> Innings:
    first = play(start_innings(HOME, AWAY, 1), Delivery(12, first_runs), *[DOT] * 5)
    return start_chase(first)


def test_batting_order_boundaries_and_rates() -> None:
    start = start_innings(HOME, AWAY, 20)
    assert start.current_rate is start.required_rate is None
    assert start.batting[0].strike_rate is start.bowling[0].economy is None
    state = play(start, *(Delivery(12, runs) for runs in (0, 4, 6, 1, 2)))
    assert (state.striker_id, state.non_striker_id) == (2, 1)
    assert (state.runs, state.overs, state.balls_left) == (13, "0.5", 115)
    assert state.current_rate == state.bowling[0].economy == 15.6
    batter = state.batting[0]
    assert (batter.runs, batter.balls, batter.fours, batter.sixes) == (11, 4, 1, 1)
    assert batter.strike_rate == 275
    next_state = score_delivery(state, Delivery(12, 3))
    assert (next_state.striker_id, next_state.non_striker_id) == (2, 1)
    assert next_state.overs == next_state.bowling[0].overs == "1.0"
    assert next_state.current_rate == 16
    assert next_state.last_over.complete and next_state.last_over.runs == 16
    assert state.overs == "0.5" and start.runs == 0
    with pytest.raises(FrozenInstanceError):
        batter.runs = 4


def test_illegal_balls_change_score_but_do_not_end_over() -> None:
    state = play(start_innings(HOME, AWAY, 2), *[DOT] * 5, WIDE)
    assert (state.runs, state.overs, state.striker_id) == (1, "0.5", 1)
    assert state.batting[0].balls == 5
    state = score_delivery(state, Delivery(12, 6, Extras(no_balls=1)))
    assert (state.runs, state.overs, state.free_hit) == (8, "0.5", True)
    assert state.batting[0].balls == 6 and state.batting[0].sixes == 1
    state = score_delivery(state, Delivery(12, extras=Extras(wides=2)))
    assert state.free_hit and state.striker_id == 2
    with pytest.raises(ValueError, match="free hit"):
        score_delivery(state, OUT)
    state = score_delivery(state, Delivery(12, extras=Extras(leg_byes=1)))
    assert not state.free_hit and state.overs == "1.0"
    assert (state.striker_id, state.non_striker_id) == (2, 1)
    assert state.extras == Extras(wides=3, no_balls=1, leg_byes=1)
    bowler = state.bowling[0]
    assert (bowler.wides, bowler.no_balls, bowler.runs) == (3, 1, 10)
    assert state.last_over.runs == 11 and state.current_rate == 11
    state = score_delivery(state, Delivery(13, extras=Extras(wides=5)))
    assert state.last_over.number == 2 and state.last_over.legal_balls == 0
    assert state.overs == "1.0" and state.last_over.runs == 5
    assert state.bowling[1].economy is None


def test_maiden_with_byes_and_last_ball_wicket() -> None:
    state = play(
        start_innings(HOME, AWAY, 2),
        Delivery(12, extras=Extras(byes=4)),
        *[DOT] * 4,
        Delivery(12, wicket=Wicket.CAUGHT),
    )
    assert state.last_over.wickets == state.wickets == 1
    assert state.bowling[0].maidens == 1 and state.bowling[0].runs == 0
    assert state.bowling[0].wickets == 1
    assert state.batting[0].dismissal == Wicket.CAUGHT
    assert state.batting[0].dismissed_by == 12
    assert state.striker_id == 2 and state.non_striker_id == 3
    assert state.runs == 4 and state.batting[0].runs == 0


def test_stumping_on_wide_and_run_out_on_free_hit() -> None:
    state = play(
        start_innings(HOME, AWAY, 20),
        Delivery(12, extras=Extras(wides=1), wicket=Wicket.STUMPED),
        Delivery(12, extras=Extras(no_balls=1, byes=2)),
    )
    assert state.batting[0].balls == 0 and state.striker_id == 3
    assert state.runs == 4 and state.legal_balls == 0 and state.current_rate is None
    assert state.bowling[0].runs == 2 and state.free_hit
    state = score_delivery(state, Delivery(12, 1, wicket=Wicket.RUN_OUT, run_out_id=2))
    assert state.wickets == 2 and state.bowling[0].wickets == 1
    assert state.batting[1].dismissal == Wicket.RUN_OUT
    assert state.batting[1].dismissed_by is None
    assert state.batting[2].runs == 1
    assert (state.striker_id, state.non_striker_id) == (4, 3)


def test_all_out_and_fresh_chase() -> None:
    state = play(start_innings(HOME, AWAY, 20), *[OUT] * 6, *[Delivery(13, wicket=Wicket.LBW)] * 4)
    assert state.complete and state.wickets == 10 and state.overs == "1.4"
    assert state.striker_id is state.non_striker_id is state.result is None
    with pytest.raises(ValueError, match="complete"):
        score_delivery(state, Delivery(13))
    second = start_chase(state)
    assert second.batting_team == AWAY and second.bowling_team == HOME
    assert second.target == 1 and second.runs == second.wickets == 0
    assert second.striker_id == 12 and second.non_striker_id == 13
    assert second.balls_left == 120 and second.required_rate == 0.05
    with pytest.raises(ValueError, match="first innings"):
        start_chase(second)


@pytest.mark.parametrize(
    ("final_runs", "result"),
    [(0, Result("MBR", by_runs=2)), (2, Result(None)), (6, Result("BLZ", by_wickets=9))],
)
def test_chase_on_last_ball(final_runs: int, result: Result) -> None:
    state = play(chase(4), Delivery(1, 2), Delivery(1, wicket=Wicket.LBW), *[Delivery(1)] * 3)
    assert state.required_rate == 18 and state.current_rate == 2.4
    assert state.result is None
    state = score_delivery(state, Delivery(1, final_runs))
    assert state.runs == 2 + final_runs
    assert state.complete and state.result == result
    assert state.required_rate is None and state.balls_left == 0


@pytest.mark.parametrize(
    ("delivery", "credited"),
    [
        (Delivery(1, 6, Extras(no_balls=1)), Delivery(1, extras=Extras(no_balls=1))),
        (Delivery(1, extras=Extras(wides=5)), Delivery(1, extras=Extras(wides=1))),
        (Delivery(1, 2, wicket=Wicket.RUN_OUT, run_out_id=12), Delivery(1, 1)),
        (Delivery(1, 4), Delivery(1, 4)),
    ],
)
def test_chase_ends_as_soon_as_target_is_reached(delivery: Delivery, credited: Delivery) -> None:
    state = score_delivery(chase(0), delivery)
    assert state.last_delivery == credited
    assert state.batting[0].runs == credited.bat_runs
    assert state.runs == state.bowling[0].runs == credited.total
    assert state.result == Result("BLZ", by_wickets=10)
    assert state.legal_balls == int(credited.legal)
    assert not state.free_hit and state.required_rate is None
    with pytest.raises(ValueError):
        score_delivery(state, Delivery(1))


@pytest.mark.parametrize(
    "bad_ball",
    [
        Delivery(1),
        Delivery(12, -1),
        Delivery(12, 5),
        Delivery(12, True),
        Delivery(12, 1.5),
        Delivery(12, extras=Extras(wides=-1)),
        Delivery(12, extras=Extras(no_balls=2)),
        Delivery(12, 1, Extras(wides=1)),
        Delivery(12, 4, Extras(byes=4)),
        Delivery(12, extras=Extras(wides=1, no_balls=1)),
        Delivery(12, extras=Extras(byes=1, leg_byes=1)),
        Delivery(12, 1, wicket=Wicket.BOWLED),
        Delivery(12, wicket="other"),
        Delivery(12, extras=Extras(no_balls=1), wicket=Wicket.CAUGHT),
        Delivery(12, extras=Extras(wides=1), wicket=Wicket.LBW),
        Delivery(12, run_out_id=1),
        Delivery(12, wicket=Wicket.RUN_OUT, run_out_id=5),
        Delivery(12, 4, wicket=Wicket.RUN_OUT, run_out_id=1),
    ],
)
def test_rejects_invalid_deliveries(bad_ball: Delivery) -> None:
    with pytest.raises(ValueError):
        score_delivery(start_innings(HOME, AWAY, 20), bad_ball)


def test_run_out_on_a_no_ball_does_not_credit_the_bowler() -> None:
    ball = Delivery(12, 1, Extras(no_balls=1), wicket=Wicket.RUN_OUT, run_out_id=1)
    state = score_delivery(start_innings(HOME, AWAY, 20), ball)
    assert (state.runs, state.wickets, state.legal_balls) == (2, 1, 0)
    assert (state.striker_id, state.non_striker_id) == (2, 3)
    assert state.batting[0].runs == 1 and state.batting[0].dismissal == Wicket.RUN_OUT
    assert state.bowling[0].runs == 2 and state.bowling[0].wickets == 0
    assert state.free_hit


def test_tied_chase_all_out_on_a_wide() -> None:
    first = play(start_innings(HOME, AWAY, 2), Delivery(12, 1), *[DOT] * 5, *[Delivery(13)] * 6)
    state = play(
        start_chase(first),
        *[Delivery(1, wicket=Wicket.BOWLED)] * 6,
        *[Delivery(2, wicket=Wicket.LBW)] * 3,
        Delivery(2, extras=Extras(wides=1), wicket=Wicket.STUMPED),
    )
    assert state.result == Result(None)
    assert state.wickets == 10 and state.balls_left == 3
    assert not state.last_over.complete and state.required_rate is None


def test_required_rate_and_winning_byes_on_a_no_ball() -> None:
    state = play(chase(4), Delivery(1, 1), Delivery(1, extras=Extras(wides=2)))
    assert state.required_rate == 2.4 and state.balls_left == 5
    state = score_delivery(state, Delivery(1, extras=Extras(no_balls=1, byes=3)))
    assert state.result == Result("BLZ", by_wickets=10)
    assert state.runs == 5 and state.extras == Extras(wides=2, no_balls=1, byes=1)
    assert state.bowling[0].runs == 4
    assert state.last_delivery == Delivery(1, extras=Extras(no_balls=1, byes=1))


def test_t20_bowler_quota_applies_even_if_next_delivery_is_illegal() -> None:
    state = start_innings(HOME, AWAY, 20)
    for _ in range(4):
        state = play(state, *[DOT] * 6, *[Delivery(13)] * 6)
    assert state.bowling[0].overs == "4.0" and state.bowling[0].maidens == 4
    with pytest.raises(ValueError, match="fifth over"):
        score_delivery(state, WIDE)
    assert score_delivery(state, Delivery(14)).overs == "8.1"


def test_innings_and_bowler_constraints() -> None:
    with pytest.raises(ValueError):
        Team("bad", (1,) * 11)
    with pytest.raises(ValueError):
        start_innings(HOME, HOME, 20)
    with pytest.raises(ValueError):
        start_innings(HOME, AWAY, 0)
    state = play(start_innings(HOME, AWAY, 2), WIDE)
    with pytest.raises(ValueError, match="first innings"):
        start_chase(state)
    with pytest.raises(ValueError, match="finish the over"):
        score_delivery(state, Delivery(13))
    with pytest.raises(ValueError, match="consecutive"):
        play(state, *[DOT] * 7)


def test_full_t20_replay_and_scorecard_invariants() -> None:
    start = start_innings(HOME, AWAY, 20)
    state = start
    events = []
    for over in range(20):
        bowler = 12 + over % 5
        for ball in [
            Delivery(bowler, 1),
            Delivery(bowler, extras=Extras(wides=1)),
            Delivery(bowler, extras=Extras(leg_byes=2)),
            Delivery(bowler, 4),
            Delivery(bowler, 2, Extras(no_balls=1)),
            Delivery(bowler, 6),
            Delivery(bowler),
            Delivery(bowler, 2),
        ]:
            state = score_delivery(state, ball)
            events.append(state.last_delivery)
            assert state.runs == sum(b.runs for b in state.bowling) + state.extras.leg_byes
            assert state.legal_balls == sum(b.balls for b in state.batting) - state.extras.no_balls
        assert state.last_over.complete and state.last_over.runs == 19
    assert state.complete and state.overs == "20.0" and state.runs == 380
    assert state.legal_balls == 120 and len(events) == 160
    assert play(start, *events) == state
