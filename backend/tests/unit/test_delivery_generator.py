from app.modules.scoring.domain import Team
from app.simulator.coordinator import checkpoint_adapter
from app.simulator.engine import advance, initial_state

HOME = Team("MBR", tuple(range(1, 12)))
AWAY = Team("BLZ", tuple(range(12, 23)))


def test_seeded_t20_recovery_uses_the_same_outcomes_across_cycles():
    state = initial_state(HOME, AWAY, 20)
    restored = state
    finished = []
    seen = set()
    for seq in range(1, 601):
        before = state
        state, event = advance(state, match_id="demo")
        restored, replay = advance(restored, match_id="demo")
        assert (restored, replay) == (state, event)
        assert state.seq == seq
        assert state.score.last_over.runs == event["over_runs"]
        assert state.score.runs == event["score"]["runs"]
        if not before.score.complete:
            assert state.score.legal_balls == before.score.legal_balls + int(event["legal"])
            assert state.score.runs == before.score.runs + event["runs"]
        elif before.innings == 1:
            assert state.innings == 2 and state.cycle == before.cycle
            assert state.score.target == before.score.runs + 1
        else:
            assert state.innings == 1 and state.cycle == before.cycle + 1
            assert state.score.target is None
            assert state.score.batting_team == before.score.batting_team
        if event["innings_complete"]:
            finished.append((state.cycle, state.innings))
            assert (event["result"] is not None) == (state.innings == 2)
        if event["wicket"]:
            seen.add("wicket")
        if event["bat_runs"] in (4, 6):
            seen.add("boundary")
        seen.update(key for key, value in event["extras"].items() if value)
        # Simulate process restarts, including directly after the last ball of an innings.
        restored = checkpoint_adapter.validate_json(checkpoint_adapter.dump_json(restored))
    assert finished[:4] == [(1, 1), (1, 2), (2, 1), (2, 2)]
    assert {"wides", "no_balls", "wicket", "boundary", "byes", "leg_byes"} <= seen


def test_different_match_ids_produce_independent_outcomes():
    def first_over(match_id):
        state = initial_state(HOME, AWAY, 20)
        outcomes = []
        while state.score.legal_balls < 6:
            state, ball = advance(state, match_id=match_id)
            outcomes.append(ball)
        return outcomes

    assert first_over("demo") != first_over("other")
