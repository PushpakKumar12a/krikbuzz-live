"""Configuration-driven AI provider selection."""

from app.ai.providers.base import LLMProvider
from app.ai.providers.groq import create_groq
from app.core.config import Settings


def create_provider(settings: Settings, *, model: str | None = None) -> LLMProvider | None:
    if settings.ai_provider == "groq":
        return create_groq(settings, model=model)
    raise ValueError(f"Unsupported AI provider: {settings.ai_provider}")
