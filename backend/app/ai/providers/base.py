from dataclasses import dataclass
from typing import Protocol

from app.ai.exceptions import Blocked, ProviderUnavailable

__all__ = ["Blocked", "Classifier", "GenerationConfig", "LLMProvider", "ProviderUnavailable"]


@dataclass(frozen=True, slots=True)
class GenerationConfig:
    """Per-call budget and retry policy shared across LLM providers."""

    timeout_seconds: float = 6.0
    max_completion_tokens: int = 512
    max_attempts: int = 2
    retry_delay_seconds: float = 0.15
    schema_name: str = "decision"

    def __post_init__(self) -> None:
        if self.timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be positive")
        if self.max_completion_tokens <= 0:
            raise ValueError("max_completion_tokens must be positive")
        if self.max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        if self.retry_delay_seconds < 0:
            raise ValueError("retry_delay_seconds cannot be negative")
        if not self.schema_name or not self.schema_name.replace("_", "").isalnum():
            raise ValueError("schema_name must be alphanumeric with optional underscores")


class LLMProvider(Protocol):
    """Provider-independent contract for structured JSON completions."""

    async def complete(
        self,
        policy: str,
        data: str,
        schema: dict,
        *,
        config: GenerationConfig | None = None,
    ) -> str: ...

    async def aclose(self) -> None: ...


Classifier = LLMProvider
