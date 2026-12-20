# Experience: UX architecture, portals and design system

This file covers sections 21, 22 and 23 of the blueprint.

## 21. UX architecture

### 21.1 Today (VERIFIED)

- **One React app.** Routes use the pattern `/<role>/<view>[/<tab>]`.
- **Lazy-loaded workspaces** serve five role portals and a public landing page.
- **December redesign.** `src/portal-refresh.css` adds:
  - `--lx-*` tokens: ink `#172433`, paper `#f6f6f2`, accent `#2f5d7c`;
  - Arial everywhere;
  - brick-stud stat tiles;
  - mobile tab scrolling.

### 21.2 Four age environments on one design language

All four environments share the tokens, components and navigation model. They differ in density, tone, type scale and AI freedom.

| Environment | Audience | Navigation | Tone | AI freedom |
|---|---|---|---|---|
| Young Learner | Grades R–7 | 4 big picture tiles: Learn, Practise, Read, My Stars | Warm, audio-first | Constrained helper with preset prompts |
| Secondary Learner | Grades 8–12 | Today · Learn · Practise · Exam prep · Me | Editorial, focused | Guided tutor; no answers in graded mode |
| Tertiary Learner | University and TVET | Modules · Workspace · Research · Plan | Academic | Full tutor, research, writing feedback |
| Adult and Professional | Lifelong learners | Goals · Courses · Skills · Credentials | Professional | Full tutor |

How the environment is chosen:
1. The profile's grade or level picks it.
2. A guardian can lock it for minors.
3. Adults can switch.

### 21.3 Core user journeys

Every screen in these journeys must have defined **loading, empty, error, offline, success and recovery** states. **Every button must perform the action its label promises.** One inert control was found in the audit (§4.6) and is scheduled for fixing.

| Journey | Key steps | Notes |
|---|---|---|
| Registration | Role → age check → minors: guardian flow (exists) → consent version accepted | Consent versions are BLOCKED until legal text exists |
| Onboarding | Language → grade or level → subjects → goal → offline pack suggestion | 4 screens at most; can be skipped |
| Diagnostic | "Let's find your starting point" → adaptive probe (§8.4), ≤ 12 items → results phrased as "what's next" | Wording never judges the learner |
| Profile creation | Generated from the diagnostic; shows *Demonstrated / Provisional / Not enough evidence* | — |
| Subject selection | Pick from the frameworks that have published content only | No empty subjects shown |
| Lesson discovery | Today card + "continue" + recommended recovery | — |
| AI tutoring | Ask → guided steps → quick check; the 5 signature controls are always visible | — |
| Assessment | Start → navigate → submit → feedback with misconceptions | — |
| Revision | Memory Forge queue; works offline | — |
| Exam prep | Readiness → sprint plan → simulator → review | — |
| Goal setting | Learner's own words → milestones | — |
| Progress review | Growth Intelligence: compares only with the learner's own past | — |
| Opportunity discovery | Verified records, filters, save, deadline reminders | — |

### 21.4 Mobile-first rules

- Lay out for a 360×640 viewport first.
- Touch targets are at least 44px.
- Keep the critical JavaScript for a first view under a budget to be set after measurement. Today the full `dist/assets` is about 1.6 MB.
- No hover-only actions.
- Tables become stacked cards below 760px.

## 22. Five portal specifications

**Shared conventions:**
- Permissions come from RLS and server functions, never from hiding UI elements alone.
- **Data** below lists the tables the portal reads. "+P" marks proposed objects.

### 22.1 Learner portal

- **Purpose:** personalised learning, the Intelligence Profile, adaptive teaching, PASS, the Laboratory, goals and opportunities.
- **Information architecture (Secondary):**
  - **Today:** next best activity, review due, live class.
  - **Learn:** subjects, topics, lessons.
  - **Practise:** adaptive sets, Memory Forge.
  - **Exam prep:** readiness, simulator, sprint plan.
  - **Lab:** tools.
  - **Me:** profile, goals, growth, opportunities, packs and data, settings.
- **Permissions:** a learner can access only their own rows. Educator-only content (answer keys) is never readable (VERIFIED pattern).
- **Screens and states:**
  - The Today card has an offline variant.
  - The profile shows certainty labels.
  - The simulator has a no-hint banner.
  - The pack manager shows sizes.
- **Data:**
  - enrolments, learning_progress, mastery, evidence, assessments, attempts, goals, learning_opportunities;
  - +P teaching_interventions, learner_misconceptions, offline_packs.
- **Responsive:**
  - bottom navigation below 760px;
  - left rail on desktop.
- **Acceptance:** see AC-L in §40.

### 22.2 Parent portal

- **Purpose:** progress, goals, appropriate intervention insights, exam schedules, guidance.
- **Information architecture:**
  - **Children:** switch between children.
  - **This week:** Coach Card.
  - **Progress:** mastery summary.
  - **Calendar:** exams and live classes; family calendar exists.
  - **Messages:** exists.
  - **Billing:** exists.
  - **Privacy:** exists.
- **Age-sensitive privacy (PROPOSED policy):**
  - **Under 13:** guardians see detailed progress.
  - **13–17:** guardians see summaries and alerts by default. Detailed views follow the learner's privacy preferences (`family_privacy_preferences` exists), except for safeguarding.
  - **18+:** only what the learner shares.
  - The age thresholds are subject to legal review (§26).
- **Data:** guardian_relationships, family_*, mastery summaries via a security-definer function (no raw evidence rows).
- **Acceptance:** AC-P.

### 22.3 Educator portal

