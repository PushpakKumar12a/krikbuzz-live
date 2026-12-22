# ADR 0001 — Supabase Auth, Supabase PostgreSQL and Redux Toolkit

Status: Accepted, implementation in progress.

The project owner selected Supabase Auth and Supabase PostgreSQL, and selected Redux in place of Zustand before initialization.

## Decisions

- Keep FastAPI as the application and authorization boundary. Preserve the required signup and login endpoints and the `{token,user}` response. Verify Supabase bearer access tokens with project-specific issuer, audience, expiry and signature checks (or server-side Auth verification). Assign app roles server-side using the authenticated user UUID as the identity.
- Supabase Auth owns password hashing and session issuance. Supabase uses salted bcrypt, which supersedes the original Argon2id implementation requirement. Krikbuzz does not store passwords or implement a second password hash. [Supabase password security](https://supabase.com/docs/guides/auth/password-security).
- The evaluator requires an immediate access token upon successful signup. The dedicated evaluation project needs email/password signup with Confirm email disabled. When the provider requires confirmation, the API returns HTTP 403 and the user must confirm the address before logging in. [Supabase signup behavior](https://supabase.com/docs/reference/python/auth-signup)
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

## Authentication and authorization

FastAPI uses the configured Supabase project origin and publishable key. The backend sends the credentials to Supabase Auth over HTTPS and returns the issued access token. It verifies each authenticated request against the project's Auth user endpoint before querying PostgreSQL. This keeps revocation and token validation with Supabase at the cost of one provider round trip per protected request. [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts)

| Request | Expected response |
| --- | --- |
| `POST /api/auth/signup` with `email`, `password`, `name` | HTTP 200 with `{token,user}` when the provider issues an immediate session |
| `POST /api/auth/login` with `email`, `password` | HTTP 200 with `{token,user}` |
| `GET /api/auth/me` with `Authorization: Bearer <token>` | HTTP 200 with `id`, `email`, `name` and `role` |
| `POST /api/matches/{id}/simulate` | 401 for anonymous requests, 403 for fans and 501 for authorized admins until the simulator is implemented |

Signup accepts a trimmed printable name of 1–80 characters and a password of at least 8 characters and at most 72 UTF-8 bytes. Input validation failures return 422. Invalid credentials and tokens return 401. An unconfirmed email returns 403. A duplicate signup identified by the provider returns 409. Provider or infrastructure outages return 503. Authentication responses use `Cache-Control: no-store`.

Signup and login share a fixed window of 10 attempts per source IP over 60 seconds, enforced atomically by Redis. Excess attempts return 429 with `Retry-After`. Configure the ASGI server to accept forwarded client addresses only from trusted proxies.

The first verified session creates a fan profile. On a database failure after provider signup, signing in again retries profile creation. Only the PostgreSQL profile supplies the role. To promote an existing account, a database operator verifies its UUID in Supabase Auth and runs the following command from `backend/` against the intended project.

```powershell
uv run --locked python -m app.modules.admin.grant_admin <verified-user-uuid>
```

Role changes take effect on the next protected request. The account provider keeps the bearer token in tab memory. It checks the session with `GET /api/auth/me` on focus and every minute while visible. A 401 clears the session. Logging out discards the local token without revoking other sessions. A full reload requires signing in again.

Local storage holds the Redux theme preference and, if the user selects “Remember me”, the email address from a successful login. Clearing the checkbox removes that address immediately. Passwords and tokens stay out of local storage. An HttpOnly cookie would require a server-side session bridge and CSRF protection. TanStack Query caches public match and lineup responses independently of authentication.

## Password recovery

The login page links to `/forgot-password`. FastAPI accepts an email at `POST /api/auth/forgot-password` and requests a Supabase recovery email. The redirect uses the request origin only when it matches a configured frontend origin in `CORS_ORIGINS`. The response does not confirm whether an account exists.

Allow each frontend's exact `/reset-password` URL under Supabase Authentication → URL Configuration → Redirect URLs. For local development, use `http://127.0.0.1:3000/reset-password` and `http://localhost:3000/reset-password`. See [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

The reset page removes the recovery fragment from the address bar and keeps the access token in memory. It sends the new password and Bearer token to `POST /api/auth/reset-password`. Supabase validates the token and updates the password. Both endpoints use the existing authentication rate limit.
