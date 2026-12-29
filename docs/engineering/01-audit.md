# Learnora engineering audit, 28 December 2026

## Verdict: PRODUCTION READY WITH RESTRICTIONS

The three database updates in [04-operations.md](04-operations.md) were applied to production on 29 December 2026, and the matching app went live the same day. An assessment has not yet been handed in on the live site. Learnora is not shown to serve 10 million registered users: the largest measurement is 100,000 made-up learners on a 4-core local machine.

Restrictions:

1. **No live payments.** The payment functions accept sandbox notifications only.
2. **No AI for learners under 18.** It is refused until guardian consent is approved. The database also has no way to store that consent: `guardian_relationships` allows two consent scopes and the AI gateway asks for a third (`ai_tutor`). This is a legal decision first, so it is unchanged.
3. **The ChemLab attempt checker is new in production.** `chemlab-attempt` was deployed on 29 December 2026 and has not yet been tried with a real attempt.
4. **No rehearsed restore** of the production database, and no load test on Supabase itself.

Labels: VERIFIED (run or measured here), INFERRED (read in code), PROPOSED (not built), BLOCKED (needs access or approval).

## Found and fixed (VERIFIED locally)

| Problem | Effect | Now |
|---|---|---|
| Assessment answers lived only in the page | Closing the tab, or losing and regaining the connection, lost the work | Kept on the device from the first answer until the server confirms |
| A submission had no id | A retry after a dropped reply used a second attempt and could mark the work twice | One id for each submission. 27,420 competing sends of 800 submissions made exactly 800 attempts |
| Finished assessments could not wait offline | Submitting offline failed | Queued on the device and sent on reconnecting |
| Submitting locked the whole assessment | A class handing in together went one at a time: 101 a second | 422 a second |
| Attempt number came from a count | A gap in the numbers made the next submission fail | Follows the last number |
| Exam autosave restarted on every keystroke and ignored leaving the screen | Someone typing without a 20-second pause was never saved to the server | Every 20 seconds regardless, and on leaving or reconnecting |
| Practice answers were lost when a reply dropped | The learner had to answer again | Sent again under the same id, counted once |
| A backlog of long answers could exceed the server's 256 KB limit | The whole queue would stop for good | Sent in smaller batches |
| Live classes read every class on the platform | 1,595 ms with 100,000 classes, growing with the platform | 24 ms |
| The class list showed the oldest 50 | After 50 past classes, a learner stopped seeing the coming ones | Next 50 and last 30 |
| Educator marking count read every waiting submission | 410 ms | 9 ms, and counts only their own courses |
| Educators could not see the classes they teach (since 22 November) | Empty class list in the educator overview | Restored for active educators and assistants of that class |
| Plan limits worked out 14 times for each request | About 40% of the cost of opening the app | Once |
| 32 foreign keys without an index on growing tables | Deleting an account read whole tables (160 ms at this size) | 35 ms |
| No daily limit on the platform's AI bill | Cost bounded only per person | Optional daily limit |
| One AI provider | An outage stopped all AI | Optional second provider |
| The website sent no security headers | Could be framed by another site | Headers added |

## Already sound, kept

Row-level security on every public table, with deny-by-default for service tables. Answer keys never sent to learners. Exam deadlines and marking on the server. Payment notifications checked for signature, amount and merchant, and applied once. Per-person AI limits taken atomically and returned on failure. AI paused during timed exams. The AI prompt holds the learner's question and stated level, not their name or email. The service worker stores no account data.

## Security and privacy

- **Isolation (VERIFIED):** for 11 people of different roles, the institutions, live classes, reviews and entitlements each could read were identical before and after. The class list changed only for educators, by the repair above. `113_tenant_reads.sql` also proves access ends when a role is suspended or a class is left.
- **On the device:** answers, saved courses and the queue are kept in the browser, separated by account but not encrypted. On a shared phone, someone with technical skill could read them. PROPOSED: clear them on sign-out once everything has been sent.
- **Dependencies (VERIFIED):** `npm audit` reports none.
- **BLOCKED:** leaked-password protection is off and can only be turned on in the Supabase dashboard. This is not a legal POPIA review, which children's data needs.

## AI

Default is Llama 3.3 70B on Cloudflare Workers AI. A person's questions are limited by plan, by minute and by length; history is limited to 10 messages. Answer quality for each subject was not evaluated.

## ChemLab and PhysicsLab

Loaded only on opening a lab: 125.5 KB compressed for the 3D engine. The scene draws only when something changes, caps resolution on phones, and lowers it when frames are slow. Browser tests ran with software graphics. **Frame rate, heat and battery on real phones are BLOCKED**: no device here.

## Android

Capacitor app showing the live website, Android 6 and later, no background work, signed-in sessions excluded from backup. Not built or run on a device here; CI builds it.

## Offline

| Task | Without a connection |
|---|---|
| Read a saved course, complete lessons | Works, syncs later |
| Practice questions already loaded | Works, marked later |
| Assessment already open | Works, sent later (new) |
| Timed exam already open | Answers kept on the device. The server deadline still applies |
| Open a new assessment or exam, AI, live classes | Needs a connection |

If a learner clears the browser's data before reconnecting, unsent work is gone. No web app can prevent that.

## Outstanding

- The first download is 124.9 KB against a 125 KB budget: the next addition must be moved to load later.
- Course rosters return every learner in one reply, and Supabase stops at 1,000 rows by default, so a larger course shows a cut-off list. PROPOSED: pages.
- The exam path is tested for correctness, not for load.
- Alerts are not set up. See [04-operations.md](04-operations.md).
