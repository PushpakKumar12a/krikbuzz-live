<div align="center">

<img src="frontend/public/icons/favicon-circle-192.png" alt="Krikbuzz Live" width="150" height="150" />

# Krikbuzz Live - Real-Time Cricket Match Centre with AI

### Mobile-first live scores, over predictions, moderated fan chat, and grounded match AI.

<p>
  <img src="https://img.shields.io/badge/Next.js-16-00372f?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/FastAPI-Python%203.13-006b48?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-00372f?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Redis-Upstash-006b48?style=flat-square&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/AI-Groq-00372f?style=flat-square" alt="Groq AI" />
  <img src="https://img.shields.io/badge/PWA-installable-006b48?style=flat-square" alt="Installable PWA" />
</p>

Krikbuzz Live is a real-time cricket match centre engineered as a feature-first modular monolith.
Follow every ball live over WebSockets, recover missed deliveries in exact order after reconnects, predict over outcomes, chat with AI moderation, and ask grounded statistical questions backed by PostgreSQL.

<p>
  <a href="https://krikbuzz-live-black.vercel.app"><strong>LIVE DEMO</strong></a> &nbsp;|&nbsp;
  <a href="ARCHITECTURE.md"><strong>ARCHITECTURE</strong></a> &nbsp;|&nbsp;
  <a href="docs/api.md"><strong>API CONTRACT</strong></a> &nbsp;|&nbsp;
  <a href="docs/walkthrough.md"><strong>WALKTHROUGH</strong></a> &nbsp;|&nbsp;
  <a href="docs/load-testing.md"><strong>LOAD TESTS</strong></a>
</p>

</div>

---

- **Live URL:** https://krikbuzz-live-black.vercel.app
- **Verified live snapshot (2026-12-27):** `GET /api/health` → `{"status":"ok"}`, `GET /api/ready/redis` → `{"status":"ok"}`, `GET /api/matches` → `demo` (`Mumbai Breakers` vs `Bengaluru Blaze`, `status: "live"`, `last_seq: 36740`).

## ✅ Feature Status (`problem_statement.md`)

| Area | Status | Notes |
| --- | --- | --- |
| **M1 — Auth & Roles** | Done | Supabase Auth (JWT + server-enforced `fan`/`admin` roles), `HttpOnly` cookie refresh persistence, signup email confirmation screen + redirect auto-login, password reset & email change flows. |
| **M2 — Live Feed & Scorecard** | Done | Monotonic per-match `seq`, integer legal-ball overs, deterministic scoring engine ([docs/cricket-scoring-rules.md](docs/cricket-scoring-rules.md)), rolling `demo` simulator (≥ 1 ball every 3s, 2.0s cadence). |
| **M3 — Realtime & Replay** | Done | Native `/ws?matchId=<id>&since=<seq>` + Socket.IO `/api/socket.io/`, transactional outbox, Redis Pub/Sub fan-out, client live-buffering + ordered dedup replay ([docs/websocket-protocol.md](docs/websocket-protocol.md)). |
| **M4 — Predictions & Leaderboard** | Done | Buckets `0-5`, `6-10`, `11+`, pre-over transactional lock (including illegal first ball), 10/3/0 atomic settlement, live leaderboard & personal history ([docs/predictions.md](docs/predictions.md)). |
| **M5 — Fan Chat** | Done | Distributed atomic Redis rate limit (`5 / 10s` → HTTP `429`), fail-closed AI moderation (`422` on abuse, `503` on outage), post-commit broadcast ([docs/chat.md](docs/chat.md)). |
| **M6 — Grounded AI** | Done | Async one-line ball commentary with deterministic fallback ([docs/commentary.md](docs/commentary.md)); closed-intent Ask the Match with pure-Python stat tools & refusals ([docs/ai-guardrails.md](docs/ai-guardrails.md)). |
| **M7 — Product Quality** | Done | Mobile-first responsive UI, bottom nav + burger menu, dark/light theme, skeletons, empty/error/offline states, custom 404/500 pages, ARIA labels & Lighthouse a11y audit. |
| **G1 — Multi-Instance Scaling** | Verified locally | 2 Uvicorn FastAPI instances + hosted Upstash Redis Pub/Sub verified (`250/250` and `300/300` deliveries ≤ 1s; see [docs/load-testing.md](docs/load-testing.md)). |
| **G2 — AI Innings Summary** | Verified locally | Exactly 3 grounded highlights per `(match_id, cycle, innings)` enforced by PostgreSQL check constraint (`0008_innings_summaries.py`); standalone worker not scheduled on Vercel yet. |
| **Official Bonus** | Done | Installable PWA + IndexedDB offline scorecard (marked stale), Web Push wicket alerts (VAPID, `0009_push_notifications.py`), voice Ask the Match (`SpeechRecognition` + `speechSynthesis` with text fallback). |
| **Additional Features** | Done | Manhattan & Worm charts (mobile horizontal scroll), win-probability heuristic (`Estimate only`), match rewind (2.2s/ball playback), player comparison, what-if projection, EN/HI commentary toggle, audio commentary, floating chat emoji reactions, fan polls, prediction streaks & achievements, dedicated `/videos` and `/news` pages. |

