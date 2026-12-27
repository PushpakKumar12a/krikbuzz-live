# Vercel deployment

Use one Vercel project rooted at the repository root. [Vercel Services](https://vercel.com/docs/services) is in beta. The [project configuration](../vercel.json) sends `/api/*` and `/ws` to the [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi) app in `backend/app/main.py` and page requests to Next.js in `frontend/`. Socket.IO uses `/api/socket.io/`.

## Project setup

1. Use the repository root as the Vercel Root Directory. Leave the build, output and install settings on automatic so each service uses its own framework and lockfile.
2. Add the variables below in Vercel Project Settings. Set separate values for preview and production when they use different data. Leave `NEXT_PUBLIC_API_URL` unset so browsers use the deployed origin.
3. Keep migrations and seeding separate from builds and request handling. Review the connection target and run `uv run --locked alembic upgrade head` from `backend/` (head revision is `0009_push_notifications`). Replace older simulator processes before accepting [predictions](predictions.md) because older versions can complete an over without settling its picks. Run `uv run --locked python -m seeds.seed` for a fresh database.
4. In Supabase Auth **URL Configuration**, set **Site URL** to `https://<domain>` and add `https://<domain>/reset-password` to **Redirect URLs**. Include the same origin in `CORS_ORIGINS`.
5. *(Optional email templates)* Custom HTML templates for **Confirm signup**, **Reset password**, and **Change email address** live in `infrastructure/deployment/supabase-*.html` (paste into Supabase **Auth → Email Templates**; configure Custom SMTP if exceeding Supabase's built-in 2 emails/hour limit). Note that enabling **Confirm email** makes `POST /api/auth/signup` return HTTP `403` instead of an immediate bearer token — disable **Confirm email** for automated evaluator tests expecting `{token, user}`.

| Server variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key |
| `DATABASE_URL` | PostgreSQL pooler URL: use session pooler port `5432` locally, or **transaction pooler port `6543`** on Vercel serverless (`NullPool` + disabled statement caches) to avoid `EMAXCONNSESSION`. Remove local `sslrootcert` file params when using `DATABASE_CA_PEM`. |
| `DATABASE_CA_PEM` | Contents of the Supabase CA certificate used locally. Paste the complete PEM including its boundary lines. Literal line breaks and escaped newlines both work. |
| `REDIS_URL` | Authenticated Upstash TCP URL beginning with `rediss://` |
| `GROQ_API_KEY` | Server-side moderation & AI key. Without it chat posting returns 503. |
| `GROQ_MODERATION_MODEL` | Optional Groq model supporting strict structured output and low reasoning effort. Defaults to `openai/gpt-oss-20b`. |
| `CORS_ORIGINS` | JSON array of approved origins, for example `["https://your-project.vercel.app"]` |
| `SIMULATOR_SECRET` | A dedicated random bearer token of 32 to 8192 characters using letters, digits and `._~-`. Leave unset to disable the scheduled simulator endpoint. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional Web Push VAPID keys for wicket alerts. Leave unset to disable push notifications. |

Keep these values out of source control and browser bundles. The project requires neither a GitHub Actions workflow nor a container host. The existing Compose file is optional for local PostgreSQL and Redis.

## Verification

For a local check, run `uv sync --locked` in `backend/`, `bun install --frozen-lockfile` in `frontend/`, then `npx vercel@latest dev --local` from the repository root. Alternatively, run the two development servers separately. Next.js development mode proxies `/api/*` to port 8000. On Windows, use the separate servers if the Vercel CLI cannot create symbolic links.

Vercel CLI 69.7.0 in Linux local mode served the dashboard, the demo match page and the logo through Next.js. FastAPI returned HTTP 200 with `{"status":"ok"}` through the same origin. This check used an unlinked local project without hosted credentials.

After deployment, check that `/api/health` returns `{"status":"ok"}`, `/api/ready/redis` succeeds, `/api/matches` contains `demo` and `/matches/demo` displays both squads. Check signup, login and password recovery with an evaluation account.

## Unattended simulation on Vercel

The application stays in the existing Vercel project. Its FastAPI service runs the [simulator](simulator.md) in 75-second windows. The [function duration](https://vercel.com/docs/functions/configuring-functions/duration) is set to 120 seconds. The existing Supabase project can trigger a window every minute even when no browser is connected. This consumes function time, database storage and network traffic continuously.

1. Configure `SIMULATOR_SECRET` in the production Vercel environment. Deploy with Fluid compute enabled and verify that the stable HTTPS domain serves the API.
2. Enable [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart) and [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net). Use [Vault for scheduled requests](https://supabase.com/docs/guides/functions/schedule-functions). Set `krikbuzz_origin` to the trusted HTTPS origin without a trailing slash and `krikbuzz_simulator_secret` to the same token. Restrict access to Vault and the scheduler.
3. Run the [opt-in SQL](../infrastructure/deployment/supabase-simulator.sql) once in that Supabase project. It creates or updates the named job. The schedule is separate from Alembic so applying a migration cannot start a recurring hosted workload.
4. Check the HTTP response status in `net._http_response` and watch `/api/matches/demo/balls?since=<last_seq>` through several handoffs. A successful Cron invocation only means the HTTP request was queued. Measure the intervals and check for missing or duplicate sequences on the hosted project.
5. To stop new calls, run `select cron.unschedule('krikbuzz-demo');`. A running window may finish. No scores are erased.

## Verify live delivery

[Vercel WebSockets](https://vercel.com/docs/functions/websockets) require Fluid compute. Connections end at the function duration limit. Check [both transports](websocket-protocol.md) through the production domain. Confirm that the native connection resumes with the last applied sequence after 120 seconds and that the first new frame fills the next sequence. Verify 50 simultaneous clients against the deployed endpoint. The simulator drains the ball outbox in its scheduled windows. No separate hosted publisher is needed.
