# Load Testing & Realtime Benchmark Results

Measured on **2026-12-25** using two local Uvicorn FastAPI instances (`127.0.0.1`), isolated local PostgreSQL 18.4 (`krikbuzz_test`), and live hosted Upstash Redis (`rediss://`, ephemeral isolated Pub/Sub channels).

## Measured Results (2 instances, 50 native WebSocket clients)

| Test | Clients | Deliveries | Reconnects | p50 | p95 | p99 | max | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `test_two_servers_fifty_clients` (5 balls × 50 clients, 25/server) | 50 | 250 / 250 | 0 | 182.8 ms | 807.9 ms | 808.3 ms | 808.5 ms | PASS (<= 1000 ms) |
| `test_fifty_clients_two_servers_with_random_reconnect_replay` (6 balls, 15 dropped after seq 3, reconnected to opposite server) | 50 | 270 live + 30 replayed (300 / 300 total) | 15 | 63.7 ms | 172.7 ms | 173.0 ms | 173.2 ms | PASS (0 gaps, 0 duplicates) |

> **Scope note:** In the first benchmark, `p95`/`p99`/`max` (~808 ms) reflect the cold initial publish/fan-out burst across all 50 clients; subsequent warm deliveries in the second run stayed well under 200 ms. These runs validate backend fan-out, Redis Pub/Sub cross-instance delivery, and replay ordering locally with live Upstash Redis. They do **not** measure public internet latency or Vercel Fluid Compute WSS scaling limits.

## Repeatable Commands

```bash
# Backend 2-instance + Redis Pub/Sub benchmarks (from backend/)
TEST_DATABASE_URL="postgresql://krikbuzz@127.0.0.1:55449/krikbuzz_test" \
TEST_REDIS_URL="$REDIS_URL" \
uv run pytest -v -s tests/integration/test_realtime.py -k test_two_servers_fifty_clients

TEST_DATABASE_URL="postgresql://krikbuzz@127.0.0.1:55449/krikbuzz_test" \
TEST_REDIS_URL="$REDIS_URL" \
uv run pytest -v -s tests/integration/test_load_reconnect.py
```

## Pending

- Optionally re-run a 50-client native WebSocket load check against the live deployed Vercel WSS URL while the `demo` simulator is actively generating deliveries.
