# Learnora 2.0: Master Product & Innovation Blueprint

**Stage One deliverable: research, audit and blueprint.** Written 20 December 2026 on branch `claude/stoic-clarke-ko83zo` (HEAD `d13b0e6`).

This blueprint changes no production code, database object, Edge Function or infrastructure setting. Everything in it is for review. Stage Two (controlled implementation) starts only once the owner explicitly authorises named phases.

## How to read this blueprint

| File | Sections |
|---|---|
| This file | 1 Executive strategy · 2 Vision and mission · status legend |
| [01-market-and-competition.md](01-market-and-competition.md) | 3 Market and competitive research · 5 Differentiation · 29 Competitive positioning matrix |
| [02-system-audit.md](02-system-audit.md) | 4 Existing system audit (architecture map, feature inventory, DB relationship map, tech-debt register, security assessment, UX/accessibility assessment, preservation register, evolution strategy) |
| [03-feature-catalogue.md](03-feature-catalogue.md) | 6 Feature catalogue · 11 Learnora PASS · 12 Learning Laboratory · 20 Future and Opportunity Network |
| [04-learning-intelligence.md](04-learning-intelligence.md) | 7 Learning Intelligence architecture · 8 Learner knowledge graph · 9 Adaptive teaching · 10 Specialist AI agent architecture · 25 AI governance and academic trust |
| [05-frameworks-and-reach.md](05-frameworks-and-reach.md) | 13 Rural-first strategy · 14 Multilingual · 15 Primary · 16 Secondary · 17 Tertiary · 18 Lifelong · 19 Academic Bridge |
| [06-experience.md](06-experience.md) | 21 UX architecture · 22 Five portal specifications · 23 Design system and typography |
| [07-platform.md](07-platform.md) | 24 DB and infrastructure · 26 Child safety and privacy · 27 Offline-first engineering · 32 Deployment and operations · 38 Architecture diagrams · 39 ERDs |
| [08-commercial-and-impact.md](08-commercial-and-impact.md) | 28 Commercial model · 33 Educational impact measurement · 35 Cost and sustainability |
| [09-delivery.md](09-delivery.md) | 30 Roadmap (Phases 0–7) · 31 QA strategy · 34 Risk register · 36 PRD · 37 Backlog · 40 Acceptance criteria |

Each section can be read on its own. Where one section depends on another, it links to it.

## Status and priority legend

**Evidence status** (used for every feature and claim):

| Label | Meaning |
|---|---|
| **VERIFIED** | Exists, and I checked it in this repository, the live Supabase project or CI. |
| **PARTIAL** | Exists, but incomplete, unconfigured or untested end to end. |
| **BROKEN** | Exists but does not work as intended. |
| **MISSING** | Expected or referenced, but absent. |
| **INFERRED** | Probably true from indirect evidence; not confirmed. |
| **PROPOSED** | New in this blueprint; does not exist. |
| **BLOCKED** | Cannot proceed without an outside decision, credential, licence or partner. |

**Priority:** **P0** is needed for a safe, honest pilot. **P1** is the core 2.0 value. **P2** is a strong differentiator after the core works. **P3** is exploratory or long term.

## What I could and could not inspect

| Inspected directly | Not inspected (access limit) |
|---|---|
| Full repository (`src/`, `supabase/`, `android/`, `e2e/`, CI, `docs/`) | Cloudflare Pages projects, DNS records and Stream: the available Cloudflare tools list only Workers, R2, KV, D1 and Hyperdrive |
| Live Supabase project `gkloowmlfxfrwcxggnzl`: tables, RLS, functions, migrations ledger, Edge Function list, row counts, advisors | Any production domain or hosting outside Supabase and GitHub |
| Cloudflare Workers list (one Worker, `learnora`, which is a "Hello world" placeholder) and R2 buckets (none for Learnora) | Real Android devices: the APK was built and inspected, not installed on a phone |
| GitHub Actions results for every commit on this branch | Provider dashboards (Cloudflare AI usage, LiveKit, PayFast): secrets are not configured, so none were exercised |
| Public web sources for the competitor research (cited inline) | Any learner, school or district data: none exists in the system |

---

## 1. Executive strategy

**Where Learnora is today (VERIFIED).** Learnora is a working multi-role platform shell with a strong, security-first backend:
- 97 Supabase tables, all with row-level security, and 83 migrations replayed in CI.
- 12 Edge Functions covering AI, payments, subscriptions, family identity, live video and admin.
- An entitlement and credit engine enforced on the server.
- Five role portals (learner, parent, educator, institution, platform admin).
- A Capacitor Android build published by CI.

