# Evaluation Walkthrough

This guide addresses the three walkthrough questions from [problem_statement.md](../problem_statement.md) and provides a live demo checklist covering completed mandatory, good-to-have, and bonus features.

---

## 1. How a Reconnecting Fan Recovers Missed Balls in Order

Redis Pub/Sub is **not** durable replay storage; **PostgreSQL (`krikbuzz.balls`)** is the single source of truth with a unique, monotonically increasing per-match integer `seq`.

```mermaid
sequenceDiagram
    participant C as Client (lastAppliedSeq = 19)
    participant WS as FastAPI /ws
    participant R as Redis Pub/Sub
    participant PG as PostgreSQL

    C->>WS: Connect /ws?matchId=demo&since=19
    WS->>R: 1. Subscribe live channel & buffer frames
    WS->>PG: 2. SELECT balls WHERE seq > 19 ORDER BY seq ASC
    PG-->>WS: Persisted balls 20, 21, 22 (high-water mark = 22)
    WS-->>C: Send replayed balls 20, 21, 22 in order
    WS-->>C: 3. Flush buffered live frames where seq > 22 (dedup)
    WS-->>C: 4. Switch to live streaming (23, 24, ...)
    C->>C: Apply only seq > lastAppliedSeq; trigger catch-up on gaps
```

**Why this prevents both gaps and duplicates:**
1. **Subscribe before snapshot:** Subscribing to Redis *before* reading PostgreSQL eliminates the race where a ball commits between the history query and subscription setup.
2. **Transactional outbox:** Each delivery and its outbox row commit in one PostgreSQL transaction (`0003_ball_outbox.py`). Failed Redis publishes remain pending and are retried idempotently.
3. **Client sequence guard:** The client tracks `lastAppliedSeq`, drops duplicates (`seq <= lastAppliedSeq`), and triggers replay recovery on sequence gaps or WebSocket reconnects (using exponential backoff with jitter).
4. **Slow-client isolation:** Each socket uses bounded queues and cleanup so a stalled browser cannot block live delivery to other fans.
5. **Verified locally & live:** Local 2-instance + Upstash test dropped 15 of 50 clients after `seq=3` and reconnected them to the opposite server (`270 live + 30 replayed = 300/300`, 0 gaps/duplicates, `p50=63.7 ms`, `max=173.2 ms`). Live Vercel WSS test (`wss://krikbuzz-live-black.vercel.app/ws`) delivered **250/250** steady-state balls within 1 s (`p50=229 ms`, `p95=511 ms`, `max=639 ms`) and caught up **15/15** dropped clients with 0 gaps/duplicates ([load-testing.md](load-testing.md)).

---

## 2. How We Prevent the AI from Inventing Statistics

No LLM ever executes SQL, computes cricket totals, or writes unverified numerical claims directly to users.

| Surface | Safeguard |
| --- | --- |
| **Ask the Match** (`POST /api/matches/:id/ask`) | Closed allowlist of 11 intents (`score_summary`, `top_scorer`, `wickets_fallen`, `run_rate`, `most_economical`, `top_wicket_taker`, `player_boundaries`, `player_stats`, `runs_needed`, `over_summary`, `unsupported`). The LLM only classifies intent from JSON-encoded untrusted text (`encode_untrusted`) using strict JSON Schema. Pure Python (`app.ai.tools.match_stats`) replays PostgreSQL deliveries through `app.modules.scoring.rules` and deterministically renders the answer. |
| **Unsupported & Prompt Injection** | Weather, future predictions, off-topic requests, unknown players, and instruction-override prompts map to `unsupported` or explicit grounded refusals. No system prompt or secret can leak. |
| **AI Commentary** | Generated strictly off the live scoring path by `commentary_worker` from verified delivery facts. Checks numeric grounding against ball state; provider errors/timeouts store clearly labeled deterministic fallback text and retry incomplete jobs. |
| **Innings Summaries** | Exactly 3 highlights per `(match_id, cycle, innings)` enforced by PostgreSQL `CHECK (jsonb_array_length(highlights) = 3)` (`0008_innings_summaries.py`). Numeric claims are validated; failures emit 3 deterministic fallback highlights marked `source: "fallback"`. |
| **Chat Moderation** | Strict JSON structured classification on JSON-encoded message text before DB insert. Returns HTTP `422` for abusive text and **fails closed** with HTTP `503` if the provider is unavailable (never bypasses moderation). |
| **Analytics & What-If** | Win probability and what-if projections are deterministic heuristics explicitly labeled **`Estimate only`**, never marketed as AI certainty. |

