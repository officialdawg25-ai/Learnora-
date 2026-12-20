# Platform: database, infrastructure, safety, offline, operations, diagrams

This file covers sections 24, 26, 27, 32, 38 and 39 of the blueprint.

## 24. Database and infrastructure architecture

### 24.1 Keep, change, add

| Area | Decision | Why |
|---|---|---|
| Frontend | **Keep** React and Vite. Add an i18n layer, a shared component set, and an IndexedDB data layer for offline. | It works, and CI covers it. |
| Mobile | **Keep** Capacitor. Add plugins for Filesystem (packs), Local Notifications, Network status, and secure storage. Push notifications come later. | The app shares code with the web app. Expo would duplicate it (see §4.8). |
| Backend | **Keep** Supabase: Postgres, Auth, Storage and Edge Functions. | It is already the single source of truth. |
| Database | **Extend** with additive migrations (see §24.2). Enable `vector` (pgvector). | This avoids duplicating tables. |
| Media | **Add** object storage for packs and audio. Choose between Supabase Storage and Cloudflare R2 (compared below). | No learning-media bucket exists today. |
| Video | Use LiveKit for live sessions, which already exists. For recorded video, defer Cloudflare Stream until a real need is shown; prefer audio plus slides in low-data contexts. | Cost and data. |
| AI | Keep the Workers AI provider in `learnora-ai`. Add the routing, validators and evaluation set described in §10 and §25. | The abstraction is already in one function. |
| Hosting | **Decision D3 (BLOCKED).** The web app needs a production static host. Cloudflare Pages fits the Cloudflare direction. | The Worker that exists is only a placeholder. |
| Notifications | Add a `notify` Edge Function that fans `user_notifications` out to email (provider TBD), Android push via FCM (later), and local reminders. | Missing today (TD7). |
| Analytics | First-party event table with no third-party trackers for minors. Learning analytics come from the evidence tables. | Privacy. |
| Monitoring | Supabase logs and advisors, Edge Function error rates, CI. Add uptime checks and a status page later. | — |
| Disaster recovery | Supabase backups; the plan's PITR (point-in-time recovery) tier is to be confirmed by the owner. Every migration is in git and replayable in CI. Packs can be rebuilt from source. | — |

**Media storage options:**

| Option | Strengths | Weaknesses | Verdict |
|---|---|---|---|
| Supabase Storage | Same auth and RLS, already used (3 private buckets) | Egress counts against the Supabase plan | **Recommended for the pilot** |
| Cloudflare R2 | No egress fees, CDN-friendly | Separate auth, needs signed URLs, a second system | Revisit when pack traffic justifies it |

### 24.2 Proposed objects (all additive; marked **P**)

Every proposed table follows the same rules:

- `id uuid default gen_random_uuid()`, plus `created_at`
- RLS enabled
- Policies call `private.*` helper functions
- Writes happen through SECURITY DEFINER functions with a service-role guard, which is the existing pattern

| Table (P) | Key columns and constraints | Indexes | Access (RLS) |
|---|---|---|---|
| `misconceptions` | `competency_id` FK → competencies; `title`, `description`, `diagnostic_hint`; `review_status` check (draft, reviewed); `reviewed_by` FK profiles | (`competency_id`) | Read: published to all authenticated users. Write: admins and verified educators via function. |
| `question_competencies` | `question_id` FK, `competency_id` FK, `weight numeric check (weight > 0 and weight <= 1)`, PK on both ids | (`competency_id`) | Same visibility as the parent question |
| `question_misconceptions` | `question_id` FK, `answer_pattern jsonb`, `misconception_id` FK | (`question_id`) | Educator or admin only (it can reveal answers) |
| `competency_equivalences` | `from_competency_id`, `to_competency_id`, `relation` check (same, split, merged, partial) | Both ids | Read: all. Write: admin. |
| `learner_misconceptions` | `learner_id` FK profiles, `misconception_id`, `first_seen`, `last_seen`, `resolved_at`, `evidence_ids uuid[]` | (`learner_id`, `resolved_at`) | Learner reads their own. Guardians and educators read through functions under the privacy rules. |
| `teaching_interventions` | `learner_id`, `competency_id`, `mode` text check (12 modes), `outcome` check (passed_check, failed_check, abandoned), `ai_activity_id` FK nullable | (`learner_id`, `competency_id`) | Learner reads their own. Insert through a function. |
| `exam_papers` | `authority`, `qualification`, `subject_code`, `year`, `session`, `paper_no`, `source_url not null`, `rights_status` check (link_only, licensed, original), `verified_at`, `verified_by` | (`subject_code`, `year`) | Read: authenticated users. Write: admin. |
| `exam_paper_items` | `paper_id` FK, `question_ref`, `marks int check (marks > 0)`, `difficulty`, `assessment_question_id` FK nullable | (`paper_id`) | Same as the paper |
| `offline_packs` | `framework_id`, `competency_ids uuid[]`, `language_code`, `version`, `bytes`, `sha256`, `storage_path`, `published_at` | (`framework_id`, `language_code`) | Read: entitled users. Write: admin and the build job. |
| `device_sync_batches` | `learner_id`, `device_id_hash`, `received_at`, `client_created_at`, `payload_hash`, `status` | (`learner_id`, `received_at`) | Insert by the owning learner through a function. Admin reads. |
| `glossary_terms` | `term_en`, `language_code`, `term_local`, `subject`, `grade_band`, `reviewer_id`, `reviewed_at`, `source` | (`language_code`, `subject`) | Read: all. Write: reviewers. |

