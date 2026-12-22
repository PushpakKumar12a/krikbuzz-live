# Vercel deployment

Use one Vercel project rooted at the repository root. [Vercel Services](https://vercel.com/docs/services) is in beta. The [project configuration](../vercel.json) sends `/api/*` to the [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi) app in `backend/app/main.py` and page requests to Next.js in `frontend/`. It reserves `/ws` for the Day 2 native WebSocket endpoint.

## Project setup

1. Use the repository root as the Vercel Root Directory. Leave the build, output and install settings on automatic so each service uses its own framework and lockfile.
2. Add the variables below in Vercel Project Settings. Set separate values for preview and production when they use different data. Leave `NEXT_PUBLIC_API_URL` unset so browsers use the deployed origin.
3. Keep migrations and seeding separate from builds and request handling. The existing evaluation database already has revision 0001 and the demo fixture. For a fresh database, review the connection target and run `uv run --locked alembic upgrade head` and `uv run --locked python -m seeds.seed` from `backend/`.
4. Register the exact deployed `https://<domain>/reset-password` URL in Supabase Auth's redirect allowlist. Include the same origin in `CORS_ORIGINS`.

| Server variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key |
| `DATABASE_URL` | PostgreSQL session pooler URL on port 5432 with `sslmode=verify-full`. Remove the local `sslrootcert` file parameter when using the PEM variable. |
| `DATABASE_CA_PEM` | Contents of the Supabase CA certificate used locally. Paste the complete PEM including its boundary lines. Literal line breaks and escaped newlines both work. |
| `REDIS_URL` | Authenticated Upstash TCP URL beginning with `rediss://` |
| `CORS_ORIGINS` | JSON array of approved origins, for example `["https://your-project.vercel.app"]` |

Keep these values out of source control and browser bundles. The project requires neither a GitHub Actions workflow nor a container host. The existing Compose file is optional for local PostgreSQL and Redis.

## Verification

For a local check, run `uv sync --locked` in `backend/`, `bun install --frozen-lockfile` in `frontend/`, then `npx vercel@latest dev --local` from the repository root. Alternatively, run the two development servers separately. Next.js development mode proxies `/api/*` to port 8000. On Windows, use the separate servers if the Vercel CLI cannot create symbolic links.

Vercel CLI 69.7.0 in Linux local mode served the dashboard, the demo match page and the logo through Next.js. FastAPI returned HTTP 200 with `{"status":"ok"}` through the same origin. This check used an unlinked local project without hosted credentials.

After deployment, check that `/api/health` returns `{"status":"ok"}`, `/api/ready/redis` succeeds, `/api/matches` contains `demo` and `/matches/demo` displays both squads. Check signup, login and password recovery with an evaluation account.

## Realtime work still to implement

[Vercel WebSockets](https://vercel.com/docs/functions/websockets) require Fluid compute. Connections end at the function duration limit. Keep the last sequence on the client and replay from PostgreSQL on reconnect. A live simulator must also work when no fan has an open connection. [Vercel Schedules](https://vercel.com/docs/schedules) alone cannot provide a delivery every three seconds. Validate the simulator's unattended cadence and replay separately before marking the live feed complete.
