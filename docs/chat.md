# Fan chat

Each public match ID has a persistent room. The looping `demo` match keeps the
same room across innings and cycles. Chat and deliveries have independent
sequence numbers, subscriptions and queues.

## In the Match Centre

Anyone can read **Fan chat** below the live score. Sign in from the panel to
return to the same match and post. The panel starts with the newest 30 messages.
**Earlier messages** loads more while preserving your reading position. The
panel keeps up to 300 messages and offers **New messages** to jump back to live
chat when you scroll up.

The send button pauses during reconnects and while moderation runs. Only
confirmed posts appear. A rejected message stays in the input for editing.
Rate limits show a countdown. If delivery is uncertain, check the room before
retrying. The client never automatically resubmits a post.

## Setup

Apply Alembic revision `0005` before using chat. Add the Upstash TCP connection
as `REDIS_URL` and a server-only `GROQ_API_KEY` to `backend/.env` or the
Vercel backend environment. Restart the API after changing local settings.

[Create a Groq key](https://console.groq.com/keys) and check the
[free plan limits](https://console.groq.com/docs/rate-limits) before testing.
The default model is `openai/gpt-oss-20b`. Only change `GROQ_MODERATION_MODEL`
to a model that supports [strict structured output](https://console.groq.com/docs/structured-outputs)
and low reasoning effort. Review the provider's data
handling terms before public use. A submitted message goes to the moderation
provider even when ultimately blocked. The classifier receives only the policy
and the submitted text, without the fan's email, ID, token or chat history.

## Send a message

```http
POST /api/matches/demo/chat
Authorization: Bearer <access-token>
Content-Type: application/json

{"text":"What a catch!"}
```

Both fan and admin accounts can post. Send one line of plain text, up to 400
Unicode code points. The API trims outer whitespace, normalizes Unicode and
rejects blank messages, extra fields and control characters. Render names and
messages as text nodes, never HTML. The response is HTTP 200 with the committed
event. The same event can arrive over the socket first. Deduplicate by match
and chat sequence.

```json
{"type":"chat","version":1,"match_id":"demo","seq":42,"name":"Priya","text":"What a catch!","sent_at":"2026-12-23T10:00:00Z"}
```

| HTTP status | Meaning |
| --- | --- |
| 401 | Missing or invalid Bearer token |
| 404 | Unknown match |
| 422 | Invalid input or a blocked message |
| 429 | Fan exceeded the limit. Wait for the number of seconds in `Retry-After` |
| 503 | Database, rate limiter or moderation unavailable. Retry later |

Errors use the API's `detail` field. Every valid submission to a known room
uses a rate-limit slot before moderation, including blocked attempts. Redis
runs one atomic script per attempt. It uses server time, removes entries at
least ten seconds old, and records a unique member only if fewer than five
remain. Each account has one rolling window across matches and instances.

The model receives the untrusted text in a separate JSON user message. It has
no tools. Only an explicit, schema-valid approval can pass. A transport or
server failure can trigger one retry within the six-second moderation deadline.
An invalid response, exhausted provider quota or missing key prevents posting.
A provider quota failure returns 503 so it cannot be mistaken for the fan's
own rate limit.

## History and live updates

1. Fetch `GET /api/matches/demo/chat?limit=30`. The public result contains
   `messages` in ascending sequence order and `next_before`. An empty room
   returns `{"messages":[],"next_before":null}`. Use a limit of 1–100.
2. Connect to `/ws?matchId=demo&feed=chat&since=42` with the last received
   chat sequence or zero for an empty room. Socket.IO accepts
   `auth: {matchId: "demo", feed: "chat", since: 42}` on `/api/socket.io/`.
   Acknowledge each `chat` event. Use a separate connection for the score.
3. To load older messages, use the returned `next_before` as the exclusive
   `before` parameter. Stop when it is null. Resume a lost live connection
   from the newest consecutive chat sequence, independent of older pages.

No transaction remains open during external moderation. A PostgreSQL upsert
allocates a sequence in the same transaction that stores the approved message.
After commit, the local reader wakes and Redis channel `krikbuzz:chat:v1`
announces only the match ID and sequence. Each instance reads the ordered
messages from PostgreSQL. The shared reader checks after 600 ms of silence
to recover lost notifications. The [socket limits](websocket-protocol.md)
also apply to chat.

## Checks

Run from `backend/` with `TEST_DATABASE_URL` set to a migrated, seeded loopback
database named `krikbuzz_test`. Set `TEST_REDIS_URL` to enable the two-server
check. It uses a temporary account, random channel and expiring rate-limit key.

```powershell
uv run --locked pytest -q tests/unit/test_moderation.py tests/integration/test_realtime.py -k "chat or moderation"
```

The routine tests mock authentication and moderation. To test the configured
provider separately, run the following with a valid key. It sends three
synthetic messages and consumes free quota.

```powershell
$env:LIVE_GROQ_TEST = "1"
uv run --locked pytest -q tests/unit/test_moderation.py -k live_groq
Remove-Item Env:LIVE_GROQ_TEST
```

The live Groq check accepted a cricket comment and rejected a targeted insult
and an attempt to override the moderation instructions. A separate local API
check with Upstash, Groq, PostgreSQL and mocked Supabase authentication returned
422 for the insult and 200 for the cricket comment. Only the approved comment
appeared in history and on the native WebSocket. These examples verify the
integration. They do not measure accuracy across languages or types of abuse.

From `frontend/`, run `bun run test:e2e engagement` for desktop and mobile
checks with mocked HTTP and WebSocket responses. These cover pagination,
blocked drafts, expired sessions, retry countdowns and duplicate delivery
after reconnect. A separate local production build check used two isolated
Chrome sessions, FastAPI, local PostgreSQL, Upstash and Groq with mocked
Supabase sign-in. The sender and a mobile spectator each saw one copy of
the approved comment and the updated leaderboard without reloading.
