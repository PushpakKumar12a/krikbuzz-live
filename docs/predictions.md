# Over predictions

## API

Anyone can read `GET /api/matches/demo/prediction-window`. For example, a response of
`{"cycle":4,"innings":1,"over":18}` means the fan can predict the total runs scored in
over 18. Both innings and overs start at 1. The window is a snapshot and can change
before submission.

Send the Supabase access token as a Bearer token. Use the cycle from the window
to prevent an old tab submitting into a later match with the same public ID.

```http
POST /api/matches/demo/predictions?cycle=4
Authorization: Bearer <access-token>
Content-Type: application/json

{"innings":1,"over":18,"bucket":"6-10"}
```

The optional query parameter leaves the evaluator's three-field request unchanged.
Without it, the server uses the currently open cycle. A successful request returns
HTTP 200 with the submitted fields and the accepted cycle. Each fan gets one
submission per match, cycle, innings and over. There are no edits.

| HTTP status | Meaning |
| --- | --- |
| 401 | Missing or invalid authentication |
| 404 | Unknown match |
| 409 | Duplicate submission, closed window, stale cycle or wrong over or innings |
| 422 | Invalid request fields or bucket |
| 503 | The server could not verify the match state or save the prediction |

## Timing and scoring

Only the next unstarted over is open. Before play this is the first over.
The first delivery locks its over even if it is a wide or no-ball. During the
final scheduled over, or once an innings ends early, the window moves to the
first over of the chase or the next demo cycle. Completed fixtures are closed.

PostgreSQL serializes submission against scoring. Each submission takes a shared
lock on the match row and reads the latest delivery while holding that lock.
The simulator takes an exclusive row lock before advancing. If the simulator
goes first, the waiting request sees the new delivery and cannot submit late.
The composite primary key prevents concurrent duplicates.

The sixth legal delivery settles the over using all runs including extras.
The buckets are `0-5`, `6-10` and `11+`. A correct prediction earns 10 points,
an adjacent bucket earns 3 and the opposite extreme earns 0.

The simulator writes the score, ball and awards in one transaction. It only
updates rows with no settlement sequence, so retries cannot award points twice.
If an innings ends early, unfinished and unplayed overs are void. Those picks
have a settlement sequence and null points. Exclude them from accuracy and
rankings. A completed over that ends the innings still counts.

## Standings and personal results

Open **Predict the over** below the live score. Sign in, choose a run range
and select **Lock pick**. Check the innings and over shown on the card before
confirming. The card uses the server's open window, pauses during a score
disconnect and clears an unsubmitted selection when the window advances.
It only displays **Pick saved** after a matching receipt or history record.

Select **Leaderboard** for the top 50 fans or **My picks** for your own
history. An empty leaderboard means no predictions have been scored this cycle.

**My picks** also shows the current and best streak of exact predictions this
cycle. The browser derives them from the server's private scored results in
chronological order. A 10-point result extends the streak. A 3-point or
zero-point result resets it. Unplayed, pending and void picks have no effect.
The streak carries into the chase and resets with the next match.

| Badge | Requirement in this cycle |
| --- | --- |
| On target | One exact pick |
| Hat-trick | Three consecutive exact picks |
| Regular | Five scored picks |

Earned badges last through the cycle, including after a streak ends.
Badges, [emoji reactions and team votes](fan-votes.md) award no extra points.

`GET /api/matches/demo/leaderboard` is public. It accepts optional `limit`
(1–100, default 50) and `offset` (zero or higher, default 0). Ranks are one-based
and continue across pages. Only scored picks enter the standings, including
zero-point misses. The server orders fans by total points, then exact picks,
both descending. Ties go to the earlier last submission among scored picks,
then ascending user ID. The public response omits IDs and individual picks.

```json
{"match_id":"demo","cycle":4,"through_seq":821,"entries":[{"rank":1,"name":"Priya","points":13,"correct":1,"scored":2,"accuracy":50.0}]}
```

`GET /api/matches/demo/predictions/me` requires a Bearer token. The server
identifies the fan from the verified session and returns only their picks,
newest over first. Accuracy is the percentage of scored picks that earned
10 points, rounded to one decimal place. Without scored picks it is null.

```json
{"cycle":4,"points":3,"correct":0,"scored":1,"accuracy":0.0,"predictions":[{"innings":1,"over":2,"bucket":"11+","status":"pending","actual_runs":null,"points":null},{"innings":1,"over":1,"bucket":"6-10","status":"scored","actual_runs":4,"points":3}]}
```

Both reads default to the cycle of the latest committed ball, or 1 before play.
Pass `?cycle=4` to revisit a particular cycle. The next cycle becomes visible
with its first ball. Results never carry over. Success returns HTTP 200 with
no-store caching. Missing matches and future cycles return 404, invalid query
parameters return 422, and database failures return 503. Missing or expired
credentials on the private route return 401. Errors use the API's `detail` field.

The [live protocol](websocket-protocol.md) carries public snapshots only.
The signed-in prediction card and **My picks** share one private history
query. It restores a saved choice and refreshes after submissions and
settlement. Signing out removes the personal display.
The client keeps the access token in memory and excludes it from query keys.

## Verification

Use a seeded loopback PostgreSQL database named `krikbuzz_test` at migration
`0004` or later. Set `TEST_DATABASE_URL` to its connection URL. From `backend/`, run
`uv run --locked pytest tests/unit/test_prediction_scoring.py tests/integration/test_prediction_locking.py`.
The tests use mocked Supabase authentication and real PostgreSQL locks. They
cover concurrent submissions, illegal first deliveries, rollback, retries,
early endings, cycle rollover, ties, private history, live updates and reconnect.
The Playwright scorecard tests exercise the public and signed-in panels on
desktop and mobile with mocked responses. A separate local browser check used
a temporary fan, a real prediction submitted through the service and the running
simulator. The over finished on four runs and a 6–10 pick appeared automatically
with three points and 0% accuracy. The temporary records were removed afterward.
