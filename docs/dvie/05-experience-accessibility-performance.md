# Deliverables 10, 11, 12 + Part 4 and Part 12 — Learner UX, accessibility, rural-first performance, the pedagogy engine and effectiveness measurement

> **Re-based 20 Dec 2026.** Read [07-blueprint-alignment.md](./07-blueprint-alignment.md) first: it overrides this document where they disagree (schema reuse of the live intelligence foundation, Grade 10–11 Maths pilot widgets, delivery inside the blueprint phases).

## 1. Learner UX and interaction design (Deliverable 10)

### 1.1 Layout: the visual sits inside the explanation

On mobile (from 360 px wide) the lesson is one column:

```
┌─────────────────────────────┐
│ Newton's First Law · Gr 11  │  ← objective chip (tap: official reference)
│ Text block (markdown+KaTeX) │
│ ┌─────────────────────────┐ │
│ │  VISUAL (16:10, full-w) │ │  ← scene stepper ● ● ○ ○ ○
│ │  [arrows, labels]       │ │
│ └─────────────────────────┘ │
│ What you're seeing: …       │  ← live caption from describe()
│ [◀][❚❚][▶] scrub ────○───   │
│ Mass 2 kg ──○── Push 10 N   │  ← controls only on interactive scenes
│ Model: no air resistance ⓘ  │  ← assumptions + provenance badge
│ Predict: after the push… ○○○│  ← inline check
└─────────────────────────────┘
```

On desktop (≥1024 px) the visual becomes a sticky right pane next to the text, and the stepper syncs with paragraph scroll.

### 1.2 Teaching controls (Part 4 of the brief)

These appear as a compact chip row under each concept block. Every chip maps to a real engine action. A chip is **hidden, not disabled-and-fake**, when the action is unavailable for that concept.

| Control | Engine action | Available when |
|---|---|---|
| **Show me visually** | Selector picks the best approved template for the concept and the learner's ladder step | Concept has ≥1 approved template |
| Explain from zero | Walks the prerequisite graph to the first unmastered prerequisite; shows its visual + text | Prerequisites mapped |
| Show me step by step | Opens the template in stepper mode (C), one scene per tap | Template has ≥2 scenes |
| Animate this concept | Plays the scene timeline | `causal_dynamic` templates |
| Let me interact with it | Opens interactive mode (D) with controls | Template has interactive mode |
| Give me a real-world example | Mode E asset or worked context problem | Reviewed E asset exists, else text example from the tutor |
| Compare the two concepts | Mode H, using the concept's `contrastive` neighbour | Contrast pair defined |
| Show me where I went wrong | Replays the learner's last answer against the model and highlights the divergent step, arrow or box | Last attempt was a model-markable item |
| Test whether I understand | Serves an unaided check item (S0) | Check items exist |

### 1.3 Design rules

- No stock photography. No decorative AI art. No ambient animation.
- Diagrams use the existing ink/navy palette, plus **three semantic colours only**: force/cause, motion/result and highlight. Each also has a shape or pattern cue.
- Typography: the existing type scale. KaTeX for every quantity (**F**<sub>net</sub>, m·s⁻²). SI units always shown.
- Motion: purposeful only. Transitions ≤200 ms. Simulations never autoplay; the learner presses play.
- Age bands:
  - Foundation/Intermediate: larger targets, fewer simultaneous labels, audio narration on by default
  - Senior/FET: full notation
  - Tertiary: denser panels, exportable data

## 2. Accessibility specification (Deliverable 11)

Target: **WCAG 2.2 AA** for all DVIE surfaces.

| Requirement | Implementation | Test |
|---|---|---|
| Text alternative | Every visual has `<title>`/`<desc>`. Simulations expose a live region fed by `describe(state)` (e.g. "Net force 0 newtons. Velocity constant at 3.0 metres per second.") | axe-core + manual screen reader (TalkBack, NVDA) |
| Keyboard / switch | Every control is reachable and operable. Arrow keys adjust sliders by step, Shift+arrow by a larger step. Diagram objects are focusable for inspection | Playwright keyboard-only journeys |
| Non-drag alternatives | Every drag interaction (labels, tiles, arrows) has a tap-to-select + tap-to-place alternative (WCAG 2.5.7) | Manual |
| Colour | Contrast ≥4.5:1 for text, ≥3:1 for graphical objects. Meaning never carried by colour alone | Automated contrast check on theme tokens |
| Reduced motion | `prefers-reduced-motion` or a user setting replaces animation with the stepped fallback. The model still runs; the view jumps between key frames | Visual regression with emulation |
| Text size | Labels scale with root font size up to 200% without overlap (label collision avoidance in the kit) | Playwright at 200% zoom |
| Audio | Optional narration from the same script as the captions (TTS or recorded). Captions are always shown | Manual |
| Language | Visual labels come from i18n keys, so a template is translated once. Initial languages: English and Afrikaans, then isiZulu/isiXhosa, prioritised by usage. **Subject terminology needs specialist translation review** | Translation review checklist |
| Cognitive load | Scene stepper, focus mode and a "hide extra labels" toggle | Usability sessions |

## 3. The pedagogy engine (Part 4)

### 3.1 No fixed learning styles

The engine **does not store or infer "visual / auditory / kinaesthetic learner" labels.** Research does not support matching instruction to self-reported styles. It decides per concept and per moment from evidence: correctness, prediction accuracy, explanation quality (educator- or rubric-rated), transfer and retention.

### 3.2 The representation ladder (per learner × concept)

