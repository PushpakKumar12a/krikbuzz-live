"""Structured schema validation and bounded generation helpers."""

import asyncio

from pydantic import BaseModel, ValidationError

from app.ai.exceptions import InvalidStructuredOutput, ProviderUnavailable
from app.ai.providers.base import GenerationConfig, LLMProvider


def _check_strict_object(node: dict, root: dict, path: str) -> None:
    if "$ref" in node:
        ref = node["$ref"]
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            target = root.get("$defs", {}).get(ref.removeprefix("#/$defs/"))
            if isinstance(target, dict):
                _check_strict_object(target, root, ref)
        return
    if node.get("type") == "object":
        if node.get("additionalProperties") is not False:
            raise ValueError(f"{path} must set additionalProperties=False (extra='forbid')")
        props = node.get("properties", {})
        required = set(node.get("required", ()))
        missing = sorted(set(props) - required)

        if missing:
            raise ValueError(f"{path} has non-required fields under strict mode: {missing}")
        for name, child in props.items():
            if isinstance(child, dict):
                _check_strict_object(child, root, f"{path}.{name}")

    if node.get("type") == "array" and isinstance(node.get("items"), dict):
        _check_strict_object(node["items"], root, f"{path}[]")

    for branch in ("anyOf", "oneOf", "allOf"):
        for idx, sub in enumerate(node.get(branch, ())):
            if isinstance(sub, dict):
                _check_strict_object(sub, root, f"{path}.{branch}[{idx}]")


def strict_json_schema(model: type[BaseModel]) -> dict:
    """Return a Pydantic JSON schema verified for provider strict-mode compliance."""
    schema = model.model_json_schema()
    _check_strict_object(schema, schema, model.__name__)
    return schema


async def generate_structured[T: BaseModel](
    provider: LLMProvider | None,
    *,
    policy: str,
    data: str,
    schema: type[T],
    config: GenerationConfig | None = None,
) -> T:
    """Invoke an LLM provider with strict schema validation and a bounded deadline."""
    if provider is None:
        raise ProviderUnavailable
    cfg = config or GenerationConfig()
    json_schema = strict_json_schema(schema)
    try:
        async with asyncio.timeout(cfg.timeout_seconds):
            output = await provider.complete(policy, data, json_schema, config=cfg)
        return schema.model_validate_json(output)
    except TimeoutError:
        raise ProviderUnavailable from None
    except ValidationError:
        raise InvalidStructuredOutput from None
