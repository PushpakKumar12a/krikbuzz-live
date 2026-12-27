# Architecture — Krikbuzz Live

Krikbuzz Live is a feature-first modular monolith serving a mobile-first Next.js web/PWA client and a FastAPI API + WebSocket backend backed by Supabase PostgreSQL, Supabase Auth, Upstash Redis, and Groq.

## 1. System Diagram

```mermaid
flowchart TD
    Cron["Supabase Cron (pg_cron + pg_net)"] -->|POST /api/internal/simulator| Sim["Simulator Window (75s)\n2.0s cadence"]
    Sim --> Rules["Pure Scoring Engine\n(app/modules/scoring)"]
    Rules --> PG[("Supabase PostgreSQL\nschema: krikbuzz")]
    PG -->|pending_publish partial index| Pub["Outbox Publisher"]
    Pub --> Redis[("Upstash Redis\nPub/Sub + Rate Limits")]
    Redis --> WS1["FastAPI Instance 1\n(/ws & /api/socket.io/)"]
    Redis --> WS2["FastAPI Instance 2\n(/ws & /api/socket.io/)"]
    WS1 --> Client["Next.js Web / PWA\n(TanStack Query + Redux + IndexedDB)"]
    WS2 --> Client
    Client -->|REST + Bearer / HttpOnly Cookie| WS1
    WS1 --> Auth["Supabase Auth\n(JWT + Email Templates)"]
    WS1 --> AI["Groq LLM Adapter\n(Moderation & Intent Only)"]
    PG --> Workers["Workers\n(commentary, summary, push)"]
    Sim -->|non-blocking drain <= 5 jobs| Push["Wicket Push Sender\n(VAPID / Web Push)"]
    Workers --> AI
    Workers --> Redis
```

## 2. Module Boundaries

- **`frontend/`:** Next.js App Router (`src/app/`), feature modules (`src/features/`: `auth`, `matches`, `scorecard`, `commentary`, `predictions`, `chat`, `fan-votes`, `ask-match`, `analytics`, `notifications`, `settings`, `dashboard`), `src/lib/offline/` (IndexedDB cache), `src/components/`, and `src/stores/` (minimal Redux Toolkit theme state).
- **`backend/app/`:**
  - `modules/`: `auth`, `users`, `teams`, `players`, `matches`, `scoring` (pure deterministic domain rules with zero framework imports), `predictions`, `leaderboard`, `chat`, `fan_votes`, `commentary`, `notifications`, `admin`.
  - `ai/`: provider-independent `LLMProvider` interface, Groq adapter (`providers/`), versioned prompts (`prompts/`), strict JSON schema helper, and allowlisted pure-Python stat tools (`tools/match_stats.py`).
  - `realtime/`: shared `MatchHub` fan-out powering both native `/ws` and Socket.IO `/api/socket.io/`.
  - `simulator/`: single-writer leased `demo` match generator (auto-cycling, monotonic `seq`).
  - `workers/`: standalone `commentary_worker`, `summary_worker`, and `push_worker` processes.
- **`infrastructure/deployment/`:** Supabase Cron SQL (`supabase-simulator.sql`) and custom Auth HTML email templates (`supabase-confirm-signup.html`, `supabase-reset-password.html`, `supabase-change-email.html`).

## 3. Data Model (`krikbuzz` schema, Alembic `0001`–`0009`)

PostgreSQL is the single source of truth; the Supabase Data API roles (`anon`, `authenticated`) have no grants on `krikbuzz`.

```mermaid
erDiagram
    users ||--o{ predictions : submits
    users ||--o{ chat_messages : posts
    users ||--o{ fan_votes : casts
    users ||--o{ push_subscriptions : owns
    users ||--o{ push_preferences : sets
    teams ||--o{ players : fields
    teams ||--o{ matches : home_or_away
    matches ||--o{ balls : sequences
    matches ||--o{ predictions : scores
    matches ||--o{ chat_rooms : has
    chat_rooms ||--o{ chat_messages : contains
    matches ||--o{ fan_votes : aggregates
    matches ||--o{ ball_commentary : narrates
    matches ||--o{ innings_summaries : summarizes
    matches ||--o{ push_preferences : configures
    push_subscriptions ||--o{ push_deliveries : receives

    matches {
        string id PK
        string status
        string home_team
        string away_team
        int overs_limit
        int last_seq
        int cycle
    }
    balls {
        string match_id PK
        int seq PK
        int cycle
        int innings
        int over_number
        boolean legal
        boolean pending_publish
        jsonb payload
    }
    predictions {
        uuid id PK
        uuid user_id FK
        string match_id FK
        int cycle
        int innings
        int over_number
        string bucket
        int points
    }
    innings_summaries {
        uuid id PK
        string match_id FK
        int cycle
        int innings
        jsonb highlights "CHECK len = 3"
        string source "llm | fallback"
    }
```