**Existing tables gain columns:**

| Table | Proposed columns |
|---|---|
| `learning_objectives` | `competency_id` FK, backfilled from `competency_code` (TD3) |
| `learner_competency_mastery` | `retention_strength`, `last_retrieved_at`, `independence_ratio` |
| `learner_competency_evidence` | `evidence_type` gains `diagnostic`, `explanation`, `transfer`, `retrieval`, `simulation`; new `question_id`, `assisted boolean`, `source_device_batch_id` |
| `knowledge_sources` | `curriculum_ref`, `reviewer_id`, `reviewed_at`, `licence`, `rights_status` |
| `knowledge_chunks` | `embedding vector(…)`, with dimension per the chosen model, and an HNSW index |
| `learning_opportunities` | `opportunity_type` gains `programme` (Academic Bridge, §19) |

### 24.3 Changes that could affect existing users, data, auth or infrastructure

This is the list the directive asks for.

| Change | Who or what it affects | Mitigation |
|---|---|---|
| Widening the `evidence_type` check constraint | Existing evidence rows (0 today) | Additive only. Existing values stay valid. |
| `learning_objectives.competency_id` backfill | Content mappings (0 rows today) | Keep `competency_code` and add a validation view |
| Enabling pgvector | Database extensions | Standard Supabase extension, no data change. Roll back by dropping the column and the extension. |
| Mastery evaluator v2 | Mastery states, which may change for existing learners (0 learners with evidence today) | Version it in `evaluator_version` and re-evaluate in a job. Keep v1 output for comparison. |
| Age-based parent visibility | Parents' current views | Ships only after legal review, with notice to families |
| New fonts and design tokens | All users' UI | Ship behind a flag and run visual regression tests |
| New storage bucket for packs | Storage costs | Private bucket with signed URLs |
| Notification delivery | Users' inboxes and devices | Opt-in, with per-type preferences |
| Hosting decision (D3) | Production URL and domain | Owner decision. DNS change needs a planned cutover. |
| Leaked-password protection on | Sign-ups using breached passwords | Clear error message. This is a security improvement. |

## 26. Child safety and privacy

**Status.** No documented legal review exists. **Learnora must not claim POPIA compliance, or compliance with any child-protection law, until a qualified South African legal and technical review is documented.** This section is a *compliance plan*, not legal advice.

- **POPIA planning items (for counsel to confirm):**
  - lawful basis and consent;
  - processing of children's personal information, which requires a competent person's consent;
  - the Information Officer's registration and duties;
  - purpose limitation;
  - data-subject rights (access, correction, deletion);
  - security safeguards;
  - operator agreements with processors (Supabase, Cloudflare, LiveKit, PayFast, the email provider);
  - cross-border transfer: the Supabase project is in **eu-west-1**, so data is transferred outside South Africa;
  - breach notification.
- **Data minimisation:**
  - AI receives no names, emails or IDs. Learners are referenced by grade, language and competency only.
  - Voice and images are processed and then deleted by default.
  - Analytics stay first-party and are aggregated.
- **Age-appropriate design:**
  - Young-learner mode: no open chat with other users, constrained AI, no public profiles.
  - Communities stay off for under-13s by default.
  - No targeted advertising.
- **Parental controls:** guardian-managed accounts (these exist), time and feature limits (proposed), and approval for live classes.
- **Safe communication:**
  - Educator-to-learner messaging only in contexts visible to the class or guardian (family messages exist).
  - No private adult-to-minor channels outside those contexts.
  - Live classes record attendance (exists). Recording is off by default.