- **Purpose:** class insights, intervention, assessment creation, lesson planning, curriculum mapping, AI-assisted teaching.
- **Information architecture:**
  - **Classes:** roster and insights.
  - **Interventions:** groups by missing prerequisite; Misconception Radar.
  - **Assess:** builder (exists) and the item bank.
  - **Plan:** lesson planner with the AI teacher mode.
  - **Curriculum:** map content to competencies.
  - **Live:** exists.
  - **Academy and billing:** exists.
- **Permissions:**
  - Class membership limits which learners an educator can see (VERIFIED pattern).
  - AI drafts are never published without the educator approving them.
- **Data:** class_memberships, learner_risk_overview, mastery aggregates, assessments, +P question_competencies, misconceptions.
- **Acceptance:** AC-E.

### 22.4 Institution portal

- **Purpose:** school-level performance, curriculum coverage, academic risk, educator collaboration, intervention planning.
- **Information architecture:**
  - **Overview:** coverage and risk aggregates.
  - **Classes and departments:** exists.
  - **Educators:** exists.
  - **Interventions:** institution plans.
  - **Integrations:** CSV roster first.
  - **Settings and verification:** exists.
- **Permissions:**
  - Aggregates only, with small-cell suppression. Groups under a threshold, e.g. fewer than 5 learners, are hidden.
  - Learner-level views are restricted to authorised roles inside that organisation.
- **Data:** organisations, institution_*, aggregate functions (+P).
- **Acceptance:** AC-I.

### 22.5 Admin portal

- **Purpose:** governance, content verification, curriculum management, AI monitoring, users, security, audit logs.
- **Information architecture:**
  - **Users and roles:** exists.
  - **Applications:** exists.
  - **Access and credit pools:** exists.
  - **Content review:** extends publication_reviews.
  - **Curriculum:** frameworks and versions.
  - **Opportunities curation:** two-person verification.
  - **AI monitoring:** usage exists; flagged outputs, evaluation results.
  - **Safeguarding:** exists.
  - **Audit:** exists.
- **Permissions:**
  - Platform admins only.
  - Sensitive actions are written to audit_events (VERIFIED pattern).
- **Acceptance:** AC-A.

## 23. Design system and typography

### 23.1 Pushing back on the font brief

The directive asks for Manrope and Source Serif 4, and Arial where institutional standards require it. The current portals use **Arial everywhere**.

**Recommendation: a hybrid.**
- **Institution and admin portals:** keep Arial (the existing standard).
- **Learner, parent and educator experiences:** use Manrope for UI and headings, and Source Serif 4 for long-form reading.

Both fonts are under the SIL Open Font License. **Self-host them in the build**, not from Google Fonts at runtime. That keeps offline mode working and avoids a third-party request.

**Data cost:** subset to Latin and limit weights:
- Manrope 400, 600 and 700 as a variable font;
- Source Serif 4 at 400 and 400-italic.

Measured sizes are to be confirmed. Arial stays as the fallback in the font stack.

### 23.2 Type scale (mobile → desktop, `clamp()`)

| Token | Use | Size | Line height |
|---|---|---|---|
| display | Landing headlines | 32 → 48px | 1.1 |
| h1 | Page title | 26 → 34px | 1.2 |
| h2 | Section | 21 → 26px | 1.25 |
| h3 | Card title | 18 → 20px | 1.3 |
| body | UI text | 16px (never below 16 on inputs, to avoid iOS zoom) | 1.5 |
| reading | Lesson prose (Source Serif 4) | 18 → 19px | 1.6, measure 60–72ch |
| small | Meta | 14px | 1.4 |
| micro | Labels | 12px minimum (the redesign floor of 11px rises to 12) | 1.3 |

- **Maths:** use MathML rendered with KaTeX or MathJax, at the same size as the surrounding text and with a 1.1× scale for display equations. Speech output goes through the screen-reader MathML support.
- **Accessibility:** the layout must survive 200% zoom, follow the OS font-scale setting on Android, and never truncate text that matters.

### 23.3 Colour and visual identity

Proposed tokens evolve the existing `--lx-*` set:

| Token | Hex | Use |
|---|---|---|
| `paper` | `#F8F6F1` (warm white) | Backgrounds |
| `ink` | `#172433` (deep ink, exists) | Text |
| `violet` | `#5B4B8A` (restrained violet) | Primary brand and action |
| `accent-teal` | `#2F5D7C` (exists) | Links, focus |
| `ochre` | `#B7791F` | Highlights and celebration (sparingly) |
| `success` / `warning` / `danger` | Each to be checked for AA contrast | Status, always with icon and text |

Mastery states use **both** colour and a text or icon label, never colour alone.

**Rules:**
- No gradients, neon, glassmorphism or heavy shadows (the current shadow is already subtle).
- Cards only where grouping helps.
- Editorial layouts with generous spacing.
- Motion is limited to state changes, and `prefers-reduced-motion` is respected.

**The Lego-style brick motif:**
- Keep the logo and splash (VERIFIED).
- Keep the stud tiles on learner surfaces.
- Remove them from institution and admin surfaces for a more sober tone.

### 23.4 Components to standardise

Build these in Phase 2 as a shared component set inside the existing codebase. Do not add a new UI library.

- **Interaction:** Button (primary, secondary, quiet, danger), Field, Select, Tabs (scrollable).
- **Display:** Card, StatTile, MasteryChip (state + confidence), EvidenceList, EmptyState, OfflineBanner, DataSizeBadge.
- **Learning:** Stepper (lessons), QuestionRenderer (types incl. maths), TimerBar (simulator), ChatTurn (tutor, with source tags).
- **Overlays:** Sheet (mobile), Toast.
