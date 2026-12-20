# Experience: environment, UX, progression, accessibility and performance

## 16. 3D environment and UX specification

### 16.1 Navigation options evaluated

| Option | Learning value | Low-end Android | Accessibility | Verdict |
|---|---|---|---|---|
| First-person free walk | Immersion, low task value | Poor (constant re-render, motion sickness on phones) | Poor | **Not used** for core tasks. Optional "look around" on capable desktops only. |
| Third-person avatar | Low | Poor | Poor | **Not used** |
| **Workbench-focused** (fixed stations, camera moves between them) | High: attention stays on apparatus | Good: small scene per station | Good: discrete targets | **Primary 3D mode** |
| **Touch-first 2D workbench** (SVG side elevation) | High: all functionality, crisp readings | Excellent | Excellent (DOM elements, ARIA) | **Baseline for all devices**; default on phones |
| Simplified 2D room map | Orientation | Excellent | Good | Used as the "room" on 2D devices: tap a station to go to it |

**Decision.** The room exists to *orient* the learner (stations, storage, safety). Scientific work always happens at a workbench. On phones, the room is a 2D map and the workbench is SVG. On capable tablets and desktops, the room and bench can be 3D, using the same state and the same actions.

### 16.2 Physical environment (school chemistry laboratory)

```mermaid
flowchart LR
  subgraph Room["School Chemistry Laboratory (one room, stations)"]
    PREP["Preparation bench<br/>(weighing, solutions)"]
    B1["Workbench 1<br/>(main practical)"]
    MEAS["Measurement station<br/>(balance, thermometers, voltmeter)"]
    STORE["Chemical storage<br/>(cabinets by storage category)"]
    EQ["Equipment cabinets & drawers"]
    SAFE["Safety station<br/>(eyewash, shower, fire blanket, spill kit)"]
    WASTE["Waste & disposal"]
    DEMO["Instructor demonstration bench"]
    ANAL["Observation & analysis desk<br/>(notebook, graphs)"]
  end
```

**Visual direction.** Calm, realistic and purposeful, matching Learnora's existing tokens (`--paper #f6f5f1`, `--ink #22231f`, accent `#77709e`, Arial/Helvetica):
- matte bench tops, true-to-scale glassware with correct graduations, neutral daylight lighting;
- colour is reserved for chemistry (indicators, precipitates, solutions) so it carries meaning;
- no neon, no glassmorphism, no particle effects without a modelled cause, no reward fanfare;
- UI chrome sits on the paper colour with thin `--line` rules, consistent with the existing portals.

**3D asset rules:**
- low-poly (glassware ≤ 1.5k triangles, a bench ≤ 3k);
- one shared texture atlas per lab, KTX2/Basis compressed;
- glTF with meshopt compression;
- liquids are a parametric mesh (fill height from state) with a flat colour from engine state; no fluid simulation;
- refraction is faked with a cheap shader; it never alters what the meniscus close-up shows.

### 16.3 Rendering architecture

| Concern | 2D (baseline) | 3D (enhancement) |
|---|---|---|
| Technology | React + inline SVG (DOM, accessible) | Three.js via React Three Fiber, loaded only with `import()` on capable devices |
| Source of truth | `ExperimentState` | Same `ExperimentState` |
| Item visuals | `svgRef` per equipment | `modelRef` per equipment |
| Hit-testing | DOM events | R3F raycasting |
| Readings | Close-up SVG at 4× with meniscus geometry from state | Same SVG close-up overlaid (readings are never read off the 3D canvas) |
| Libraries | none new | `three`, `@react-three/fiber`; **no** drei or physics engine at first (size); a physics engine is not needed, because placement is slot-based and the engine owns all behaviour |

### 16.4 UX architecture (17 surfaces)

Layouts: **D** desktop ≥ 1050 px · **T** tablet 760–1049 px · **M** Android phone < 760 px. Breakpoints match the existing `styles.css`.