**All 14 tables:**
1. `users` (`0001`) — app user profile & server-enforced role (`fan` | `admin`).
2. `teams` (`0001`), `players` (`0001`) — seeded squads (`Mumbai Breakers`, `Bengaluru Blaze`, 11 players each).
3. `matches` (`0001`, extended `0002`) — match metadata, `cycle`, `last_seq`, and simulator coordination lease columns.
4. `balls` (`0001`, extended `0003`) — immutable sequenced deliveries; `pending_publish` + partial index `ix_pending_balls (match_id, seq) WHERE pending_publish` turns each ball row into its own transactional outbox entry.
5. `predictions` (`0004`) — unique per `(user_id, match_id, cycle, innings, over_number)`, buckets `0-5`, `6-10`, `11+`, atomic 10/3/0 settlement.
6. `chat_rooms` & `chat_messages` (`0005`) — approved moderated messages only (post-commit broadcast).
7. `fan_votes` (`0006`) — team backing polls & emoji reactions.
8. `ball_commentary` (`0007`) — async commentary job state & verified text (with fallback marker).
9. `innings_summaries` (`0008`) — unique per `(match_id, cycle, innings)` with `CHECK (jsonb_array_length(highlights) = 3)`.
10. `push_subscriptions`, `push_preferences`, `push_deliveries` (`0009`) — VAPID subscriptions, per-match preferences, and deduplicated delivery queue (`SKIP LOCKED`, `404`/`410` cleanup).

## 4. Exact AI Stat Tools (`backend/app/ai/tools/match_stats.py`)

For **Ask the Match** (`POST /api/matches/{match_id}/ask`), the LLM never writes SQL or numbers. It classifies the question into a closed intent allowlist via strict JSON Schema, then pure Python replays PostgreSQL deliveries through `app.modules.scoring.rules`:

- `answer_score_summary`
- `answer_top_scorer`
- `answer_wickets_fallen`
- `answer_run_rate`
- `answer_most_economical`
- `answer_top_wicket_taker`
- `answer_player_boundaries`
- `answer_player_stats`
- `answer_runs_needed`
- `answer_over_summary`
- `unsupported` → grounded refusal (weather, predictions, prompt-injection attempts)

## 5. Key Engineering Trade-Offs

| Decision | Chosen Approach | Trade-Off / Rationale |
| --- | --- | --- |
| **Modular monolith vs microservices** | Single Python codebase, separate worker processes | Avoids network hops, Kafka, and Kubernetes complexity while preserving clean domain boundaries. |
| **Authoritative store & outbox** | PostgreSQL `balls.pending_publish` + Redis Pub/Sub | Redis Pub/Sub is ephemeral and fast for fan-out, never replay storage; PostgreSQL guarantees zero silent lost balls and exact ordered replay (`since=<seq>`). |
| **Integer legal balls vs float overs** | Integer `legal_balls`, formatted via quotient/remainder | Eliminates floating-point over bugs (`0.5 + 0.1` drift) and guarantees accurate run rates. |
| **Deployment topology** | Single Vercel project (Next.js + FastAPI Fluid Compute) + Supabase Cron | Zero extra container bill and automatic HTTPS/WSS; trade-off is a 120s WS cap (mitigated by auto-reconnect + `since=<seq>`), transaction pooler port `6543` (`NullPool`), and standalone `commentary_worker`/`summary_worker` running outside Vercel requests. |
| **Auth & sessions** | Supabase Auth + `HttpOnly` cookie persistence (`kb_session`/`kb_refresh`) | Keeps JWTs out of `localStorage`/`sessionStorage`, survives reloads, delegates bcrypt/JWT signing; enabling **Confirm email** improves human UX but changes `/api/auth/signup` from `200 {token,user}` to `403` (disable for automated contract evaluation). |
| **AI moderation & Q&A** | Strict JSON Schema, `encode_untrusted`, deterministic rendering, fail-closed `503` | Prevents prompt injection, fabricated stats, and unmoderated chat bypasses at the cost of returning `503` if Groq is down. |
| **Analytics visuals** | Pure client-side derivations + simulated spatial layouts | Zero extra backend load and instant live chart updates; spatial shot/pitch coordinates and win probability (`Estimate only`) are transparently labeled rather than represented as tracking data or betting odds. |

See [docs/walkthrough.md](docs/walkthrough.md) for the replay sequence diagram, AI grounding deep-dive, and projected bottlenecks at 100,000 concurrent fans.
