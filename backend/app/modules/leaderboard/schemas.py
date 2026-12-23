from typing import Literal

from pydantic import BaseModel

from app.modules.predictions.domain import Bucket


class Standing(BaseModel):
    rank: int
    name: str
    points: int
    correct: int
    scored: int
    accuracy: float


class Leaderboard(BaseModel):
    match_id: str
    cycle: int
    through_seq: int
    entries: list[Standing]


class Pick(BaseModel):
    innings: int
    over: int
    bucket: Bucket
    status: Literal["pending", "void", "scored"]
    actual_runs: int | None
    points: int | None


class History(BaseModel):
    cycle: int
    points: int
    scored: int
    correct: int
    accuracy: float | None
    predictions: list[Pick]