It has **no educational content**: 0 curricula, 0 courses, 0 assessments, 0 knowledge sources. Its AI, video and payment providers have **no credentials configured**. The real product risk is not missing features. It is an empty library and untested providers.

**Strategic thesis.** Learnora 2.0 should become *the learning companion that keeps working when the network, the money or the language does not*. It should be built for South African learners first, starting with a rural pilot in Limpopo, and should:
1. **Teach, not answer.** Use a tutor that guides step by step and grounds itself in curriculum-aligned sources Learnora is licensed to use. Free study modes from OpenAI (ChatGPT Study Mode) and Google (Gemini Guided Learning) now set the baseline, so a generic tutor is no longer a differentiator (see §3).
2. **Know the learner over time.** Extend the existing competency graph and mastery evidence model (VERIFIED in schema) into a per-learner knowledge graph that explains *why* it recommends something.
3. **Work offline and in home languages.** Downloadable lesson packs, practice that syncs later, and tutoring and interface support in English, Sepedi, Xitsonga and isiZulu. Each language ships only after native-speaker review.
4. **Join up the adults.** Parents, educators and institutions see the same evidence with the right privacy limits. This is already Learnora's structural strength (family identity, guardian links, institution operations).
5. **Stay affordable and honest.** Keep the margin-positive pricing already in place, the credit bank, the community pool and Learnora Access grants. Never guarantee results, invent admissions data or fabricate outcomes.

**The five decisions this blueprint asks the owner to make:**

| # | Decision | Recommendation |
|---|---|---|
| D1 | Content strategy: where the first curriculum content comes from | License or partner for open, CAPS-aligned material (e.g. open textbooks under CC-BY), plus educator-authored items. Treat DBE past papers as link-out or permission-cleared only (see §26, risk R3). **BLOCKED on the owner's choice.** |
| D2 | Mobile direction | Keep **Capacitor** (VERIFIED, working). The directive assumes an Expo/React Native app; none exists. Rewriting would duplicate the client and add no learner value (see §4.8). |
| D3 | Hosting for the web app | Choose Cloudflare Pages *or* another static host. The `learnora` Worker is a placeholder, and no production web host was visible to me. **BLOCKED on the owner's account access.** |
| D4 | Pilot partner | A named Limpopo school, NGO or community hub for the Giyani pilot. I will not invent one. **BLOCKED.** |
| D5 | Staging isolation | Today staging and production share one database. Recommend a free, disposable Supabase branch or local CI database for every Stage Two phase (see §32). |

**The critical path (detail in §30):**
The directive's phase names are kept, with two changes:

- **Phase 0:** Audit and readiness. The audit is done. Readiness means configuring providers, consent versions, leaked-password protection, signing keys and staging isolation.
- **Phase 1:** Intelligence foundation (licensed content, curriculum graph, diagnostics, Foundation Recovery).
- **Phase 2:** Adaptive learning, **plus a rural minimum pulled forward**: offline packs, data saver and one home language in Beta. Phases 0, 1 and 2 together form the smallest viable release for the Giyani pilot.
- **Phase 3:** Learnora PASS.
- **Phase 4:** Learning Laboratory.
- **Phase 5:** Rural-first infrastructure (hubs, shared devices, full multilingual support).
- **Phase 6:** Academic pathways.
- **Phase 7:** Institutional expansion.

## 2. Vision and mission

**Vision.** Every learner in South Africa, starting where connectivity and money are scarcest, has a patient, private, curriculum-aware learning companion that helps them understand, not just pass, and that connects them to verified next steps.

**Mission.** Build tools that:
- **teach** by guiding reasoning, not handing over answers;
- **remember** what each learner has shown they can do, with evidence they and their guardians can see;
- **reach** learners offline, on low-cost Android phones and in their home languages;
- **include** the adults around the learner (parents, educators, institutions) with clear consent and privacy limits;
- **stay honest:** no guaranteed results, no invented requirements, no fabricated statistics.

**Principles that bind every later section:**
1. **Evidence over labels.** Learnora describes what a learner has demonstrated and what to try next. It never fixes a learner into a "type" (no permanent visual/auditory/kinaesthetic labelling) and never uses words such as slow, dull or incapable.
2. **Extend, don't duplicate.** One auth system, one learner profile, one payment and entitlement system, one database. New capability extends existing tables wherever possible (see §4.7).
3. **Server-side truth.** Entitlements, payments, grades and mastery are decided on the server. The client only displays them.
4. **Minimum data to AI.** AI providers get the least learner information the task needs: no names, no IDs, no contact details.
5. **Verified or not shown.** Opportunities, bursaries and admission information appear only with a source URL and a verification date (the schema already requires this: `learning_opportunities.source_url`, `verified_at`).
6. **Offline is a first-class state,** not an error.