- **Moderation and reporting:**
  - A report button on every post, message and AI answer.
  - A moderation queue.
  - Safeguarding cases with escalation (these exist).
  - A verified list of help resources, maintained by admins. **Each number must be verified with the organisation before it is published; none are listed here.**
- **Vetting:** educators who teach minors live need identity verification (`educator_verification_*` exists) and agreement to a code of conduct. Background-check requirements are for counsel.
- **Retention:** define how long each data class is kept, with deletion jobs. Learner accounts can be exported and deleted.

## 27. Offline-first engineering

### 27.1 What works offline (target)

| Loop | Offline behaviour |
|---|---|
| Read a lesson | From a downloaded pack: text, images, audio |
| Practise | Items in the pack. Answer keys for *practice* items ship encrypted per pack. Summative keys never leave the server. |
| Memory Forge | Local scheduler. The queue persists. |
| Exam simulator | Runs locally. Answers are queued. **Marks are provisional until the server re-marks them.** |
| Progress | Local evidence queue, shown as "pending sync" |
| AI tutor | Not available offline. Cached explanations for pack items are shown instead, with an honest "connect to ask a new question" message. |
| Reminders | Local notifications (Capacitor Local Notifications) |

### 27.2 Storage and packs

- **Pack format:** a versioned archive containing a manifest (competencies, items, lessons, media list), compressed text (JSON with gzip or brotli), WebP images, and Opus audio. A `sha256` hash is checked after download. Packs can be resumed, using HTTP range requests.
- **On the device:**
  - IndexedDB, wrapped by a small data layer (e.g. Dexie), holds structured data and the queue.
  - Capacitor Filesystem holds media.
  - The service worker stays responsible for the app shell only.

### 27.3 Sync and conflicts

- **Event-sourced uploads.** The client never overwrites server state. It uploads append-only **events**: attempt submitted, retrieval result, lesson completed. Each event carries:
  - a client UUID (idempotency key)
  - the device time
  - the pack version
- **The server is authoritative.**
  1. A `sync_submit` SECURITY DEFINER function validates ownership and entitlement.
  2. It re-marks answers against the server keys.
  3. It writes the evidence rows.
  4. It returns the corrected state.
  5. Duplicate UUIDs are ignored.
- **Conflicts.**
  - Evidence is append-only, so there are no write conflicts.
  - Settings use last-writer-wins with server time.
  - If a pack version is stale, the server marks against the version the learner actually saw, then flags the content for refresh.
- **Clock skew:** device time is stored but never trusted for deadlines. Server receipt time governs.
- **Abuse:** submitting events for another learner is impossible (the session token decides the owner). Implausible timing patterns are flagged, not auto-punished.

### 27.4 Shared devices

- Profiles are stored per learner, each encrypted with a key derived from that learner's PIN through Android secure storage.
- Switching profiles clears the in-memory state.
- Queued events are tied to the learner who created them, and upload only when that learner's session is active.

## 32. Deployment and operations

- **Environments (decision D5):**
  - **local/CI:** a disposable Postgres replay. This exists and is free.
  - **preview:** a Supabase branch per Stage Two phase, if the owner's plan allows; otherwise CI only.
  - **production:** project `gkloowmlfxfrwcxggnzl`.

  Production writes for testing stop. The one accidental example is disclosed in §4.5 (S3).
- **Release flow:**
  1. Work on the feature branch with CI green on all 5 jobs.
  2. The owner reviews.
  3. Apply migrations to production with `apply_migration`, then rename the repo file to the timestamp in the ledger.
  4. Deploy Edge Functions.
  5. Deploy the web app (after D3).
  6. Publish the Android build: preview APK (exists), then a signed release AAB for Play.
- **Secrets:**
  - Provider keys live only in Edge Function secrets or the CI secret store.
  - The client gets only the publishable key (VERIFIED).
  - The signing keystore is held by the owner.
- **Rollback:**
  - Every migration has a written down-script in its PR description.
  - Edge Functions are redeployed from git at an earlier commit.
  - Web and APK roll back by redeploying the previous build.
- **Monitoring:**
  - Supabase advisors weekly.
  - Edge Function error rate and latency.
  - AI cost per day against budget (the admin panel exists).
  - Sync failure rate.
  - Crash reporting on Android: provider to be chosen, privacy-reviewed.
- **Incident response:** a severity scale, owner contact, a safeguarding incident path, and breach-notification steps from §26.
- **Runbooks** (already exist): [provider-configuration.md](../operations/provider-configuration.md) and [platform-admin-bootstrap.md](../operations/platform-admin-bootstrap.md). Extend them for packs, hubs and notifications.

