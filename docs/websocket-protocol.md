# Live ball delivery

## Public connections

Use `ws://127.0.0.1:8000/ws?matchId=demo&since=42` locally. On Vercel use `wss://<domain>/ws?matchId=demo&since=42`. No token is required. Browser origins must exactly match `CORS_ORIGINS`. Non-browser clients can omit Origin. The gateway limits each client host to 120 upgrade attempts per ten-second window per instance across both paths.

The match ID is 1–64 ASCII letters, digits, underscores or hyphens. The decimal cursor defaults to zero. Supply the last sequence successfully applied. Invalid parameters, unknown matches, cursors ahead of the latest delivery and untrusted origins are rejected before upgrade.

Each native text frame contains one JSON ball, identical to one object in `GET /api/matches/demo/balls?since=42`. The following example omits most fields.

```json
{"type":"ball","match_id":"demo","seq":43,"cycle":1,"innings":1,"over":7,"runs":1,"score":{"runs":53,"wickets":2,"overs":"6.5"}}
```

Sequence numbers increase by one within the match across innings and cycles. A connection at the current cursor waits for a new delivery. The transport handles protocol ping/pong. Browsers may send the literal text `ping` at most once per second to receive `{"type":"pong"}`. Other inbound messages close the read-only feed with code 1008. A slow send, database failure or full live buffer can cause a retryable 1013 close. Reconnect using the last successfully applied sequence.

For the optional Socket.IO transport use path `/api/socket.io/`, WebSocket transport only, with `auth: {matchId: "demo", since: 42}`. Handle the `ball` event and invoke its acknowledgement callback after applying each event. The gateway allows one outstanding event per client and disconnects after ten seconds without acknowledgement. Engine.IO heartbeats use a 20-second interval and a ten-second timeout.

## Optional reactions and polls

Use `&fans=1` on the ball connection or `fans: true` in Socket.IO auth.
Each [fan vote snapshot](fan-votes.md) replaces the totals for one match
cycle, innings and over. Acknowledge the Socket.IO `fans` event. These
snapshots never advance the delivery cursor. Leave this option off chat.

## Optional leaderboard updates

Fan chat uses [a separate connection and cursor](chat.md) with `feed=chat`.
Keep the leaderboard option on the ball connection.

Append `&leaderboard=1` to the native connection URL, or set
`leaderboard: true` in Socket.IO auth and acknowledge the `leaderboard` event
like a ball. Default subscriptions retain their ball-only contract.

```json
{"type":"leaderboard","version":1,"match_id":"demo","cycle":4,"through_seq":821,"entries":[{"rank":1,"name":"Priya","points":13,"correct":1,"scored":2,"accuracy":50.0}]}
```

The initial snapshot follows replay. The room refreshes after committed over
and innings boundaries and when a new cycle starts. One asynchronous task per
watched room reads the [top 50](predictions.md) from PostgreSQL. The existing
delivery outbox and Redis notices wake each instance. No private picks travel
on the public connection. A failed aggregate retries independently of balls.

Each snapshot replaces the previous ranking. Intermediate snapshots may be
combined during catch-up. Ignore older or duplicate `through_seq` values and
display only the current match and cycle. This watermark bounds the included
settlements and never advances the ball cursor. Reconnect using the last applied
ball. The client can also retrieve the public leaderboard over HTTP if a live
snapshot is missing.

## What happens to a ball

1. Revision 0003 adds a pending publication flag to the ball itself and a partial index. Previously stored balls remain replayable. Every new ball enters the outbox in the same transaction as the scorecard.
2. The simulator and admin route publish only after commit. Redis channel `krikbuzz:balls:v1` carries a JSON pair `[matchId, lastCommittedSequence]`. One notice covers all earlier pending balls for that match. The publisher clears flags only through the announced sequence after Redis accepts the publish. No transaction stays open during Redis I/O.
3. The simulator retries pending rows on subsequent iterations, including after restart. The publication budget is 1.5 seconds per pass. Concurrent publishing or a crash before acknowledgement can repeat a notice. Redis delivery to individual clients is never assumed.
4. Each active API instance opens one subscription. Each active match shares one reader that loads new events in sequence from PostgreSQL. It wakes on notification and checks again after 600 ms of silence. A disconnected subscriber retries with jitter and exponential backoff up to ten seconds. Without Redis the shared reader continues and outbox flags remain pending.
5. Each viewer gets a bounded live queue before the database snapshot. The gateway replays through the snapshot in pages of 128, discards duplicates and drains live deliveries in order. A gap closes the feed. A full 32-event queue drops only that consumer. Native sends have a five-second deadline. Empty rooms and idle subscriptions are released.

## Match Centre recovery

Open `/matches/demo` while the match is live. The Match Centre uses one native connection. On the dashboard, the featured live fixture uses a single connection shared by the score strip and featured panel. Scheduled fixtures keep their normal Upcoming badge and the existing match-list refresh detects the transition to live.