```
R1 written explanation (+ worked example)
  ↓ check fails
R2 static labelled visual (B)                  — same check, new item
  ↓ fails
R3 interactive model (D) with predict-observe  — prediction logged
  ↓ fails
R4 real-world anchor (E) / contrast (H) targeting the detected misconception
  ↓ then always
R5 unaided practice (S0)                       — the real test
```

- Success at any step jumps to R5. A visual's job is to get the learner to unaided success, not to be watched.
- After R4 fails, the learner is flagged for **human educator support** (if enrolled in a class) or a prerequisite route. The engine does not loop visuals forever.
- The ladder's starting rung comes from the concept's evidence prior (§5), not from the learner's past preferences.

### 3.3 Knowing whether understanding improved

Each rung ends with a **check item that does not depend on the visual** (different surface features from the visual's scenario). Only these unaided checks, transfer items and delayed retrieval count toward `learner_competency_evidence`. Watching, interacting and replaying never count.

## 4. Rural-first performance architecture (Deliverable 12)

### 4.1 Budgets (enforced in CI)

| Asset | Budget |
|---|---|
| Base app JS (gzip) | ≤170 kB (current total 169 kB, unsplit). After route splitting, target ≤120 kB initial |
| Visual Kit core (SVG primitives, player, a11y) | ≤25 kB gzip, lazy on first lesson with a visual |
| Each simulation module | ≤30 kB gzip (enforced by `manifest.bundle_kb`) |
| KaTeX | Lazy, ~75 kB gzip JS + subset fonts; only when the lesson has maths |
| Three.js | Lazy, only for `spatial_3d` and device tier T2 |
| Visual Spec | ~1 kB JSON |
| Lesson pack (text + specs + module chunks) | Typically <150 kB per lesson for download |

### 4.2 Delivery

- **PWA.** Web manifest plus a service worker (Workbox or hand-rolled). Precache the app shell and Visual Kit. Runtime-cache sim chunks and specs (stale-while-revalidate).
- **"Download for offline" per lesson/topic.** Fetch the lesson blocks, the visual specs and the referenced sim chunks into Cache Storage. Store progress and telemetry in IndexedDB.
- **Background sync.** Queued `record_lesson_progress`, telemetry batches and offline check answers sync when the connection returns.
- **Server-authoritative marking.** Offline answers to objective items are re-marked server-side on sync. The offline UI says "provisional", which matches the existing architecture rule of no last-write-wins for scores.
- **Data saver mode.** Defaults to T0/T1 visuals, no images unless tapped, no narration audio download.
- **Battery.** Simulations pause when off-screen (IntersectionObserver) or when the tab is hidden. Frame rate capped at 30 fps on T1. No continuous rendering when the state is static.
- **CDN.** The static app and sim chunks are served from Cloudflare Pages (existing). Large reviewed media (E-mode clips, micrographs) go to R2 when it is approved (currently BLOCKED) with immutable hashed names. Until then they stay in a private Supabase bucket behind signed URLs.

### 4.3 Low-end equivalence

Every template's `fallback.tsx` must teach the same objective. Example: the Newton sim's fallback is a five-frame stepped SVG with the same arrows, values and v–t graph, plus the same predict-then-check interaction. The fallback is not a "lite teaser". Acceptance criterion: the fallback passes the same specialist review checklist.

### 4.4 Android

There is no wrapper today. Recommendation:
1. Ship the PWA first: installable, zero store friction, one codebase.
2. If store distribution is required, wrap it with a **Trusted Web Activity** (lightest option) or **Capacitor** (if native file and background APIs are needed).

Either way, test on a reference low-end device class (e.g. 2 GB RAM, Android Go) in every release.

## 5. Measurement and learning effectiveness (Part 12)

### 5.1 What is measured

| Outcome | Metric | Source |
|---|---|---|
| Immediate understanding | Unaided check correctness after a visual vs before (within-learner) | Check items |
| Misconception reduction | Rate of misconception-tagged errors per concept over time | Tagged answers |
| Explanation | Rubric-scored explanation items (educator-scored; AI may draft, never finalise) | Long-answer items |
| Transfer | Correctness on items with novel surface features | Transfer items |
| Retention | Spaced retrieval checks at about 2, 7 and 21 days | Scheduled checks |
| Exam performance | PASS mock and past-paper item performance per competency | PASS |
| Interaction quality | Prediction accuracy, replay counts, time to first correct prediction | Telemetry |
| Technical | Load time p75 per tier, fallback usage, JS errors, crash-free sessions | RUM (privacy-preserving) |
| Access | Completion by device tier, data-saver and accessibility settings | Telemetry aggregates |

### 5.2 Correlation vs demonstrated improvement

- Dashboards show descriptive, **correlational** data and say so.
- Claims that "visual X improves understanding" require a **controlled comparison**: randomised assignment between two approved representations of equal pedagogical standing (e.g. R2 static vs R3 interactive first) for consenting cohorts, with pre-registered metrics and retention follow-up.
- This needs ethics and consent review, especially for minors. It runs only on the isolated environment and approved cohorts.
- Results update the Selector's `evidence_prior` only after review.

### 5.3 Privacy and labelling guardrails

- No permanent learner labels. Ladder state and misconception tags decay: misconception tags expire after 60 days without recurrence, and mastery is re-evaluated on new evidence.
- Telemetry is minimised: no free text, no audio, no images. Batched, with an 18-month raw retention proposal, aggregates kept.
- Guardian and educator views show progress and support needs, not "ability" scores.
- Under-18 telemetry requires the approved consent version, the same gate the AI tutor already enforces.
