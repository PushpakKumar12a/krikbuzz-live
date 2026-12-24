from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class TeamVote(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    cycle: int = Field(ge=1, le=2**31 - 1)
    choice: Literal["home", "away"]


class Reaction(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    cycle: int = Field(ge=1, le=2**31 - 1)
    innings: int = Field(ge=1, le=2)
    over: int = Field(ge=1, le=2**31 - 1)
    choice: Literal["fire", "clap", "wow", "heart"]


type Vote = TeamVote | Reaction