## 🏗️ Architecture

Feature-first modular monolith: frontend (`frontend/`), backend (`backend/`), deployment assets (`infrastructure/deployment/`), and docs (`docs/`).

```mermaid
flowchart TD
    Cron["Supabase Cron (pg_cron + pg_net)"] -->|POST /api/internal/simulator| Sim["Simulator Window (75s)"]
    Sim --> Rules["Pure Scoring Engine"]
    Rules --> PG[("Supabase PostgreSQL\nschema: krikbuzz")]
    PG -->|pending_publish partial index| Pub["Outbox Publisher"]
    Pub --> Redis[("Upstash Redis\nPub/Sub + Rate Limits")]
    Redis --> WS1["FastAPI Instance 1\n(/ws & /api/socket.io/)"]
    Redis --> WS2["FastAPI Instance 2\n(/ws & /api/socket.io/)"]
    WS1 --> Client["Next.js Web / PWA Clients"]
    WS2 --> Client
    Client -->|REST + Bearer / HttpOnly Cookie| WS1
    WS1 --> Auth["Supabase Auth"]
    WS1 --> AI["Groq LLM Adapter\n(Moderation & Intent)"]
    PG --> Workers["Background Workers\n(Commentary, Summary, Push)"]
    Workers --> AI
    Workers --> Redis
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the ER data model (all 14 tables), exact AI tool names, and engineering trade-offs.

## 📡 Required Evaluator Contract

All 11 mandatory endpoints from `problem_statement.md` are preserved verbatim. Full schema details and extended endpoints are in [docs/api.md](docs/api.md).

| Method | Endpoint | Behavior |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{"status":"ok"}` |
| `POST` | `/api/auth/signup` | `{email,password,name}` → `{token,user}` *(see Confirm email note below)* |
| `POST` | `/api/auth/login` | `{email,password}` → `{token,user}` |
| `GET` | `/api/matches` | Match list (`demo` live match) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | `{"balls":[...]}` — every ball strictly after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Native WebSocket JSON events with `"type":"ball"` and increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | `{innings,over,bucket}` (`0-5`, `6-10`, `11+`), Bearer auth |
| `GET` | `/api/matches/:id/leaderboard` | Match leaderboard |
| `POST` | `/api/matches/:id/chat` | `{text}` — Bearer auth, `422` on abuse, `429` on rate limit |
| `POST` | `/api/matches/:id/ask` | `{question}` → `{"answer":"..."}`, Bearer auth |
| `POST` | `/api/matches/:id/simulate` | Admin only (`401` anon, `403` fan) |

> **Important evaluator note on `Confirm email`:** When Supabase **Confirm email** is enabled (for the human signup email-confirmation flow), `POST /api/auth/signup` intentionally returns HTTP `403` (`"Confirm your email before signing in"`) instead of a bearer `token`. For automated contract evaluation expecting immediate `{token, user}` from `/api/auth/signup`, disable **Confirm email** in Supabase Auth Providers.

## 🗺️ Frontend Routes

| Route | Purpose |
| --- | --- |
| `/` | Live match hub, Match Coverage, Top Stories, Trending Players, Quick Links, Most Read |
| `/matches` | 3-tab hub (`Live`, `Schedule`, `Results`) with format filters and calendar picker |
| `/matches/[id]` | Live scoreboard, Commentary (per-over recaps + EN/HI + audio), Scorecard, Live Stats (Spike Graph / Wagon Zone), Analytics (Manhattan / Worm / Win Prob / Timeline / Rewind / Compare / What-if), Playing XI (mobile Team A/B switch), Predictions, Leaderboard, Fan Chat + reactions + polls, Ask the Match (text + voice) |
| `/teams`, `/archive`, `/videos`, `/news` | Squads, historical finals archive, video highlights, cricket news |
| `/settings` | Profile name, email change, direct password reset, theme, offline cache clear, wicket push alerts, session logout *(no footer)* |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | Stadium-themed auth flows |
| `/offline`, `/manifest.webmanifest` | PWA offline shell and Web App Manifest |

