# Deliverables 13, 14, 15, 16 — Cost analysis, security and privacy, phased roadmap, acceptance criteria and testing

> **Re-based 20 Dec 2026.** Read [07-blueprint-alignment.md](./07-blueprint-alignment.md) first: it overrides this document where they disagree (schema reuse of the live intelligence foundation, Grade 10–11 Maths pilot widgets, delivery inside the blueprint phases).

## 1. AI and infrastructure cost analysis (Deliverable 13)

### 1.1 Why the architecture is cheap by design

| Visual path | Marginal cost per view | Notes |
|---|---|---|
| Template visual / simulation (deterministic) | **≈ R0** compute. Static bytes from CDN, cached on device | This is the default path for most requests |
| Cached visual resource (spec reuse via `content_hash`) | ≈ R0 | The same spec serves every learner |
| AI parameterisation (LLM returns `{template_key, params, explanation}`) | One LLM call, about 1–2k tokens | Only when no authored instance fits. Metered through `consume_entitlement` |
| AI explanation text (existing tutor) | One LLM call | Already metered (`ai.tutor.message`) |
| AI illustration (image model) | Per-image fee | **Admin-only, generated once, reviewed, cached.** Never per learner |
| AI video | High | **Not planned** |

### 1.2 Cost model (fill in with current vendor prices before deciding)

```
monthly_cost ≈ CDN/static (≈ free tier on Pages)
             + storage: media_GB × storage_price (R2 or Supabase)
             + LLM: active_learners × ai_visual_calls_per_learner × tokens_per_call × price_per_token
             + images: reviewed_illustrations_created × price_per_image   (one-off, not per learner)
             + Supabase: plan + DB size + egress (telemetry adds ~0.5 KB/event)
```

**Telemetry sizing (assumption):** 30 events per learner-day × 0.5 KB × 10,000 daily active learners ≈ 150 MB/day raw, before partition drop. That is manageable on the current Supabase plan, but it should be reviewed against the plan's DB size limit before launch.

**Revenue context (VERIFIED in live `subscription_plans`):** `learner_plus_monthly` R59 and `learner_pro_monthly` R119. The free plan already allows 10 tutor messages per day. Keeping visuals deterministic means a free learner using visuals heavily costs the platform close to nothing, which preserves unit economics without paywalling understanding.

### 1.3 Vendors

| Option | Status | Recommendation |
|---|---|---|
| Cloudflare Workers AI (LLM) | Already the deployed default | Use for AI parameterisation. Choose the model per task (small model for JSON param filling, larger for explanations). **Verify current per-neuron pricing and free daily allocation before enabling** |
| Cloudflare R2 | BLOCKED (not provisioned) | Recommended for media because it has no egress fees. **Needs owner approval; it is a paid service beyond the free tier** |
| Supabase Storage | Existing | Interim media store with signed URLs |
| Image generation API (any vendor) | Not configured | Defer. If needed, use Workers AI image models on the existing account, admin-only |
| Mafs / KaTeX / Three.js | Open source (MIT) | Free. Confirm licence and version at adoption |

**No new paid service is introduced by Phases 0–4.**

## 2. Security and privacy assessment (Deliverable 14)