| # | Surface | Purpose | Key elements | D / T / M layout |
|---|---|---|---|---|
| 1 | Entry point | Choose a mode | Two large choices (Guided, Explore), "Continue attempt", offline badges per experiment | D: two columns + recent attempts list. T: same. M: stacked cards, continue at top. |
| 2 | Laboratory selection | Choose a lab (school first; others locked with *why* and *what unlocks it*) | Lab list with prerequisite competencies | D: list + detail. M: list → detail screen. |
| 3 | Laboratory navigation | Orient; pick a station | 3D room or 2D map; safety station always one tap away | D/T: 3D if capable. M: 2D map. |
| 4 | Workbench | Do the science | Bench canvas; tray; inspector; hint button; phase indicator | D: tray left, bench centre, inspector right. T: tray as a collapsible bottom sheet. M: bench full-width; tray and inspector as bottom sheets; 48 px targets. |
| 5 | Equipment inventory | Select apparatus | Search, categories, item cards with "why use it" on inspect | Sheet on M/T; panel on D |
| 6 | Chemical inventory | Select substances | Formula, concentration, hazard pictograms with text, storage category | Same |
| 7 | Apparatus assembly | Connect | Highlighted compatible points; "Connect…" menu; findings banner (level-appropriate) | Inline on the bench |
| 8 | Experiment briefing | Understand the task | Aim, objectives, curriculum link (with an "awaiting verification" label if applicable), safety, assessment criteria | Reading layout; max 70 characters per line |
| 9 | Active experiment | Run | Phase stepper (not a forced sequence), live state, timer where relevant | Same as 4 |
| 10 | Measurements and observations | Read and record | Instrument close-up with parallax control; results table; observation box | D: close-up beside the bench. M: full-screen close-up → back. |
| 11 | Notebook | Persistent record | Sections from §10.2; original vs corrected labels | D: side panel. M: separate tab. |
| 12 | Results and analysis | Make sense of data | Learner's graph from their data; calculation steps with per-step checking; ideal / modelled / measured comparison after submission | D: two columns. M: stacked. |
| 13 | Learning recovery | Fix the misunderstanding | "What you did / what happened / what the model predicts / possible misunderstanding"; ladder controls; "That's not what I was thinking" | Sheet over the bench (the bench stays visible) |
| 14 | Laboratory report | Produce the report | Section editor seeded from the notebook; level-appropriate template; export to PDF via print styles | Reading layout |
| 15 | Practical assessment | Assessed mode | No-hint banner; submission state (queued / verifying / verified / unverified) | Same as 4 + banner |
| 16 | Progress and achievements | Show demonstrated skills | Competency rows with certainty labels (existing rules-v2); attempt history; skill recognitions (§16.5) | List-based, no badge wall |
| 17 | Educator controls | Assign, inspect, mark, demonstrate | §20 surfaces | Educator portal layout (existing) |

**States required for every surface:** loading, empty, error, offline, success and recovery, as the 2.0 blueprint's experience section requires. **Every control performs the action its label promises.**

### 16.5 Game systems and scientific progression

| Element | Design | What it rewards |
|---|---|---|
| Progressive laboratories | School → Analytical → Inorganic → Organic → University research → Materials → Environmental. **Only the School lab is in scope until Phase 6.** | Access needs demonstrated prerequisite competencies **and** safety competence (`PS-PRAC-SAFETY` with `enough_evidence`) |
| Laboratory challenges | Short, open problems ("Which of these three solutions is the most concentrated? Use any apparatus.") | Correct reasoning with independent completion |
| Practical examinations | Assessed mode with no hints | Verified, unassisted results |
| Equipment mastery | A per-item record: "Burette: reads correctly in 3 of the last 3 attempts" | Demonstrated technique, not use counts |
| Skill recognitions | Named, evidence-backed statements (e.g. "Concordant titrations, independently"), visible in progress and optionally to guardians | Evidence thresholds, never XP, streaks or time |
| Experiment history | All attempts, comparable | n/a |

**Excluded:** XP, levels for activity, loss-based streaks and public leaderboards. This matches the 2.0 blueprint's L-27 and L-08 positions.

**Collaborative laboratory mode (Phase 6, not a prerequisite).** A shared attempt in which one engine instance is authoritative on the session host. Learners in roles (lead, equipment, measurement, safety, recorder) dispatch actions permitted for their role, and the role list is enforced by the engine. Transport: Supabase Realtime broadcast for actions (small JSON) and LiveKit only if voice is wanted, reusing the existing LiveKit functions. Safeguarding: teacher-created sessions only, class members only, no private chat for minors, and teacher controls (mute, end, take over).

