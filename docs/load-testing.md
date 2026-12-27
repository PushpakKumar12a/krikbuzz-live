# Load Testing & Realtime Benchmark Results

## Live Production Benchmark (Vercel WSS, 2026-12-27)

Measured directly over the public internet against **`wss://krikbuzz-live-black.vercel.app/ws?matchId=demo`** while the always-live `demo` match was actively ticking (50 simultaneous native `WebSocket` clients; arrival spread measured first-client-to-last-client to avoid local-vs-server clock skew):

| Test | Clients | Window | Deliveries | Reconnects | Gaps / Dups / Order | p50 | p95 | p99 | max | Within 1 s |
| --- | ---: | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Steady-state live fan-out (0 drops) | 50 | `seq 37406..37410` | 250 / 250 | 0 | 0 / 0 / 0 | 229 ms | 511 ms | 639 ms | 639 ms | **250 / 250 (100%)** |
| Reconnect & ordered replay (15 dropped 600 ms after `seq 37392`) | 50 | `seq 37391..37395` | 250 / 250 | 15 / 15 | 0 / 0 / 0 | 206 ms | 2846 ms | 4394 ms | 4425 ms | 220 / 250 *(30 are delayed replays)* |

> **Scope note:** In the second run, `p95`/`p99`/`max` include the intentional 600 ms offline disconnect plus reconnect/replay latency for the 15 dropped clients; steady-state live fan-out delivered **250/250** balls within **639 ms** with zero errors.

## Local 2-Instance Benchmark (Upstash Redis Pub/Sub, 2026-12-25)

Measured using two local Uvicorn FastAPI instances (`127.0.0.1`), isolated local PostgreSQL 18.4 (`krikbuzz_test`), and live hosted Upstash Redis (`rediss://`, ephemeral isolated Pub/Sub channels).

| Test | Clients | Deliveries | Reconnects | p50 | p95 | p99 | max | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `test_two_servers_fifty_clients` (5 balls × 50 clients, 25/server) | 50 | 250 / 250 | 0 | 182.8 ms | 807.9 ms | 808.3 ms | 808.5 ms | PASS (<= 1000 ms) |
| `test_fifty_clients_two_servers_with_random_reconnect_replay` (6 balls, 15 dropped after seq 3, reconnected to opposite server) | 50 | 270 live + 30 replayed (300 / 300 total) | 15 | 63.7 ms | 172.7 ms | 173.0 ms | 173.2 ms | PASS (0 gaps, 0 duplicates) |

> **Scope note:** In the first local benchmark, `p95`/`p99`/`max` (~808 ms) reflect the cold initial publish/fan-out burst across all 50 clients; subsequent warm deliveries in the second run stayed well under 200 ms.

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
