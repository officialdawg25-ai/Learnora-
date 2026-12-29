# Architecture and decisions

```mermaid
flowchart LR
  subgraph Device[Browser or Android app]
    UI[React app] --> Q[(IndexedDB: drafts, queue, saved courses)]
    SW[Service worker: app files only]
  end
  UI -->|website files| CF[Cloudflare]
  UI -->|sign-in, reads, functions| SB[Supabase API]
  Q -->|sync_submit, one id per event| SB
  SB --> PG[(Postgres with row-level security)]
  UI --> EF[Edge Functions]
  EF --> PG
  EF --> AI[AI provider] -.->|optional| AI2[Second provider]
  EF --> PF[PayFast]
  UI --> LK[LiveKit live classes]
```

The shape is unchanged. New: drafts and finished assessments in the device store, the optional second AI provider, and the daily AI total.

**Next step, only when needed (PROPOSED):** larger database, then a read replica for reports and catalogues, then moving old evidence to partitions. No sharding, message broker or separate cache is justified by the measurements.

## The five systems

| System | State |
|---|---|
| Caching | App files cached on the device and at Cloudflare. Database reads take 2 to 25 ms, so no cache server |
| Background work | The device queue. Marking runs inside the submission (about 6 ms). No server queue needed yet |
| Database indexes | 34 added, each for a screen or for deleting accounts |
| Reliable delivery | Every queued event has a device-made id, recorded once in `device_sync_events` or on the attempt. Payment events have their own |
| Scaling out | Website and Edge Functions hold no state. Postgres is the limit |

## ADR 1: submission ids and device drafts
- **Problem:** lost or doubled assessments on poor connections.
- **Why the old way was not enough:** the queue handled only lessons and practice, and nothing identified a repeated submission.
- **Decision:** extend the existing queue and `sync_submit`. The id is unique for each learner.
- **Alternatives:** saving drafts on the server would follow a learner between devices but needs a connection exactly when there is none. A separate queue table would duplicate `device_sync_events`.
- **Performance:** a whole-course hand-in went from 101 to 422 a second. **Cost:** none.
- **Complexity:** two columns and one function. **Migration risk:** low; the old call still works. **Rollback:** tested script.

## ADR 2: access rules that start from the person
- **Problem:** class, institution and live-class lists tested every row on the platform.
- **Decision:** look up the person's own ids once, still asking the existing rule functions, then use the index.
- **Alternatives:** filters in each screen would leave the rule slow for the next screen. Copying memberships into the sign-in token would keep access after someone is removed.
- **Performance:** live classes 1,595 to 24 ms. **Cost:** none. **Complexity:** two helper functions.
- **Migration risk:** medium, because it is access control; compared across roles before and after. **Rollback:** tested script.

## ADR 3: daily AI limit and second provider
- **Problem:** if every free learner used 15 questions a day, 1 million learners would cost about $700,000 a month.
- **Decision:** a daily total kept by the database and checked before each answer; a second provider if one is configured. Both are off by default.
- **Alternatives:** adding up the activity log for each question gets slower as the day goes on. The provider's own budget alert arrives after the money is spent.
- **Performance:** one small read for each question. The limit can be passed by the questions in progress at that moment. **Cost:** none until used.
- **Complexity:** low. **Migration risk:** low. **Rollback:** unset the settings.