## 22. Accessibility and performance strategy

### 22.1 Accessibility (WCAG 2.2 AA baseline, plus lab-specific rules)

| Need | Design |
|---|---|
| No information by colour alone | Indicator colours always carry a text name ("colourless", "pale pink, persists 30 s", "deep pink"). Precipitates carry a colour name and opacity words. Patterns supplement colour in graphs. |
| Colour-vision deficiency | Indicator colour names are always visible. Colour pairs are tested with simulated deuteranopia and protanopia. |
| Keyboard and switch | Every drag has select-then-place; bench slots form a grid of focusable targets; "Connect…" lists compatible targets |
| Screen readers | 2D bench elements are DOM nodes with roles and labels. A live region announces state changes: "Burette reading changed: 18.35 mL displayed." An **apparatus description** command reads the whole setup as a structured list. |
| Data-table mode | Every graph and visual has a table equivalent (the 2.0 blueprint's L-03 requirement) |
| Motor | 48 px targets on mobile (above the 44 px baseline); hold-to-dispense also has a "dispense 1 drop" and "dispense amount" alternative; no time-limited actions in assessed mode unless the experiment is time-based (rates), where the timer pauses on request in non-assessed mode |
| Motion | `prefers-reduced-motion` turns off camera transitions and pouring animations (state changes are shown instantly) |
| Language | Learner strings in reviewed i18n files; plain language at grade level; glossary popovers for technical terms (L-10 Language Bridge) |
| Cognitive load | One primary task per screen on mobile; the phase stepper shows where the learner is without forcing order |

### 22.2 Device tiers and automatic selection

| Tier | Detection | Experience |
|---|---|---|
| **A: Low** (reference: an entry-level Android phone, about 2 GB RAM; exact model chosen in decision **D6**) | `navigator.deviceMemory ≤ 2`, or no WebGL2, or the 3D probe fails | 2D map + 2D workbench (complete functionality) |
| **B: Mid** | WebGL2, memory ≥ 3 GB, probe p95 frame time ≤ 33 ms | 2D by default; 3D offered |
| **C: High** | Probe p95 frame time ≤ 16 ms | 3D by default; 2D always available |

**Probe:** a 3-second render of the bench scene off-screen after the 3D chunk loads. If the p95 frame time is above 33 ms during a live session for 5 seconds, ChemLab switches to 2D with a notice. State is unaffected because both views render the same state.

### 22.3 Budgets (enforced in CI where measurable)

| Item | Budget |
|---|---|
| ChemLab route chunk (UI + engine client), gzip | ≤ 250 KB |
| Engine worker chunk, gzip | ≤ 120 KB |
| Content pack (school lab, 8 experiments), gzip | ≤ 300 KB |
| 3D chunk (three + R3F + scene code), gzip | ≤ 250 KB (to be measured; Three.js core alone is a large share of this, so tree-shaking is mandatory) |
| 3D assets per lab | ≤ 2 MB total; ≤ 200 KB per station on first view |
| Time to interactive bench on the Tier A device, 3G profile, cold | ≤ 6 s (to be measured; this is a target, not a promise) |
| Engine step | p95 < 16 ms on Tier A |
| Memory | < 150 MB JS heap on Tier A in 2D |

### 22.4 Performance techniques

- Route-level and view-level code splitting: 3D is never in the 2D path.
- Engine in a Web Worker, sending state *patches*, not full states, to the UI.
- SVG symbols reused via `<use>`; no layout thrash during dispensing (CSS transforms only).
- 3D: instanced meshes for repeated glassware, LOD (two levels), frustum culling per station, `frameloop="demand"` in R3F (render only on state change or camera move), a pixel-ratio cap of 1.5 on mobile.
- Assets lazy-loaded per station; KTX2 textures; meshopt geometry; HTTP caching with hashed names.
- Data-saver mode (the 2.0 blueprint's rural minimum): no 3D downloads, no AI, pack only.
