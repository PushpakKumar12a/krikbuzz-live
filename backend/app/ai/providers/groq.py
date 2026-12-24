import asyncio
import random

import httpx

from app.ai.exceptions import (
    Blocked,
    InvalidStructuredOutput,
    ProviderRateLimited,
    ProviderUnavailable,
)
from app.ai.providers.base import GenerationConfig
from app.core.config import Settings

DEFAULT_CONFIG = GenerationConfig()


def _parse_retry_after(value: str | None) -> float | None:
    if not value:
        return None
    try:
        seconds = float(value.strip())
    except ValueError:
        return None
    return seconds if seconds > 0 else None


class Groq:
    """Groq OpenAI-compatible chat completions adapter with strict JSON schema output."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        model: str,
        *,
        default_config: GenerationConfig = DEFAULT_CONFIG,
        reasoning_effort: str | None = None,
    ):
        self.client = client
        self.model = model
        self.default_config = default_config
        self.reasoning_effort = (
            reasoning_effort
            if reasoning_effort is not None
            else ("low" if model.startswith("openai/gpt-oss-") else None)
        )

    async def complete(
        self,
        policy: str,
        data: str,
        schema: dict,
        *,
        config: GenerationConfig | None = None,
    ) -> str:
        cfg = config or self.default_config
        body: dict = {
            "model": self.model,
            "messages": [{"role": "system", "content": policy}, {"role": "user", "content": data}],
            "max_completion_tokens": cfg.max_completion_tokens,
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": cfg.schema_name, "strict": True, "schema": schema},
            },
        }
        if self.reasoning_effort is not None:
            body["reasoning_effort"] = self.reasoning_effort

        timeout = httpx.Timeout(cfg.timeout_seconds, connect=min(2.0, cfg.timeout_seconds))
        for attempt in range(cfg.max_attempts):
            try:
                response = await self.client.post("chat/completions", json=body, timeout=timeout)
            except (httpx.TransportError, TimeoutError):
                if attempt + 1 >= cfg.max_attempts:
                    raise ProviderUnavailable from None
            else:
                if response.status_code == 200:
                    return self._content(response)
                if response.status_code in {429, 498}:
                    raise ProviderRateLimited(
                        _parse_retry_after(response.headers.get("retry-after"))
                    )
                if response.status_code < 500 or attempt + 1 >= cfg.max_attempts:
                    raise ProviderUnavailable
            if cfg.retry_delay_seconds > 0:
                delay = cfg.retry_delay_seconds * (2**attempt)
                await asyncio.sleep(random.uniform(delay / 2, delay))
        raise ProviderUnavailable

    async def aclose(self) -> None:
        await self.client.aclose()

    @staticmethod
    def _content(response: httpx.Response) -> str:
        try:
            choice = response.json()["choices"][0]
            if choice["finish_reason"] == "content_filter":
                raise Blocked
            content = choice["message"]["content"]
            if choice["finish_reason"] == "stop" and isinstance(content, str):
                return content
        except Blocked:
            raise
        except (ValueError, KeyError, TypeError, IndexError):
            pass
        raise InvalidStructuredOutput


def create_groq(settings: Settings, *, model: str | None = None) -> Groq | None:
    if not settings.groq_api_key:
        return None
    selected_model = model or settings.ai_model or settings.groq_moderation_model
    config = GenerationConfig(
        timeout_seconds=settings.ai_timeout_seconds,
        max_attempts=1 + settings.ai_max_retries,
    )
    client = httpx.AsyncClient(
        base_url="https://api.groq.com/openai/v1/",
        headers={"Authorization": f"Bearer {settings.groq_api_key.get_secret_value()}"},
        timeout=httpx.Timeout(config.timeout_seconds, connect=min(2.0, config.timeout_seconds)),
    )
    return Groq(client, selected_model, default_config=config)
