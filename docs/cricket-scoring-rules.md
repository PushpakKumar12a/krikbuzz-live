# Cricket scoring rules

The [domain types](../backend/app/modules/scoring/domain.py) and [scoring functions](../backend/app/modules/scoring/rules.py) implement the limited-overs demo. They use only Python's standard library. The simulator supplies outcomes and the engine scores them without clocks, randomness or network access.

## Scoring a match

Create each `Team` from its code and eleven distinct player IDs in batting order. Start the first innings with `start_innings(batting, bowling, overs_limit)`. Apply one `score_delivery(state, delivery)` call per event and keep its returned snapshot. The previous snapshot remains unchanged. Start the chase with `start_chase(first)` once the first innings ends.

For example, a six off a no-ball is `Delivery(bowler_id=12, bat_runs=6, extras=Extras(no_balls=1))`. It normally contributes seven runs, leaves the legal ball count unchanged and awards a free hit.

| Event | Team runs | Bowler charged | Legal balls | Balls faced |
| --- | --- | --- | --- | --- |
| Ordinary delivery | Bat runs | Bat runs | 1 | 1 |
| Bye or leg-bye | Extras | 0 | 1 | 1 |
| Wide | All wide runs, including the one-run penalty | All wide runs | 0 | 0 |
| No-ball | One penalty plus bat runs, byes or leg-byes | One penalty plus bat runs | 0 | 1 |

The input represents an umpire's final call. A wide cannot coexist with a no-ball. Bat runs, byes and leg-byes are mutually exclusive. No-balls leave a free hit pending until a legal ball arrives. The model supports run-outs on free hits and no-balls. An ordinary wide also allows stumping. These choices draw on [ICC T20 playing conditions, clauses 21 and 22](https://images.icc-cricket.com/image/upload/prd/rz8dfczzfiwa0pwzmcs3.pdf#page=36).

## Overs, ends and dismissals

The scorecard derives overs from integer legal balls using quotient and remainder by six. For example, 11 legal balls display as `1.5` and the next legal ball makes `2.0`. Decimal arithmetic would treat five balls as half an over.

The first delivery starts an over even when it is illegal. `last_over` keeps the one-based over number, bowler, legal balls, team runs, bowler charges and wickets. It stays available on the sixth legal ball and changes to the next over on the following delivery. A new bowler must start each over. The 20-over demo limits each bowler to four overs, following [ICC clause 13.9](https://images.icc-cricket.com/image/upload/prd/rz8dfczzfiwa0pwzmcs3.pdf#page=23).

Odd runs change ends after excluding automatic penalties. Bowled, caught, LBW and stumped dismiss the striker and credit the bowler. A run-out identifies either active batter by ID, credits completed runs and gives the bowler no wicket. The next batter takes the dismissed player's end. The engine swaps ends again at over completion, so a single on the sixth ball leaves the same striker facing the next over.

## Scorecards and results

The total is the sum of individual batting runs and extras. A maiden requires a completed over with zero runs charged to the bowler. The demo counts every non-wide delivery as a ball faced. Strike rate uses runs per 100 balls faced. Current rate and economy use runs per six legal balls. Rates with a zero denominator are unavailable. Only displayed rates are rounded.

The innings ends at ten wickets, the legal ball limit or a successful chase. The target is one more than the first total. During a chase, required rate is six times the remaining runs divided by legal balls left. It becomes unavailable after completion. The winning margin is wickets left for the chasing side or the difference in runs for the defending side. Equal totals at completion produce a tie.

The automatic penalty can win the chase before any additional runs or dismissal. Otherwise, stop on the winning completed run or credit the full winning boundary, following [MCC Laws 16 and 18](https://www.lords.org/getmedia/a4ef9f77-2a25-4f5b-a286-4601f08e6334/Laws-of-Cricket-2017-Code-4th-Edition-%282026%29_5.pdf). Use the returned `last_delivery` for replay because it reflects only the credited outcome.

## Scope and verification

The model treats four and six off the bat as boundaries. It omits all-run fours, overthrows, crossing on an incomplete run, penalty runs other than wides and no-balls, substitutions, interrupted overs, rain adjustments and super overs. Short test innings use the same six-ball rule without rescheduled-match bowling quotas.

The [simulator](simulator.md) assigns sequence numbers and saves the credited delivery and derived state in one PostgreSQL transaction. Replaying an ordered list requires applying each credited delivery exactly once.

Run `uv run --locked pytest -q tests/unit/test_scoring.py` from `backend/`. The [tests](../backend/tests/unit/test_scoring.py) include a full T20 replay with 160 deliveries and 120 legal balls.
