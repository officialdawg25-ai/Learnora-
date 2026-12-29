# Capacity and cost

Measured and estimated figures are kept apart.

## Measured

4 CPU cores shared with the load generator, Postgres 16 on the same machine, 100,000 made-up learners, 2 million pieces of learning evidence, 500,000 attempts. Production uses Postgres 17.

| Load | At once | Before | After |
|---|---|---|---|
| A course hands in the same 10-question test | 40 | 101 a second, 396 ms | 422 a second, 95 ms |
| Open the app and study (7 requests) | 16 | 123 a second, 130 ms | 235 a second, 68 ms |
| The same submissions sent repeatedly | 40 | counted again each time | 3,430 a second, none doubled |

Single requests, in ms: live classes 1,595 to 24; marking count 410 to 9; educator's classes 78 to 5; reviews due 25 to 13. The slowest left are the diagnostic topic list (122) and a 20,000-learner roster (96).

**BLOCKED:** Supabase itself, its API layer, long soak tests, and 10,000 or more real connections.

## Estimated database size

Assumptions to replace with real figures: 30% of monthly active users (MAU) study each day, 3 visits each; a visit costs 60 ms of CPU; the busiest moment is 6 times the average; the database stays at or under half load; one Supabase vCPU equals one core here.

| Scenario | Visits a second at peak | Cores, at half load | Supabase size |
|---|---|---|---|
| 10,000 MAU | 0.6 | under 1 | Small |
| 100,000 MAU | 6 | 1 | XL (4) for headroom |
| 1 million MAU | 63 | 8 | 2XL (8), one replica |
| 10 million registered (3 million MAU) | 188 | 23 | 8XL (32), one replica |

People online at once, one request every 30 seconds at 5 ms:

| Online at once | Cores, at half load | What it needs |
|---|---|---|
| 10,000 | 3 | XL |
| 50,000 | 17 | 8XL |
| 250,000 | 83 | 16XL (64) and replicas. Not shown to work |

**The peak that matters is handing in.** 250,000 learners submitting within 5 minutes is 833 a second, about 16 cores at half load. Stagger start times for a national test.

Storage was 24 KB for each learner in the made-up data: about 240 GB for 10 million. Several years of real use will be larger.

## Estimated monthly cost, US dollars

| | 10k MAU | 100k MAU | 1M MAU | 10M registered (3M MAU) |
|---|---|---|---|---|
| Supabase plan | 25 | 25 | 25 | 25 |
| Database, with replica from 1M | 15 | 200 | 820 | 3,740 |
| Active-user charge | 0 | 0 | 2,925 | 9,425 |
| API traffic (100 KB a visit) | 0 | 5 | 220 | 710 |
| AI (4 questions per MAU at $0.0016) | 65 | 640 | 6,400 | 19,200 |
| **Total, rounded** | **105** | **870** | **10,400** | **33,000** |

An AI question is assumed to be 1,500 tokens in and 500 out. Under-18s cannot use AI now, so its cost starts far lower.

Not included: extra disk, email, payment fees, a Team or Enterprise plan, staff, and live classes. A 45-minute live class with 30 people costs about $0.70 at LiveKit's $0.0005 a participant-minute, after the included minutes.

Prices checked 2026-12-28: [Supabase](https://supabase.com/pricing), [Supabase compute](https://supabase.com/docs/guides/platform/compute-and-disk), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/), [LiveKit](https://livekit.com/pricing).

## Repeat the measurement

On a throwaway local database, never production:

```bash
export PGHOST=127.0.0.1 PGUSER=postgres; createdb learnora
PGDATABASE=learnora supabase/tests/ci/replay_migrations.sh
psql -d learnora -v s=0.5 -f scripts/load/seed.sql          # 100,000 learners, about 2 minutes
scripts/load/pages.sh                                       # each screen's requests
pgbench -n -d learnora -f scripts/load/hand-in.sql -c 40 -j 4 -T 10
```
