# Release, rollback and recovery

## Release, in this order

The app calls the new functions, so **the database goes first**. If the app goes live first, assessments cannot be submitted.

1. Confirm that a recent Supabase backup exists.
2. Apply `20261229042628`, `20261229042718` and `20261229042728`. The app that is live now keeps working with them. **Done on 29 December 2026**, with the owner's approval to go ahead without a backup: the project is on the Supabase Free plan, which has no automatic backups. The live functions, access rules and indexes match the tested copy. Two sessions applied the same text at nearly the same time, so the production history lists each update twice (also as `20261229042709`, `20261229042809` and `20261229042822`). Running them twice changes nothing, but the Supabase CLI may report those three as missing from this folder.
3. Sign in as a test learner and submit an assessment with the live app.
4. Merge to `main` (**done on 29 December 2026**). This puts the website live and, if its secret is set, deploys `learnora-ai`. The Android app shows the website, so it needs no new version.
5. Submit an assessment, then another with the connection off, and reconnect. Each must appear once.
6. Optional: set `LEARNORA_AI_DAILY_TOKEN_LIMIT`.

The index steps lock their tables briefly. That is fine at today's size; with millions of rows, build indexes with `concurrently` instead.

## Rollback

1. Put the previous website version live.
2. Run [rollback-2026-12-28.sql](rollback-2026-12-28.sql). Tested locally: every function returned exactly to its old form, and the updates could be applied again.

Assessments still waiting on devices would be refused by the old server. The answers stay on the device with the reason, and can be submitted again from the assessment.

## When something fails

| Failure | What learners see | Recovery |
|---|---|---|
| Database or Supabase unavailable | Saved lessons work; finished work waits | Sends itself on return, every 5 minutes and on reconnecting |
| AI provider down | A plain message, allowance returned, or the second provider answers | None needed |
| Edge Functions down | Lessons and assessments work; AI, payments and live classes do not | Redeploy |
| PayFast notification fails | The payment shows as pending | PayFast sends it again; it is applied once |
| Data lost or damaged | - | Supabase backup. **A restore has never been rehearsed: do this before launch** |

## Alerts to set up (PROPOSED)

- Database CPU above 60% for 10 minutes, or connections above 70%.
- Any request over 2 seconds in `pg_stat_statements`.
- Refused submissions: `select count(*) from device_sync_events where event_type = 'assessment_submission' and status = 'rejected' and received_at > now() - interval '1 hour'`.
- AI use above 80% of the daily limit: `select * from ai_daily_totals order by day desc limit 1`.
- Any 5xx from `payfast-notify`.
