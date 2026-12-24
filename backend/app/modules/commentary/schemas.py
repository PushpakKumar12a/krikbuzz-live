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
