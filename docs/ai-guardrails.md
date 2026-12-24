# AI Architecture and Guardrails

Phase 4.1 establishes the provider-independent AI layer shared by chat
moderation and upcoming AI features (commentary, Ask the Match and innings
summaries).

## Provider interface

- `app.ai.providers.base.LLMProvider` defines the minimal async contract:
  `complete(policy, data, schema, *, config=None) -> str` and `aclose()`.
- `GenerationConfig` carries per-call `timeout_seconds`,
  `max_completion_tokens`, `max_attempts`, `retry_delay_seconds` and
  `schema_name`.
- `app.ai.factory.create_provider` selects the configured provider
  (`AI_PROVIDER`, currently `"groq"`). No unused provider stubs are registered.
- API keys remain server-only `SecretStr` settings and are excluded from
  `repr(settings)`.

## Groq adapter

- Uses Groq's OpenAI-compatible `POST /chat/completions` endpoint over `httpx`
  with `response_format.type = "json_schema"` and `strict: True`.
- Sends `reasoning_effort = "low"` only for `openai/gpt-oss-*` models unless
  overridden explicitly.
- Error classification via `app.ai.exceptions`:
  - `content_filter` finish reason → `Blocked`.
  - `429` / `498` → `ProviderRateLimited` (parses `Retry-After` seconds; fails
    fast instead of sleeping on interactive paths).
  - Non-`stop` finish reason, invalid JSON, or Pydantic `ValidationError` →
    `InvalidStructuredOutput` (subclass of `ProviderUnavailable`).
  - `5xx`, transport errors and timeouts → bounded retry with exponential
    backoff and jitter up to `max_attempts`, then `ProviderUnavailable`.
  - Other `4xx` responses fail fast with `ProviderUnavailable`.

## Prompts and structured validation

- `PromptSpec` versions system instructions alongside their `GenerationConfig`.
- `encode_untrusted` serializes user or match data as JSON before passing it in
  the `user` message role, preventing interpolation into the `system` policy.
- `strict_json_schema` verifies recursively (including `$defs`, arrays and union
  branches) that every object sets `additionalProperties: false` and marks every
  property `required`.
- `generate_structured` enforces the `asyncio.timeout` budget, requests strict
  JSON schema output and validates the raw response with
  `model_validate_json`.

## Pending phases

Asynchronous ball commentary (Phase 4.2), tool-grounded Ask the Match Q&A
(Phase 4.3) and three-highlight innings summaries (Phase 4.4) will build on this
layer next.
