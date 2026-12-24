# Asynchronous Commentary

Phase 4.2 generates one-line cricket commentary asynchronously from verified
ball records so live scoring and delivery fan-out never wait on an LLM.

## Flow

1. `app.simulator.coordinator.tick` persists each delivery and enqueues a
   `pending` row in `krikbuzz.ball_commentary` (Alembic revision `0007`) inside
   the same transaction with zero external network calls.
2. Run the standalone worker from `backend/` as a separate process:
   `uv run --locked python -m app.workers.commentary_worker`.
3. The worker claims one due job (or expired `processing` lease for crash
   recovery) using PostgreSQL `FOR UPDATE SKIP LOCKED`, commits the lease, reads
   verified player and team names plus delivery stats, closes the DB session, and
   then calls `app.ai.services.commentary.generate_commentary`.
4. AI output is checked for single-line formatting, length and numeric grounding:
   any number not present in the verified delivery facts raises
   `InvalidStructuredOutput`.
5. When a provider call fails, times out, hits rate limits, or fails grounding,
   the worker persists clearly labeled deterministic fallback text
   (`source: "fallback"`) and schedules bounded retries (honoring `Retry-After`
   up to 60 seconds, else exponential backoff capped at 60 seconds). After
   `max_job_attempts` (default `5`), the job stops at terminal `status: "fallback"`.
6. Once AI commentary succeeds, the row moves to `status: "complete"`,
   `source: "ai"`, and `pending_publish = true`. The worker publishes
   `[match_id, seq]` to Redis channel `krikbuzz:commentary:v1` and clears
   `pending_publish` only after publish succeeds.

## Reading and live updates

- `GET /api/matches/{match_id}/commentary?since=<seq>&limit=<n>` returns
  `{"commentary": [...]}` ordered by ball `seq` (`404` for unknown matches,
  `503` on database failure).
- Subscribe to `/ws?matchId=<id>&since=<seq>&commentary=1` (or pass
  `commentary: true` in Socket.IO `auth`) to receive separate `"type": "commentary"`
  frames referencing each ball's `seq`. Default `/ws` connections without
  `&commentary=1` continue to emit only `"type": "ball"` events.
- Commentary frames never advance the ball cursor and skip congested client
  queues (`qsize >= QUEUE_SIZE // 2`) so commentary bursts cannot delay scores.

## Backfill and recovery

When idle, the worker scans for balls missing a `ball_commentary` row and
enqueues them idempotently (`ON CONFLICT DO NOTHING`), recovering deliveries
recorded before revision `0007` was applied.
