import pytest

from app.modules.predictions.domain import Bucket, Window, bucket_for, next_window, points_for
from app.modules.predictions.router import PredictionRequest


@pytest.mark.parametrize(
    ("runs", "expected", "awards"),
    [
        (0, Bucket.LOW, [10, 3, 0]),
        (5, Bucket.LOW, [10, 3, 0]),
        (6, Bucket.MIDDLE, [3, 10, 3]),
        (10, Bucket.MIDDLE, [3, 10, 3]),
        (11, Bucket.HIGH, [0, 3, 10]),
        (36, Bucket.HIGH, [0, 3, 10]),
    ],
)
def test_bucket_boundaries_and_all_awards(runs, expected, awards):
    assert bucket_for(runs) == expected
    assert [points_for(bucket, runs) for bucket in Bucket] == awards


def test_negative_over_total_is_invalid():
    with pytest.raises(ValueError):
        bucket_for(-1)


@pytest.mark.parametrize(
    ("last", "complete", "expected"),
    [
        (None, False, Window(1, 1, 1)),
        (Window(1, 1, 1), False, Window(1, 1, 2)),
        (Window(1, 1, 19), False, Window(1, 1, 20)),
        (Window(1, 1, 20), False, Window(1, 2, 1)),
        (Window(1, 1, 12), True, Window(1, 2, 1)),
        (Window(4, 2, 5), False, Window(4, 2, 6)),
        (Window(4, 2, 5), True, Window(5, 1, 1)),
        (Window(4, 2, 20), False, Window(5, 1, 1)),
    ],
)
def test_next_unstarted_over(last, complete, expected):
    assert next_window(last, 20, complete) == expected


@pytest.mark.parametrize(
    "invalid",
    [
        {"innings": True},
        {"innings": "1"},
        {"innings": 3},
        {"over": 0},
        {"over": 1.0},
        {"bucket": "6-11"},
        {"bucket": 1},
        {"points": 10},
        {"user_id": "other"},
    ],
)
def test_prediction_body_is_strict(invalid):
    with pytest.raises(ValueError):
        PredictionRequest.model_validate({"innings": 1, "over": 1, "bucket": "0-5", **invalid})
