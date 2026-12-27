# API & Realtime Contract

This document covers all required evaluator endpoints from [problem_statement.md](../problem_statement.md), extended product endpoints, and both WebSocket transports. Interactive OpenAPI documentation is served locally at `http://localhost:8000/docs`.

- **Production base URL:** `https://krikbuzz-live-black.vercel.app`
- **Authentication:** `Authorization: Bearer <jwt>` for protected endpoints. Browser sessions also persist via `HttpOnly`, `SameSite=Lax`, `Path=/api/auth` cookies (`kb_session`, `kb_refresh`; `Secure` on HTTPS). Auth responses return `Cache-Control: no-store`.
- **Roles:** Server-enforced `fan` (default on signup) and `admin` (provisioned server-side only; signup cannot set role).

## Required Evaluator Contract

| Method | Path | Auth | Request | Response / Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | — | `200 {"status":"ok"}` |
| `POST` | `/api/auth/signup` | Public | `{"email","password","name"}` | `200 {"token","user"}` when Supabase auto-confirm is on; `403 {"detail":"Confirm your email before signing in"}` when **Confirm email** is enabled. `409` duplicate email, `422` invalid password/input, `429` rate-limited. |
| `POST` | `/api/auth/login` | Public | `{"email","password"}` | `200 {"token","user"}`. `401` invalid credentials, `403` unconfirmed email, `429` rate-limited. |
| `GET` | `/api/matches` | Public | — | `200` array of match summaries (`id`, `status`, `home_team`, `away_team`, `overs_limit`, `last_seq`). Always includes `demo`. |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Query `since` (`int >= 0`) | `200 {"balls":[...]}` — every ball strictly after `since`, ordered by increasing integer `seq`. |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Query `matchId`, optional `since` | Native WebSocket JSON frames. Ball frames contain `"type":"ball"` and increasing integer `"seq"`. Supports `{"type":"ping"}` → `{"type":"pong"}`. |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{"innings":1\|2,"over":<int>,"bucket":"0-5"\|"6-10"\|"11+"}` | Creates one prediction per `(user, cycle, innings, over)`. Locked once the over's first delivery (including illegal wides/no-balls) is committed. `409` duplicate/locked. |
| `GET` | `/api/matches/:id/leaderboard` | Public | — | Ranked leaderboard for the match (10 pts exact, 3 pts adjacent, 0 pts otherwise). |
| `POST` | `/api/matches/:id/chat` | Bearer | `{"text":"..."}` | Rate-limited (`5` messages / `10s` atomic Redis window → `429` + `Retry-After`). Moderated via AI before commit: `422` on abuse, `503` if moderation provider unavailable (fail-closed). |
| `POST` | `/api/matches/:id/ask` | Bearer | `{"question":"..."}` | `200 {"answer":"..."}` — intent-classified and deterministically rendered from PostgreSQL deliveries. Refuses unsupported/unanswerable questions. |
| `POST` | `/api/matches/:id/simulate` | Bearer (`admin`) | — | Triggers one simulation tick (`401` anonymous, `403` fan, `404` unknown match). |

## Extended HTTP Endpoints

### Auth (`/api/auth`)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/refresh` | Cookie | Rotates/validates `kb_session` / `kb_refresh` cookies (origin-checked). Clears cookies on `401`, preserves on `503`. |
| `POST` | `/api/auth/confirm-session` | Bearer + Origin | Exchanges a verified email-confirmation `#access_token` (+ optional `refresh_token`) into `HttpOnly` cookies after confirming both belong to the same user ID. |
| `POST` | `/api/auth/logout` | Origin | Clears `kb_session` and `kb_refresh` cookies. |
| `GET` | `/api/auth/me` | Bearer | Returns authenticated profile `{id,email,name,role}`. |
| `POST` | `/api/auth/forgot-password` | Public + Origin | Sends Supabase recovery email redirecting to `<origin>/reset-password`. |
| `POST` | `/api/auth/reset-password` | Bearer | Updates password directly (`{"password":"..."}`). |
| `POST` | `/api/auth/change-email` | Bearer | Requests email address change (`{"email":"..."}`) via Supabase confirmation email. |
| `POST` | `/api/auth/update-profile` | Bearer | Updates display name (`{"name":"..."}`). |

### Matches, Teams, Commentary & Analytics

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/teams` | Public | Returns seeded teams with `code`, `name`, and ordered `players` batting lineup. |
| `GET` | `/api/matches/:id/scorecard` | Public | Derived cycle scorecard (teams, innings totals, batting/bowling lines, deliveries). |
| `GET` | `/api/matches/:id/commentary` | Public | Persisted ball-by-ball AI commentary (and clearly labeled deterministic fallback text). |
| `GET` | `/api/matches/:id/summaries` | Public | Persisted 3-highlight innings summaries (optional `?cycle=<n>`). |
| `GET` | `/api/matches/:id/prediction-window` | Public | Current open/locked prediction window metadata. |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | Authenticated user's prediction history, points, streak & accuracy. |

### Fan Chat, Reactions & Polls

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/matches/:id/chat` | Public | Paginated approved chat history. |
| `GET` | `/api/matches/:id/fan-votes/me` | Bearer | Authenticated user's team poll / reaction vote state. |
| `POST` | `/api/matches/:id/fan-votes` | Bearer | Submits/updates team backing vote or match reaction. |

### Web Push Notifications

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/push/config` | Public | Returns `{"configured":bool,"public_key":string\|null}`. |
| `GET` | `/api/matches/:id/notifications` | Bearer | Returns user's match alert preference and subscription count. |
| `POST` | `/api/matches/:id/notifications` | Bearer | Saves Web Push subscription and enables/disables wicket alerts for `:id`. |
| `POST` | `/api/push/unsubscribe` | Bearer | Removes the device's push subscription. |

### Readiness & Internal

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/ready/redis` | Public | `200 {"status":"ok"}` on Redis PING, `503` otherwise. |
| `POST` | `/api/internal/simulator` | `SIMULATOR_SECRET` | Hidden from OpenAPI. Runs a 75s unattended simulation window (called by Supabase Cron), draining the outbox and up to 5 due wicket push jobs per tick. |

## Realtime Transports

- **Native WebSocket (`/ws?matchId=<id>&since=<seq>`):** Authoritative evaluator contract. Emits committed JSON frames (`type: "ball"`, `"commentary"`, `"leaderboard"`, `"chat"`, `"votes"`, `"pong"`). See [websocket-protocol.md](websocket-protocol.md).
- **Socket.IO (`/api/socket.io/`):** Shares the same `MatchHub` fan-out abstraction for enhanced browser clients without changing `/ws` wire compatibility.