## 💻 Local Development

Prerequisites: **Node.js 22**, **Bun**, **uv**, and **Python 3.13** (`uv` can manage Python).

```powershell
# 1. Optional local PostgreSQL + Redis
$env:POSTGRES_PASSWORD = "change-me-local"
docker compose up -d postgres redis

# 2. Backend (from backend/)
cd backend
uv sync --locked
Copy-Item .env.example .env   # Fill in Supabase / Redis / Groq / VAPID values
uv run --locked alembic upgrade head
uv run --locked python -m seeds.seed
uv run fastapi dev app/main.py

# 3. Frontend (second terminal, from frontend/)
cd frontend
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000` (app), `http://localhost:8000/api/health` (API liveness), and `http://localhost:8000/docs` (OpenAPI UI). Next.js proxies `/api/*` to port `8000` in development; leave `NEXT_PUBLIC_API_URL` unset for same-origin Vercel deployment.

### Optional Background Processes (from `backend/`)

```powershell
uv run --locked python -m app.simulator.runner           # Standalone always-live demo ticker
uv run --locked python -m app.workers.commentary_worker  # Async AI ball commentary
uv run --locked python -m app.workers.summary_worker     # Async 3-highlight innings summaries
uv run --locked python -m app.workers.push_worker        # Web Push wicket alerts
```

On Vercel, Supabase Cron triggers `/api/internal/simulator` in 75-second windows, which also drains the outbox and up to 5 due wicket push jobs per tick ([docs/deployment.md](docs/deployment.md)).

## 🔐 Environment Configuration

See [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example) for placeholder templates. Never commit real `.env` files or credentials.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase Auth project URL and publishable key |
| `DATABASE_URL`, `DATABASE_CA_PEM` | PostgreSQL URI (port `5432` session pooler locally; port `6543` transaction pooler with `NullPool` on Vercel serverless) and optional CA PEM for `sslmode=verify-full` |
| `REDIS_URL` | Upstash TLS TCP URI (`rediss://...`) or local `redis://127.0.0.1:6379/0` |
| `CORS_ORIGINS` | JSON array of trusted frontend origins |
| `AI_PROVIDER`, `AI_MODEL`, `GROQ_API_KEY`, `GROQ_MODERATION_MODEL`, `AI_TIMEOUT_SECONDS`, `AI_MAX_RETRIES` | AI provider settings (moderation fails closed with `503` if unconfigured) |
| `SIMULATOR_SECRET` | Shared bearer token (`32–8192` chars) for `POST /api/internal/simulator` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional Web Push VAPID configuration |

## 🗄️ Database Migrations & Email Templates

Migrations live under `backend/migrations/versions/` (`0001`–`0009`, schema `krikbuzz`):

- `0001_initial_match_centre` — users, teams, players, matches, balls
- `0002_match_simulator` — simulator state & coordination leases
- `0003_ball_outbox` — `balls.pending_publish` partial-index transactional outbox
- `0004_predictions` — predictions, locking & leaderboard settlement
- `0005_chat` — moderated fan chat messages & outbox
- `0006_fan_votes` — emoji reaction/team poll votes
- `0007_commentary` — async ball commentary jobs & text
- `0008_innings_summaries` — 3-highlight innings summaries (check constraint)
- `0009_push_notifications` — push subscriptions, preferences & delivery log

Custom Supabase Auth HTML email templates (no external web fonts, dark-mode compatible, slanted `LIVE` wordmark) are stored in `infrastructure/deployment/`:
- [supabase-confirm-signup.html](infrastructure/deployment/supabase-confirm-signup.html)
- [supabase-reset-password.html](infrastructure/deployment/supabase-reset-password.html)
- [supabase-change-email.html](infrastructure/deployment/supabase-change-email.html)

## 🧪 Validation & Benchmarks

```powershell
# Backend (from backend/)
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest

# Frontend (from frontend/)
bun run lint
bun run typecheck
bun test
bun run build
$env:PLAYWRIGHT_CHANNEL = "chrome"
bun run test:e2e
```

