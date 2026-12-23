import asyncio
import json

from pydantic import BaseModel, ConfigDict, StrictBool, ValidationError

from app.ai.prompts.moderation import CHAT_POLICY
from app.ai.providers.base import Blocked, Classifier, ProviderUnavailable


class Verdict(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    allow: StrictBool


async def moderate(provider: Classifier | None, text: str) -> None:
    if provider is None:
        raise ProviderUnavailable
    try:
        async with asyncio.timeout(6):
            output = await provider.complete(
                CHAT_POLICY,
                json.dumps({"text": text}, ensure_ascii=False),
                Verdict.model_json_schema(),
            )
        verdict = Verdict.model_validate_json(output)
    except (TimeoutError, ValidationError):
        raise ProviderUnavailable from None
    if not verdict.allow:
        raise Blocked
