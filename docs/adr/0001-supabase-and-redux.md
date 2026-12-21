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