Verified 50-client native WebSocket benchmarks ([docs/load-testing.md](docs/load-testing.md)):

| Test | Environment | Deliveries | p50 | p95 | p99 | Max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 50 clients, steady-state (`seq 37406..37410`) | Live Vercel WSS (2026-12-27) | **250 / 250** (0 gaps/dups) | 229 ms | 511 ms | 639 ms | **639 ms** |
| 50 clients, 15 dropped 600 ms (`seq 37391..37395`) | Live Vercel WSS (2026-12-27) | **250 / 250** (15/15 reconnected) | 206 ms | 2846 ms | 4394 ms | 4425 ms |
| 50 clients, 2 servers (`test_two_servers_fifty_clients`) | Local 2× Uvicorn + Upstash (2026-12-25) | **250 / 250** | 182.8 ms | 807.9 ms | 808.3 ms | 808.5 ms |
| 50 clients, 15 reconnects (`test_load_reconnect.py`) | Local 2× Uvicorn + Upstash (2026-12-25) | **300 / 300** | 63.7 ms | 172.7 ms | 173.0 ms | 173.2 ms |

## 🔑 Test Logins & Role Provisioning

No real credentials or passwords are committed to this repository.

- **Fan account (self-serve):** Register any email + password (8+ chars) at `/signup` or via `POST /api/auth/signup`. With Supabase **Confirm email** off, you are signed in immediately; with **Confirm email** on, click the emailed activation link to land signed in.
- **Admin account (server-side only):** Signup always assigns the `fan` role and ignores any client-supplied role. Grant `admin` (required for `POST /api/matches/:id/simulate`) via the controlled CLI helper in `backend/`:
  ```powershell
  uv run --locked python -m app.modules.admin.grant_admin <user-uuid>
  ```

## 🤖 AI Usage Log

### Runtime AI (in-product)
- **Provider:** Groq (`AI_PROVIDER=groq`, default model `openai/gpt-oss-20b`), wrapped behind the provider-independent `LLMProvider` interface in `backend/app/ai/`.
- **Uses:** (1) Fan chat moderation (`422` on abuse, fail-closed `503` on outage), (2) Ask the Match intent classification into a closed allowlist before deterministic Python tools (`backend/app/ai/tools/match_stats.py`) render answers, (3) asynchronous ball commentary (`commentary_worker`, labeled deterministic fallback on failure), and (4) 3-highlight innings summaries (`summary_worker`, `CHECK len = 3` + fallback).
- **Guardrails:** Strict JSON Schema, JSON-encoded untrusted inputs (`encode_untrusted`), zero LLM-generated SQL, numeric-grounding checks, and server-only `SecretStr` API keys.

### Development AI assistance
- **Coding assistant (Antigravity):** Used iteratively across Phases 1–6 to scaffold modules, refactor UI/responsive layouts, write Playwright/Pytest/unit tests, generate static UI artwork (empty leaderboard, 404/500 illustrations, circular favicon), draft custom Supabase Auth HTML email templates, diagnose live Supabase Auth/SMTP/push logs, and author/verify documentation.
- **Verification discipline:** All generated code was verified via `ruff`, `eslint`, `tsc --noEmit`, `next build`, `pytest`, `bun test`, Playwright desktop/mobile E2E checks, and live screenshot/endpoint checks; unexecuted or local-only checks are disclosed explicitly rather than assumed passing.

## ⚠️ Known Limitations

- **Vercel WebSocket duration:** Serverless Fluid Compute connections close at the 120s function duration limit; clients automatically reconnect with `since=<last_seq>` and replay seamlessly.
- **Multi-instance deployment:** Cross-instance Redis Pub/Sub fan-out is verified locally across 2 Uvicorn instances; Vercel Services deploys one FastAPI service configuration.
- **Simulated spatial visuals:** Spike Graph, Wagon Zone, and pitch heatmaps are deterministic/simulated spatial layouts labeled as such in the UI.
- **Win probability & what-if:** Logistic heuristic / linear rate projection labeled `Estimate only`, not predictive betting odds.
- **Standalone AI workers:** `commentary_worker` and `summary_worker` run as separate backend processes (not scheduled inside Vercel serverless requests). Wicket push deliveries are drained inside the scheduled simulator window.
- **Confirm email vs automated signup test:** See the `Confirm email` note under **Required Evaluator Contract**.
