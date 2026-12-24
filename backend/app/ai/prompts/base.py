"""Prompt metadata and safe serialization for untrusted inputs."""

import json
from dataclasses import dataclass
from typing import Any

from app.ai.providers.base import GenerationConfig


@dataclass(frozen=True, slots=True)
class PromptSpec:
    name: str
    version: int
    system: str
    config: GenerationConfig


def encode_untrusted(payload: dict[str, Any]) -> str:
    """Encode untrusted user or match data as JSON so it never interpolates into system policy."""
    return json.dumps(payload, ensure_ascii=False)
