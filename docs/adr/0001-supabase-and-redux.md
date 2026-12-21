# ADR 0001 — Supabase Auth, Supabase PostgreSQL and Redux Toolkit

Status: Accepted, implementation in progress.

The project owner selected Supabase Auth and Supabase PostgreSQL, and selected Redux in place of Zustand before initialization.

## Decisions

- Keep FastAPI as the application and authorization boundary. Preserve the required signup and login endpoints and the `{token,user}` response. Verify Supabase bearer access tokens with project-specific issuer, audience, expiry and signature checks (or server-side Auth verification). Assign app roles server-side using the authenticated user UUID as the identity.
- Supabase Auth owns password hashing and session issuance. Supabase uses salted bcrypt, which supersedes the original Argon2id implementation requirement. Krikbuzz does not store passwords or implement a second password hash. [Supabase password security](https://supabase.com/docs/guides/auth/password-security).
- The evaluator requires an immediate access token upon successful signup. A dedicated evaluation project must support email/password signup with an immediate session (email confirmation disabled for that project). A project requiring email confirmation needs a confirmation flow before a session can be issued. Verify this setting with the owner during auth integration. [Supabase password-based authentication](https://supabase.com/docs/guides/auth/passwords).
- Connect FastAPI and Alembic to Supabase PostgreSQL over TLS using a direct or session-pooler connection. Put application data in a dedicated, non-exposed schema with restricted grants. The managed `auth` schema remains under Supabase control. [Supabase database connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres).
- Use Upstash Redis over TLS with a shared asynchronous connection pool per API process. Native Redis TCP supports the planned Pub/Sub and rate limiting. Keep replay data and the transactional outbox in PostgreSQL.
- Use Redux Toolkit with React Redux and a store factory scoped to each application instance. Store shared UI and realtime state in slices. Keep server query caching in TanStack Query and avoid putting secrets in Redux. [Redux Toolkit App Router setup](https://redux-toolkit.js.org/usage/nextjs).

## Required configuration

Store the Supabase project URL, publishable or legacy anon key, PostgreSQL connection URI and Upstash TCP URI in the ignored `backend/.env` file. Verify the managed services separately from local tests.

## PostgreSQL setup

Use a direct PostgreSQL URI on networks with IPv6 or the Supabase session pooler URI on port 5432 for IPv4. Supply the complete connection string from the project's Connect dialog. The backend requires TLS for remote PostgreSQL. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

For full TLS verification, download the public CA from Supabase Database Settings under SSL Configuration. Place it at `backend/.cache/supabase-ca.crt` and append `?sslmode=verify-full&sslrootcert=.cache/supabase-ca.crt` to the PostgreSQL URI in `backend/.env`. The certificate path is relative to the process working directory. [Supabase TLS configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

From `backend/`, apply `uv run --locked alembic upgrade head`, verify with `uv run --locked alembic check`, then run `uv run --locked python -m seeds.seed`. Use migration credentials with schema creation privileges. Keep the `krikbuzz` schema outside the Data API's exposed schemas and restrict runtime grants to the application tables and sequences.

Alembic serializes migration runs with a transaction-scoped advisory lock and limits schema reflection to `krikbuzz`. Revision 0001 stores team codes, playing XIs, match metadata and user profiles. Profile IDs correspond to Supabase Auth UUIDs and default to the fan role. The seed creates a scheduled T20 match with ID `demo` in one transaction. Conflict handling preserves existing lineups and match progress.

The public `GET /api/matches` returns a list of objects with `id`, `status`, `home_team`, `away_team`, `overs_limit` and `last_seq`. A missing database or connection failure returns HTTP 503.
