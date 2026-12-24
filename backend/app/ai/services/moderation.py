from pydantic import BaseModel, ConfigDict, StrictBool

from app.ai.exceptions import Blocked
from app.ai.prompts.base import encode_untrusted
from app.ai.prompts.moderation import MODERATION_PROMPT
from app.ai.providers.base import Classifier
from app.ai.schemas import generate_structured

__all__ = ["Blocked", "Verdict", "moderate"]


class Verdict(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    allow: StrictBool


async def moderate(provider: Classifier | None, text: str) -> None:
    verdict = await generate_structured(
        provider,
        policy=MODERATION_PROMPT.system,
        data=encode_untrusted({"text": text}),
        schema=Verdict,
        config=MODERATION_PROMPT.config,
    )
    if not verdict.allow:
        raise Blocked
