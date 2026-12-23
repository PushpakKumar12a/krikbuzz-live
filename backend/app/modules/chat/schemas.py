import unicodedata
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    text: str = Field(min_length=1, max_length=400, repr=False)

    @field_validator("text")
    @classmethod
    def clean_text(cls, value: str) -> str:
        # Keep normal multilingual text and emoji joiners, reject invisible controls.
        if any(
            (unicodedata.category(c)[0] == "C" and c not in "\u200c\u200d")
            or unicodedata.category(c) in {"Zl", "Zp"}
            for c in value
        ):
            raise ValueError("Unsupported characters")
        text = unicodedata.normalize("NFC", value.strip())
        if not text.strip("\u200c\u200d ") or len(text) > 400:
            raise ValueError("Invalid text")
        return text


class ChatEvent(BaseModel):
    type: Literal["chat"] = "chat"
    version: Literal[1] = 1
    match_id: str
    seq: int
    name: str
    text: str = Field(repr=False)
    sent_at: datetime


class ChatHistory(BaseModel):
    messages: list[ChatEvent]
    next_before: int | None
