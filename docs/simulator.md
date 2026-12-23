# Demo match simulator

The simulator generates fictional deliveries for the permanent match ID `demo`. It has no external cricket feed. The [scoring engine](cricket-scoring-rules.md) determines the runs, dismissals, legal balls, strike, innings and result.

## Local operation

Select a development database in `backend/.env`. The runner writes to that database until stopped. Run these commands from `backend/` with the API using the same database.

```powershell
uv run --locked alembic upgrade head
uv run --locked python -m seeds.seed
uv run --locked python -m app.simulator.runner
```

Stop the runner with Ctrl+C. Starting it again resumes from the last committed ball. It does not regenerate missing wall-clock time. The hosted alternative uses [short scheduled calls](deployment.md#unattended-simulation-on-vercel).

## API

| Request | Behavior |
| --- | --- |
| `GET /api/matches` | The first committed ball sets the match to live. The summary carries the latest sequence. |
| `GET /api/matches/demo/balls?since=10` | Returns `{"balls":[...]}` in ascending order, starting strictly after 10. The default cursor is zero. A current cursor returns an empty array. |
| `POST /api/matches/demo/simulate` | An admin can attempt one due delivery. The response reports `advanced`, `last_seq` and `retry_after` in seconds. It never resets the score, starts a second loop or bypasses the clock. |
| `POST /api/internal/simulator` | A dedicated scheduler bearer token authorizes a bounded run for `demo` only. The response counts deliveries committed by that invocation. |

Each ball has an integer sequence, UTC-capable timestamp, cycle, innings, one-based over, participants, credited runs and extras, wicket information, and the score after the delivery. The final ball records the result. Use the latest applied sequence on subsequent reads. Reading from zero repeatedly becomes expensive as history grows.

## How coordination works

Each attempt locks the match row with PostgreSQL `FOR UPDATE`. It compares the database statement time with the last delivery time and skips early attempts. The same transaction allocates the next sequence, inserts the ball, and replaces the scorecard checkpoint. The primary key is `(match_id, seq)`. A failed insert rolls back the checkpoint. No database session stays open during the delay between attempts.

After commit the runner publishes pending [WebSocket notifications](websocket-protocol.md) through Upstash. Both the local and scheduled runners retry pending publications on each pass.

The target interval is two seconds, leaving a second of margin for scheduling and database latency. Each call reads the committed checkpoint. The seed combines the permanent match ID and next sequence so a retried transaction generates the same outcome. The opening batting order is loaded from the seeded players. The last five players rotate as bowlers. The generator varies the probability of dots, runs, boundaries and wickets by innings phase and required rate. These are demo weights, not calibrated forecasts.

The next tick after a completed first innings starts the chase. The next tick after a result starts a fresh cycle with the previous chasing team batting first. Sequence numbers continue across both transitions. The [prediction engine](predictions.md) locks each over on its first delivery, including a wide or no-ball. The simulator settles predictions in the same transaction as the score.

## Local verification

With a migrated and seeded loopback `krikbuzz_test` database, set `TEST_DATABASE_URL` and run `uv run --locked pytest -q`. The tests cover concurrent writers, retry after restart, failed inserts, cycle rollover, history cursors and admin authorization.

Two 75-second scheduler calls started 60 seconds apart using separate local FastAPI applications and the same isolated PostgreSQL database. They committed 67 consecutive deliveries. The median difference between stored delivery timestamps was 2.028 seconds and the maximum was 2.066 seconds. A separate process restart test observed sequences 1–3 and 4–6 through the HTTP API. Hosted scheduler timing and WebSocket delivery latency remain unmeasured.