| Risk | Control |
|---|---|
| Learner telemetry is personal information of minors (POPIA, including special protection of children's information) | Consent-gated (same approved-consent check as the AI tutor). Data minimisation (no free text). Retention limit. Purpose limitation documented. Information Officer sign-off. Isolated staging before real minors |
| Cross-learner data exposure | RLS: own-row reads; educator aggregates only via `private.is_class_staff()`; guardian summaries via `private.guardian_has_scope()`. Adversarial tests across anonymous, cross-learner, cross-class and revoked-membership cases (aligned with the existing architecture test rule) |
| Forged telemetry or mastery inflation | Inserts only via a validating RPC. `learner_id` comes from `auth.uid()`. Mastery is computed server-side from server-marked checks only. Client interaction never yields evidence |
| AI prompt injection via retrieved curriculum text | Existing "untrusted reference" prompt rule, **plus** structural defence: AI output is limited to a JSON schema of template keys and numeric params, then verified. Free-form SVG or HTML from a model is never rendered |
| XSS via authored content | Markdown sanitised (allow-list). KaTeX with `trust:false`. Visual specs are data, rendered only by kit components. No `dangerouslySetInnerHTML` from user content |
| Copyright infringement (DBE material, images) | Licence status gates on every official resource (Deliverable 8). Provenance badges. Takedown/withdraw workflow with audit |
| Misrepresentation ("official" claims) | DB constraint plus trigger on `official_source`. Templates cannot be official. UI badges come from data, not authoring text |
| Exam integrity | Memo text is column-revoked and revealed post-attempt via RPC. The AI's existing integrity instruction is retained. Practice is labelled non-official |
| Supply chain (new libraries) | Pin versions. Keep the `npm audit` gate. Prefer zero-dependency kit code. Review licences |
| Availability on poor networks | Offline-first design. Server-authoritative reconciliation |

## 3. Phased implementation roadmap (Deliverable 15)

> **Superseded.** The table below is the original DVIE-only roadmap, kept for the record. The roadmap that applies is in [07 §4](./07-blueprint-alignment.md): DVIE work is delivered inside blueprint Phases 0, 2, 3 and 4. "Equation balance" and the quadratic transformer replace Newton's First Law as the first widgets.

Every phase ends with VERIFIED / PARTIAL / BLOCKED reporting and owner sign-off. Estimates assume one full-stack engineer plus part-time subject specialists.

| Phase | Scope | Exit criteria | Needs approval |
|---|---|---|---|
| **0. Platform hygiene** (≈1–2 wks) | Commit remote-only migrations and functions; align migration versions; add Vitest + Playwright + axe; route-based code splitting; bundle-budget CI check | Repo ledger == remote ledger; CI runs tests; initial JS ≤120 kB gzip | Yes: migration file renames, function source commits |
| **1. Visual foundation** (≈3–4 wks) | Visual Kit (SVG primitives, ScenePlayer, a11y describe, fallback host); lesson `blocks` format, backward compatible; LearningPlayer block renderer; **two sims: `sim.newton1.cart`, `sim.algebra.balance`**, code-registered (no DB registry yet); "Show me visually", step, animate, interact controls for those two | Model tests pass (invariants §3.2 of D2); keyboard/screen-reader journeys pass; works at 360 px and on a T1 device profile; fallback reviewed | Specialist review of the two sims |
| **2. Curriculum spine + library** (≈3–4 wks) | Apply the approved subset of `proposed-schema.sql`; admin Resource Library (link-only until licences are cleared); concept/misconception admin; visual review workflow; objective → competency FK in CourseBuilder | RLS tests pass; review workflow is atomic and audited; no official content stored without `cleared` | Yes: DB migration; DBE permission request sent |
| **3. Simulation catalogue** (≈6–8 wks, parallelisable) | Circuits, waves, functions, geometry, statistics, atom builder, equation balancer, cell explorer, photosynthesis; new assessment item types (`fbd_construct`, `diagram_label`, `graph_point`, `sim_predict`) with server-side marking | Each template: model tests, linter, a11y, fallback, specialist approval | Specialist reviews |
| **4. Pedagogy engine + telemetry** (≈3–4 wks) | Representation ladder; checks; support-level fading; consent-gated telemetry RPC; learner-facing "my progress toward unaided"; educator aggregates | Ladder decisions are logged and explainable; telemetry RLS tests pass; no telemetry from minors without consent | Yes: privacy/consent review |
| **5. AI integration** (≈2–3 wks) | `learnora-visual` function: AI param-filling with JSON schema + Verifier; tutor receives lesson/concept context; replace the ASCII `visual` style with the real visual path; `visual.ai_parameterise` entitlement | 100% of AI outputs pass the Verifier or fall back; injection test suite passes; cost per call measured | Yes: AI provider configuration and spend |
| **6. Learnora PASS** (≈4–6 wks, gated by licences) | Exam question bank, timed mocks, mark-loss tagging, targeted drills, fading | Memo protection tests; S0 mocks without visuals; licence-gated content only | Yes: DBE permission + legal review |
| **7. Offline + Android** (≈3–4 wks) | PWA manifest and service worker; lesson download; background sync; TWA/Capacitor wrapper if required; selective 3D | Airplane-mode journeys; sync reconciliation tests; reference-device performance | Store accounts if wrapping |
| **8. Effectiveness studies** (ongoing) | Controlled comparisons; retention scheduler; reporting | Pre-registered analysis; ethics approval | Yes: ethics |

## 4. Acceptance criteria and testing strategy (Deliverable 16)

### 4.1 Definition of done for any visual template

1. `model.ts` is pure and covered by invariant/property tests (§3.2 of Deliverable 2). Coverage ≥95% of model lines.
2. Every control changes the model: there is an automated test per control that asserts a state change. **No decorative controls.**
3. Every displayed quantity has SI units. Labels come from i18n keys.
4. `describe()` output is tested for key states. axe-core reports 0 serious or critical issues.
5. Fallback exists, renders at T0 and passes the same specialist checklist.
6. Bundle size ≤ `manifest.bundle_kb`. Interaction latency p75 <100 ms on the T1 emulation profile (4× CPU throttle).
7. Visual regression snapshots at 360, 768 and 1280 px, light theme, 200% text.
8. Reduced-motion snapshot is the stepped fallback.
9. Specialist review recorded, with the cited CAPS reference and `alignment_status = specialist_verified`.
10. Provenance badge and assumptions are visible.

### 4.2 Feature acceptance (examples)

- **"Show me visually"** appears only when an approved template exists, and opens the correct concept for the current lesson (tested with fixture lessons mapped to two concepts). On a concept with no template it does not appear, and a coverage gap is recorded when the learner asks the tutor.
- **Newton 1 sim:** in frictionless mode, after the push, the v–t graph is horizontal (slope |a| < 1e-9). In realistic mode it decelerates at μk·g and stops without reversing. At rest, N = w drawn with equal length.
- **Equation balance:** a one-side operation is impossible through the UI and the API. The solution set is invariant across every step.
- **Fading:** after two consecutive unaided correct answers, support level drops by one. One failure raises it by one only.
- **Evidence integrity:** viewing or interacting with visuals creates no `learner_competency_evidence` rows (database test).
- **Offline:** a downloaded lesson with a sim works in airplane mode. Progress syncs exactly once on reconnect.
- **Official provenance:** inserting a `visual_resources` row with `official_source` and an uncleared licence fails (database test).

### 4.3 Test layers

| Layer | Tooling | Runs |
|---|---|---|
| Model maths | Vitest (+ fast-check for property tests) | Every push |
| Components | Vitest + Testing Library | Every push |
| E2E and mobile viewports | Playwright (Chromium, Pixel/low-end emulation), `--trace off` by default | PR + nightly |
| Accessibility | axe-core in Playwright; manual TalkBack/NVDA per release | PR + release |
| Visual regression | Playwright screenshots | PR |
| Database / RLS | pgTAP or the existing `supabase/tests/security_invariants.sql` extended, run against a disposable local Supabase | PR (local stack) |
| Performance | Bundle budget check in CI; Lighthouse CI on preview deploys | PR |
| Pedagogy | Specialist review checklist; pilot usability sessions; later controlled studies | Per template / per phase |

### 4.4 Reporting format (per feature, as required by the brief)

`Feature · Built · Tests run (with output link) · Visual inspection (screenshots) · Mobile (device/profile) · Interactions verified · Performance (kB, p75) · Accessibility (axe + manual) · Integration (tables/functions touched) · Status: VERIFIED | PARTIAL | BLOCKED (reason)`
