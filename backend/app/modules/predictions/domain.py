"""Prediction windows and scoring for one-based innings and overs."""

from dataclasses import dataclass
from enum import StrEnum


class Bucket(StrEnum):
    LOW = "0-5"
    MIDDLE = "6-10"
    HIGH = "11+"


def bucket_for(runs: int) -> Bucket:
    if runs < 0:
        raise ValueError("Runs cannot be negative")
    if runs <= 5:
        return Bucket.LOW
    if runs <= 10:
        return Bucket.MIDDLE
    return Bucket.HIGH


def points_for(predicted: Bucket, runs: int) -> int:
    actual = bucket_for(runs)
    if predicted == actual:
        return 10
    return 3 if Bucket.MIDDLE in (predicted, actual) else 0


@dataclass(frozen=True)
class Window:
    cycle: int
    innings: int
    over: int


def next_window(last: Window | None, overs_limit: int, innings_complete: bool) -> Window:
    if last is None:
        return Window(1, 1, 1)
    # A recorded wide or no-ball starts the over even at zero legal balls.
    if not innings_complete and last.over < overs_limit:
        return Window(last.cycle, last.innings, last.over + 1)
    if last.innings == 1:
        return Window(last.cycle, 2, 1)
    return Window(last.cycle + 1, 1, 1)
