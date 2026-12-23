import asyncio

import httpx

from app.ai.providers.base import Blocked, ProviderUnavailable
from app.core.config import Settings


class Groq:
    def __init__(self, client: httpx.AsyncClient, model: str):
        self.client = client
        self.model = model

    async def complete(self, policy: str, data: str, schema: dict) -> str:
        body = {
            "model": self.model,
            "messages": [{"role": "system", "content": policy}, {"role": "user", "content": data}],
            "reasoning_effort": "low",
            "max_completion_tokens": 512,
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "decision", "strict": True, "schema": schema},
            },
        }
        for attempt in range(2):
            try:
                response = await self.client.post("chat/completions", json=body)
            except httpx.TransportError:
                if attempt:
                    raise ProviderUnavailable from None
            else:
                if response.status_code == 200:
                    return self._content(response)
                if response.status_code < 500 or attempt:
                    raise ProviderUnavailable
            await asyncio.sleep(0.15)
        raise ProviderUnavailable

    @staticmethod
    def _content(response: httpx.Response) -> str:
        try:
            choice = response.json()["choices"][0]
            if choice["finish_reason"] == "content_filter":
                raise Blocked
            content = choice["message"]["content"]
            if choice["finish_reason"] == "stop" and isinstance(content, str):
                return content
        except (ValueError, KeyError, TypeError, IndexError):
            pass
        raise ProviderUnavailable


def create_groq(settings: Settings) -> Groq | None:
    if not settings.groq_api_key:
        return None
    client = httpx.AsyncClient(
        base_url="https://api.groq.com/openai/v1/",
        headers={"Authorization": f"Bearer {settings.groq_api_key.get_secret_value()}"},
        timeout=httpx.Timeout(4, connect=2),
    )
    return Groq(client, settings.groq_moderation_model)