- The first subscription starts one delivery behind the latest known sequence, floored at zero. Each delivery includes the complete current score. This avoids downloading earlier match cycles. A full reload starts a fresh snapshot.
- Redux keeps the active match ID, the last applied delivery and connection status in memory. When a connection drops, the panel labels the retained score and reconnects from that delivery. Changing matches clears the previous score. Leaving the page closes the connection and cancels pending repairs and timers.
- The client validates frames and ignores duplicates. On a gap, it holds up to 64 distinct later deliveries and requests `GET /api/matches/{id}/balls?since=<cursor>`. It applies only consecutive sequences and drains buffered deliveries as their predecessors arrive. A newer match-list sequence can also trigger a repair. An incomplete repair, invalid frame or overflow forces a new subscription from the last applied delivery.
- A 12-second connection deadline and 10-second heartbeat detect failed connections. After 25 seconds without a valid frame, the client reconnects. Retries use a randomized delay between half and all of a doubling interval starting at 500 ms and capped at 30 seconds. The browser pauses retries offline and resumes when connectivity returns.
- Standalone Next development on port 3000 connects directly to FastAPI on port 8000 for WebSockets. Set `NEXT_PUBLIC_API_URL` to the API origin for a separate backend. The default production build uses the page origin with secure WebSockets on HTTPS.

## Scorecard and delivery history

The public endpoint `GET /api/matches/{id}/scorecard?cycle=2` returns `teams` with player IDs and names in batting order, and `balls` for just that cycle in increasing sequence order. The cycle is a positive integer taken from a verified ball on the live stream. Missing or invalid cycle parameters return 422. An unknown or empty match cycle returns 404. Database unavailability returns 503. Successful responses use `Cache-Control: no-store`. The mandatory cursor-based history endpoint continues to span cycles.

The first delivery identifies which cycle to load. The client keeps incoming deliveries while the initial request is in flight. It applies the snapshot only through the current socket cursor, appends any newer deliveries already held locally, and ignores responses for a previous cycle. Subsequent deliveries update the current innings incrementally. Both innings remain selectable during a chase. A new match cycle clears the old scorecard and the delivery history.

The score, overs, wickets, current rate, target, required rate and result come directly from the simulator. The frontend totals the credited events for each player using the [scoring conventions](cricket-scoring-rules.md). The striker before each delivery receives the credited bat runs. The optional `next_striker_id` and `next_non_striker_id` fields identify who is still batting after a delivery. Older events without those fields can still be displayed. An asterisk identifies the next striker when known. The delivery feed uses the attempted ball number, so a wide or no-ball can repeat a number. The scoreboard always uses completed legal balls.

Run `bun test src` and `bun run test:e2e` from `frontend/`. The desktop and mobile browser checks cover server closure, offline recovery, overlapping history and live frames, and failed repairs. For a manual check, open the live match, put the browser offline for several deliveries, and inspect the next WebSocket request and received sequences. In an isolated local run, Chrome went offline after sequence 19 and resumed with `since=19`. The next five frames contained 20 through 24 exactly once. This used a local Next.js production build, FastAPI, the simulator and PostgreSQL with the shared database reader. Hosted reconnection remains unverified.

## Local checks

Run from `backend/` after migrating and seeding a loopback database named `krikbuzz_test`. Set `TEST_DATABASE_URL` for database tests and explicitly set `TEST_REDIS_URL` to enable the two-instance check. The check uses a random Redis channel and a temporary match. It never flushes Redis. Use the existing Upstash TLS URI or a local Redis instance.

```powershell
uv run --locked pytest -qs tests/integration/test_realtime.py tests/unit/test_match_rooms.py
```

Two independent FastAPI/Uvicorn servers ran on separate loopback ports in one Python process with local PostgreSQL and hosted Upstash. Each served 25 native clients. Five deliveries generated 250 expected receptions. The repair timer was extended to 60 seconds to ensure a missed notification would fail the four-second receive timeout. Latency runs from the database statement timestamp to receipt and JSON decoding on the same host.

| Run | Delivered | p50 | p95 | p99 | Maximum |
| --- | --- | --- | --- | --- | --- |
| Initial | 250/250 | 138.6 ms | 195.7 ms | 196.2 ms | 196.3 ms |
| Full suite | 250/250 | 172.5 ms | 525.8 ms | 526.2 ms | 526.3 ms |
| Phase 2.5 | 250/250 | 76.4 ms | 162.1 ms | 162.5 ms | 162.6 ms |
| Phase 3.2, ball-only clients | 250/250 | 70.6 ms | 114.5 ms | 114.7 ms | 114.7 ms |

These short local measurements do not establish deployed latency, long-term throughput or cold-start performance. Repeat the 50-client check against the hosted URL and reconnect across the function duration boundary before evaluation.