Full details: [ai-guardrails.md](ai-guardrails.md), [commentary.md](commentary.md), [chat.md](chat.md).

---

## 3. What Breaks First at 100,000 Concurrent Fans

**Distinguish measured vs projected capacity:**
- **Measured:** 50 simultaneous native WebSocket clients delivered 100% of events within 1s both locally across 2 Uvicorn instances + hosted Upstash Redis (`p50=63.7–182.8 ms`, `max=173.2–808.5 ms`) and live against `wss://krikbuzz-live-black.vercel.app/ws` (`250/250`, `p50=229 ms`, `p95=511 ms`, `max=639 ms`).
- **Projected bottlenecks at 100,000 concurrent fans (in order of failure):**

1. **Serverless WebSocket duration & reconnect storms (Vercel 120s limit):** Every 120s, connections drop and trigger synchronized `since=<seq>` replay bursts against PostgreSQL.
   - *Fix:* Move long-lived WS gateways to containers/VMs (Fly/ECS/Kubernetes) with connection draining and jittered client reconnect delays.
2. **PostgreSQL connection exhaustion & replay query load:** 100,000 reconnects or `/scorecard` refreshes saturate DB poolers immediately (we already observed Supabase session-pooler `EMAXCONNSESSION` on port `5432` and switched Vercel to transaction pooler port `6543` with `NullPool`).
   - *Fix:* Cache hot immutable ball history slices and latest scorecard snapshots in Redis/CDN (versioned by `seq`), add read replicas, and serve reconnect catch-up from a Redis Stream / ring buffer with PostgreSQL as fallback.
3. **Single-process WS fan-out & memory/FD limits:** 100,000 sockets cannot run in one Python process (RAM buffers, `asyncio` event loop JSON serialization overhead, file descriptors).
   - *Fix:* Horizontally scale stateless WS edge gateways behind a load balancer, serialize each ball payload **once** per gateway (or pre-encode in the publisher), and fan out via regional nodes.
4. **Redis Pub/Sub & rate-limit RTT:** One single-region Redis instance handling 100,000 fan-out channels or per-message chat checks adds tail latency and bandwidth cost.
   - *Fix:* Shard match rooms by `match_id`, use dedicated regional Redis clusters for Pub/Sub vs rate limiting, and push static/read-heavy endpoints to edge caching.
5. **LLM provider rate limits & cost:** Per-fan Q&A (`Ask the Match`) or uncached commentary bursts quickly hit Groq RPM/TPM quotas.
   - *Fix:* Generate ball commentary and innings summaries **once per match event** (not per fan), cache identical Q&A intents per `(match_id, seq, intent)`, and enforce per-user quotas.

---

## Live Bonus Feature Demo Checklist

1. **Always-live scoreboard & replay:** Open `https://krikbuzz-live-black.vercel.app/matches/demo`; verify incrementing balls, toggle offline in DevTools and reconnect to watch seamless catch-up.
2. **Installable PWA & Offline Scorecard:** Install from browser prompt; reload offline and confirm cached scorecard shows a **stale offline notice** with last-updated time (never disguised as live).
3. **Wicket Push Notifications:** Log in → `/settings` → **Wicket alerts** → **Enable wicket alerts** → allow permission; verify delivery when a wicket falls (live VAPID push drained from the scheduled simulator window).
4. **Voice Ask the Match:** On `/matches/demo` → Ask panel → click mic, edit transcript, send to `POST /api/matches/demo/ask`, test `Listen` read-aloud and unsupported-browser text fallback.
5. **Analytics & Commentary:** Open **Analytics** (Manhattan / Worm charts with mobile horizontal scroll, `Estimate only` win probability, interactive Timeline, **Rewind** at 2.2s/ball, **Compare**, **What-if**), and **Commentary** (per-over banners + recaps, EN/HI toggle, audio playback).
6. **Fan Engagement:** Submit a prediction (`0-5`, `6-10`, `11+`), watch lock & live leaderboard update, post moderated fan chat (verify `422` on abuse), trigger floating emoji reactions, and vote in the team poll.
7. **Auth & Account Flows:** Signup confirmation message & email redirect auto-login, `HttpOnly` cookie session persistence across page reloads, `/settings` profile/email/password/logout, and custom `404`/`500` error pages.
