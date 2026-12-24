"""Shared exceptions for the AI subsystem."""


class AIError(Exception):
    """Base exception for AI provider, prompt, or validation failures."""


class Blocked(AIError):
    """Raised when content is rejected by moderation or a provider safety filter."""


class ProviderUnavailable(AIError):
    """Raised when an AI provider cannot produce a valid response within policy."""


class ProviderRateLimited(ProviderUnavailable):
    """Raised on provider throttling (HTTP 429 or 498)."""

    def __init__(self, retry_after: float | None = None):
        super().__init__("AI provider rate limited")
        self.retry_after = retry_after


class InvalidStructuredOutput(ProviderUnavailable):
    """Raised when provider output fails JSON, completion, or schema validation."""
