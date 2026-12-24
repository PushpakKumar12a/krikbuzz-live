# Reactions and team polls

Open a live Match Centre to see reactions to the current over and the percentage
of voters backing each team. Anyone can watch. Each signed-in account gets one
emoji per over and one team vote per match cycle. Choices are final. Voting opens
on the first ball and closes when there is a result. The first delivery of a
new over, including a wide or no-ball, starts a new set of reactions. The poll
continues through both innings. A new demo cycle resets both.

## Send a choice

Apply Alembic revision `0006` before enabling this feature. Send a Bearer token
to `POST /api/matches/{match_id}/fan-votes`. Use the cycle, innings and over of
the most recent delivery on screen. An emoji request looks like this.

```json
{"cycle":3,"innings":1,"over":2,"choice":"fire"}
```

The four choices are `fire`, `clap`, `wow` and `heart`. To support a side,
send only the cycle and `home` or `away`, using the fixture order even if the
batting side has changed.

```json
{"cycle":3,"choice":"away"}
```

An accepted choice returns HTTP 200 and the submitted fields.
Missing or expired authentication returns 401. An unknown match returns 404
on submission. Duplicate, closed and stale choices return 409. Invalid fields
return 422 and a database failure returns 503. After uncertain delivery, read
`GET /api/matches/{match_id}/fan-votes/me?cycle=3` with the same Bearer token.
It returns an array of that account's choices, empty if none were found.

## Live totals

Subscribe to `/ws?matchId=demo&since=7&fans=1` for public totals alongside
balls. Reconnecting subscribers get a snapshot of the current totals.
The following example shows two team votes and one reaction.

```json
{"type":"fans","version":1,"match_id":"demo","cycle":3,"innings":1,"over":2,"counts":{"home":1,"away":1,"fire":1,"clap":0,"wow":0,"heart":0}}
```

Replace previous counts, discard stale positions and only display a snapshot
matching the current delivery. A temporary read failure sends a `fans` frame
with `unavailable: true` in place of the position and counts. Ball replay
continues independently.

The API locks the match row for shared reading and checks the latest ball
before recording the vote. The PostgreSQL primary key covers match, cycle,
innings, over and user. Team votes use innings and over zero internally.
A check constraint restricts each position to its allowed choices.

After commit, the local room wakes and Redis publishes `[match_id,"fans"]`
on the ball channel. No user identifiers or individual choices are published.
One task per watched room combines bursts, refreshes on over changes and
checks PostgreSQL after five seconds without a notice. The task skips
congested client queues and retries the latest totals on the next refresh.
A missed notification can delay the display without losing a committed vote.

## Verification

Use a migrated, seeded loopback database named `krikbuzz_test` for
`TEST_DATABASE_URL`. Set `TEST_REDIS_URL` for the two-instance test with
a random channel. From `backend/` run
`uv run --locked pytest tests/integration/test_realtime.py -k fan_votes`.
From `frontend/` run `bun test ./src` and
`bun run test:e2e engagement scorecard` for the browser flows.
