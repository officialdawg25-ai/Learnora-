# Verification (Phases 12 and 15)

Run on 27 December 2026 in the cloud container: headless Chromium with SwiftShader (software WebGL). No real GPU,
phone or Android device was used, so frame rates and the look on real hardware are **not verified**.

## Automated checks

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm test` (Vitest) | 19 files, 193 tests passed |
| `node scripts/check-bundle-budget.mjs` | 110 chunks within limits; index 124.3 / 125 kB, three3d 133.8 / 140 kB, scene chunk `NewtonStage` 17.7 kB gzip, car GLB 85.4 kB |
| `tests/e2e/physicslab-stage.cjs` (desktop and phone) | all checks passed (list below) |
| `tests/e2e/physicslab-more.cjs`, PL-05 to PL-11, desktop and phone | all checks passed (run with reduced motion, so readings show at once) |

`physicslab-stage.cjs` checks, through the real UI with Supabase mocked:
- the stage loads with its tools; the apparatus list reaches the objects;
- the car's card reports the engine's load; a card action runs the experiment action, and the card updates;
- the hanger's card reports 40 g and F = mg = 0.392 N after a mass is moved;
- a run shows run controls and disables object actions; a reading is announced, and shown on the logger's card, **only once the car has passed gate 2** (checked against the car's position when paused, so it holds on slow machines too);
- Pause holds the car still; Resume finishes the run; the car returns;
- the number on the logger equals the engine's reading in the quick record;
- keyboard moves between apparatus and Escape clears the selection;
- desktop: dragging a spare mass onto the hanger and back runs the matching engine actions; dragging the car moves it only to the end of its start zone (0.155 → 0.250 m) and creates no reading;
- the panel and the stage stay in step; axe WCAG 2 AA passes; no page errors.

## Screenshots (Phase 12)

| Required view | File |
|---|---|
| Before (old scene) | `shots/before-PL-05-desktop.jpg` |
| 1. Laboratory, opening view (high) | `shots/desk-high-1-initial.jpg` |
| 2. Whole experiment, car selected | `shots/desk-high-2-car.jpg` |
| 3. Car inspected | `shots/desk-high-3-car-inspect.jpg` |
| 4. Pulley inspected | `shots/desk-high-4-pulley.jpg` |
| 5. Hanger interaction (phone, balanced) | `shots/phone-balanced-5-hanger.jpg` |
| 6. Run in progress ("timing…", no early reading) | `shots/desk-high-6-running.jpg` |
| 7. Result on the data logger | `shots/desk-high-7-results.jpg` |
| 8. Phone layout (balanced and low) | `shots/phone-balanced-1-initial.jpg`, `shots/phone-low-1-initial.jpg`, `shots/phone-low-2-car.jpg` |
| Car drag (e2e) | `shots/PL-05-stage-desktop-car.jpg` |
| Car model in Blender (Cycles) | `shots/car-blender.jpg` |

Console: no page errors in any capture; only SwiftShader "GPU stall due to ReadPixels" performance warnings.

## Defects found by looking at renders, and fixed

- Bench oak read as speckled granite → rewrote the oak generator (strips with sparse elongated pores).
- Opening camera too close, later framed from the wrong side → reframed from the learner's front-right with the whole run and the logger in view.
- Wheels displaced in the GLB → stale parent matrices in Blender; fixed with a view-layer update before parenting.
- Selection highlight too strong; car paint too glossy → softened.
- Phone: the apparatus list opened under the object card, and the card covered the tools → list stacks above, card leaves the tools column and caps its height.
- Desktop: the card covered the run bar and the status line → both move to the right while a card is open.
- Readings announced at release while the logger still said "timing…" → held until the logger shows them.
- Slotted masses were hard to grab (the slot is empty space) → invisible larger grab areas.
- Grabbing the car made it jump → the grab offset is kept.
- Choosing the selected object again from the list left the list open → the list closes on any choice.
- Found through CI (an existing bug, also present before this work): on a phone, the lab report page grew wider than the screen because the results table's scroll box did not shrink inside the page (a flex item with `min-width: auto`), so Chrome zoomed the page out and taps landed beside "Save report". Fixed with `min-width: 0` on `.cl-page`; the table boxes now scroll sideways and are keyboard-focusable labelled regions (axe `scrollable-region-focusable`). Reproduced and checked with `E2E_CPU=4` (CPU throttling) and `E2E_SLOW_FRAMES=800` (slow animation frames), both test-only options in `tests/e2e/lib/physicslab-ui.cjs`.

## Moving the other labs onto the stage (28 December 2026)

Screenshots: `shots/chemlab-room-desktop.jpg`, `shots/chemlab-room-phone.jpg`, `shots/physicslab-PL-01-room.jpg`, `shots/physicslab-PL-07-room.jpg`. Rendered and inspected at desktop size: PL-01 to PL-04, PL-06 to PL-11 (opening view each) and ChemLab’s heating curve of water (opening view, looking left at the storage cupboard and right; also at phone size). No page errors in any of them. After the move the whole `npm run test:e2e` chain passed locally (942 checks), then the ChemLab and Science Labs suites again on the build with the ChemLab change (75 + 331 checks), and `npm test` (195 unit tests). Found by looking and fixed: in ChemLab the learner started above a stool, which filled the view when looking down (the chemistry fit-out has no stools).

## Limits (honest)

- Software renders only; no measurement on a real low-end Android phone. The low profile was rendered at phone size and objects are recognisable, but its speed on hardware is unknown.
- Textures are procedural, not photographic; one GLB asset (the car); no screen-space ambient occlusion or reflections, only shadow maps and contact-shadow decals.
- PL-01 to PL-04 and PL-06 to PL-11 now stand in the stage room (28 December 2026): `PhysicsRoomScene` builds `buildLabRoom` with the stage materials, lighting, shadow maps and contact shadows. Their apparatus is still the older, simpler models. Selection and object cards were added on 29 December (below); only PL-05 has drag and on-object actions.
- ChemLab stands in the same room, fitted out for chemistry (`fit: 'chemistry'`: gas taps on the service rail, stock bottles with blank labels on the side bench, no stools, no whiteboard). Its bench layout, slots, storage cupboard, PPE rack, first-person camera, picking and engine are unchanged. Its glassware and bench apparatus were rebuilt on 29 December (04-object-library.md); the hands are unchanged.
- The skills, plugins and Playwright MCP were verified in this container; a new session needs network access to GitHub to fetch the project plugins.

## Selecting apparatus in the other ten practicals (29 December 2026)

The shared PhysicsLab room (`src/physicslab/three/room.ts`) now offers what the Newton bench does for selection:
an apparatus list, hover labels, click or tap to select, a card saying what each piece is, "look closely", zoom,
keyboard control (arrows, plus and minus, 0, square brackets, Escape). PL-01's screen is wired to it too. Cards
describe apparatus and counts the learner set; they never state a reading the learner is meant to take. There is
no dragging and no action on a card in these ten scenes: actions stay in the panel. The unused `NewtonScene` was
removed (PL-05 uses `NewtonStage`).

`tests/e2e/physicslab-interaction.cjs` covers all ten scenes on desktop and two on a phone viewport (software
WebGL): list, card, look closely on every piece, keyboard, a real click or tap on a piece, axe, no page errors.
Not checked on a physical phone.