## 38. Architecture diagrams

### 38.1 Target system context

```mermaid
flowchart TB
  subgraph Devices
    A1["Android app (Capacitor)<br/>IndexedDB + packs + local reminders"]
    A2["Web/PWA"]
  end
  HUB["Hub Sync Box (local Wi-Fi)"]
  subgraph Supabase
    AU[Auth]
    PG[("Postgres + pgvector<br/>RLS everywhere")]
    ST[("Storage: packs, audio, private uploads")]
    subgraph EF["Edge Functions"]
      AI["learnora-ai (orchestrator)"]
      SY["sync-submit (P)"]
      NO["notify (P)"]
      PK["pack-build (P)"]
      PAY["payments/subscriptions (exist)"]
      LKF["livekit-token/webhook (exist)"]
    end
  end
  CF["Cloudflare Workers AI<br/>(chat, small, vision, embeddings)"]
  LK["LiveKit Cloud"]
  PF["PayFast"]
  HOST["Static web host (D3)"]
  A1 & A2 --> AU & PG & EF
  A1 <--> HUB
  HUB --> ST & SY
  AI --> CF
  AI --> PG
  PK --> ST
  LKF --> LK
  PAY --> PF
  HOST --> A2
```

### 38.2 AI request sequence

```mermaid
sequenceDiagram
  participant L as Learner app
  participant O as learnora-ai (orchestrator)
  participant D as Postgres
  participant M as Workers AI
  participant V as Validators (CAS, citations)
  L->>O: question + mode + competency context
  O->>D: consume_entitlement(feature)
  D-->>O: allowed / source (allowance, bank, pool)
  O->>D: minimal profile slice + hybrid retrieval (FTS + vector)
  O->>M: routed model call (tier by task)
  M-->>O: draft
  O->>V: validate maths / citations / curriculum claims
  V-->>O: pass / flag
  O->>D: log ai_activity (model, sources, validator, cost)
  O-->>L: response with source tags, or "not sure" + escalate
  Note over O,D: on failure: release_entitlement_usage (exists)
```

### 38.3 Offline sync sequence

```mermaid
sequenceDiagram
  participant P as Phone (offline)
  participant Q as Local queue
  participant S as sync_submit (server)
  participant D as Postgres
  P->>Q: append events (uuid, pack_version, answers)
  Note over P,Q: later, online & charging or user taps Sync
  Q->>S: batch of events
  S->>D: verify owner + entitlement, dedupe uuids
  S->>D: re-mark against server keys, insert evidence
  S->>D: run mastery evaluator
  S-->>Q: accepted ids + corrected marks + new mastery
  Q-->>P: clear accepted, show corrections
```

## 39. ERDs

### 39.1 Existing core

See [§4.3](02-system-audit.md#43-database-relationship-map-existing-objects-only).

### 39.2 Proposed intelligence extension

Objects marked (P) are proposed; all others exist.

```mermaid
erDiagram
  competency_frameworks ||--o{ competencies : "E"
  competencies ||--o{ competency_prerequisites : "E"
  competencies ||--o{ misconceptions : "P"
  competencies ||--o{ competency_equivalences : "P from/to"
  assessment_questions ||--o{ question_competencies : "P"
  competencies ||--o{ question_competencies : "P"
  assessment_questions ||--o{ question_misconceptions : "P"
  misconceptions ||--o{ question_misconceptions : "P"
  profiles ||--o{ learner_competency_evidence : "E (+ new types, question_id)"
  profiles ||--o{ learner_competency_mastery : "E (+ retention fields)"
  profiles ||--o{ learner_misconceptions : "P"
  misconceptions ||--o{ learner_misconceptions : "P"
  profiles ||--o{ teaching_interventions : "P"
  competencies ||--o{ teaching_interventions : "P"
  ai_activity ||--o{ teaching_interventions : "E→P"
  learning_objectives }o--|| competencies : "E code → P FK"
```

### 39.3 Proposed PASS, offline and language extension

```mermaid
erDiagram
  exam_papers ||--o{ exam_paper_items : "P"
  exam_paper_items }o--o| assessment_questions : "P → E"
  competency_frameworks ||--o{ offline_packs : "P"
  profiles ||--o{ device_sync_batches : "P"
  device_sync_batches ||--o{ learner_competency_evidence : "P → E"
  glossary_terms }o--|| profiles : "P reviewer"
  knowledge_sources ||--o{ knowledge_chunks : "E (+ embedding)"
  learning_opportunities }o--o{ learner_opportunity_saves : "E (+ programme type)"
```
