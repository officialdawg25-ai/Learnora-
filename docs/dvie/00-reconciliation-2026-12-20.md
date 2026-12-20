# Repository ↔ live reconciliation — 20 December 2026

**Approved by the owner:** "reconcile the migrations and functions".
**Scope:** `supabase/migrations/`, `supabase/functions/`, `supabase/config.toml`.
**Live writes:** none. Everything was read from the live project (`supabase_migrations.schema_migrations` and deployed function sources) and written to the repository.

## Result

| Area | Before | After | Verification |
|---|---|---|---|
| Migrations | 75 files; 18 with wrong version numbers; 8 missing | 83 files, one per live ledger entry, same version and name | 70 byte-identical to the ledger SQL; 13 identical after removing whitespace and comments (script in the session log; method: lower-case, strip `--` comments, remove all whitespace, compare) |
| Edge Functions | 8 of 12 in repo; 4 with drift | All 12 present, matching deployed source | Byte-compared with the deployed files (`get_edge_function`) |
| `config.toml` | No entries for the 4 newer functions | Entries match the live `verify_jwt` settings | `livekit-webhook` and `subscription-notify` must stay `verify_jwt = false`, or webhook delivery fails after a redeploy |

### What the drift actually was

- **Migrations: no behaviour differences.** Every content difference was formatting, comments, optional `AS` keywords, or `integer` vs `bigint` for two local counters. The repository now carries the live text for those.
- The ledger contains `learner_discovery_role_gate` **twice** (`20261122151145` and `20261122151254`, identical SQL). Both files are present so the ledger and repository line up one-to-one.
- **Functions: the live code was the safer code in every case.**
  - `family-identity` (live): learner sign-in throttling (5 failures per 15 minutes per username) and a maximum of 10 learner accounts per parent.
  - `family-tuition-notify` (live): checks the PayFast `m_payment_id` against the stored reference.
  - `learnora-ai` v6 (live): Workers AI default, entitlement metering, practice and study-plan modes, explanation styles, academic-integrity instruction.
  - `payfast-notify` (live): refactor only.

## Correction to the 20 Dec audit

The audit said the 16 Dec migrations and four functions "exist on no branch". **That was wrong.** My clone only listed some remote branches. They are on `claude/stoic-clarke-ko83zo`, which is 28 commits ahead of staging, last committed 20 Dec 2026, and appears to be another active Claude session's branch.

That branch also already contains:
- the migration sync
- a PWA shell and Capacitor Android project with Android CI
- page routing with deep links
- e2e tests and a database replay CI
- a "Learnora 2.0 master blueprint"
- an **unapplied** migration `20261220120000_intelligence_foundation` (curriculum graph, objective → competency FK, misconceptions, diagnostics, curriculum import/review)

That migration overlaps heavily with the DVIE proposed schema.

## Alignment with `claude/stoic-clarke-ko83zo`

To keep a future merge conflict-free, every migration and function file that is equivalent on both branches uses **that branch's exact text**. Two differences remain on purpose:

1. `supabase/functions/payfast-notify/index.ts`: this branch has the live (deployed) version; the other branch has the older repository copy. They behave the same.
2. `supabase/config.toml`: this branch adds `verify_jwt` entries for `livekit-token`, `livekit-webhook`, `subscription-checkout` and `subscription-notify`. **The other branch lacks them,** so a CLI redeploy from that branch would enable JWT checks on the two webhooks and break them.

Not brought over: the unapplied `20261220120000_intelligence_foundation` migration, the Deno test files, and all frontend changes. Those belong to that branch's work in progress.

## Addendum — later on 20 December 2026

- The owner asked for `claude/stoic-clarke-ko83zo` to be merged into this branch. Done in merge `1a1252f`; the only conflict was `.gitignore` (union kept).
- That branch's intelligence foundation is now **applied in production** as `20261220012438_intelligence_foundation` (not `20261220120000`, and no longer unapplied). Ledger and repository now hold **84** migrations each: 70 byte-identical, 13 equivalent after removing whitespace and comments, and the intelligence foundation equivalent (the repository copy keeps its comments).
- Kept from this branch over the merged one: `config.toml` entries for `livekit-token`, `livekit-webhook`, `subscription-checkout` and `subscription-notify` (the merged branch had none, so a redeploy would have switched the two webhooks to `verify_jwt = true` and broken delivery), and the live `payfast-notify` source.
- The DVIE plan is re-based on the blueprint in [07-blueprint-alignment.md](./07-blueprint-alignment.md).
