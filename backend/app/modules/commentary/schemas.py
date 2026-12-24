from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class CommentaryEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["commentary"] = "commentary"
    version: Literal[1] = 1
    match_id: str
    seq: int
    text: str
    source: Literal["ai", "fallback"]
    status: Literal["pending", "complete", "fallback"]
    updated_at: datetime


class CommentaryList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    commentary: list[CommentaryEvent]


class InningsSummaryItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cycle: int
    innings: Literal[1, 2]
    completed_seq: int
    highlights: list[str]
    source: Literal["ai", "fallback"]
    status: Literal["pending", "complete", "fallback"]
    updated_at: datetime


class InningsSummaryList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    match_id: str
    cycle: int
    summaries: list[InningsSummaryItem]
