# Science & Discovery: status against the vision document

31 December 2026. **Built** means written and checked by automatic tests in a desktop-size and a phone-size browser. It does not mean tried on a real phone, or by a learner.

| Section | Status | What is there, and what is not |
|---|---|---|
| 2 Five environments | Built | Electrical, Physics, Chemistry, Waves and Applied, on one engine, one notebook and one marking system. |
| 4 Electricity | Built | Wiring by hand with colours and polarity, working ammeter, voltmeter, ohmmeter and multimeter, rheostat, breadboard, oscilloscope, live diagram, open and short circuits, wrong meters, fault finding. |
| 5 Physics | Built | Projectiles, Newton 1 to 3, collisions, Doppler with sound, vertical motion. |
| 6 Chemistry | Built | Titration to organic models; observed, particle and symbol levels. |
| 7 Engine | Built | Every practical declares its principle, equations, variables, range, tolerance, errors and assumptions. Seeded and repeatable. |
| 8 Three modes | Built | Guided, investigation, assessment. |
| 9 Tutor | Built | Works without a connection. The online question uses AI and cannot change results. |
| 10 Notebook | Built | All twelve parts and PDF. Saving a PDF in the Android app is untested on a phone. |
| 11 Teacher, school, district | **Built, not switched on** | The database part (`20261231230000_science_institutions.sql`) is not on the live database. Until it is, the pages say so. Lesson plans, class tests, training and showing the class do not need it. |
| 12 Low-resource | Built, not tried on devices | Saved for offline use, simplified view with the same readings, quality levels, device check, faults kept on the device. |
| 12 Languages | **Waiting for reviewers** | English only. 767 sentences are ready to translate in `languages/`; a pack is used only with a named reviewer. |
| 13 Curriculum | Draft | Map `caps-areas-0.1` in `src/science/curriculum.ts`, separate from the practicals. It names areas only and has not been reviewed. Not CAPS-certified. |
| 13 After school | Partly built | Uncertainty of a gradient at first-year level. Engineering, analytical chemistry, materials and advanced instrument laboratories are **not** built. |
| 14 Projects | Built | Water, energy, soil, bridges, machines. |
| 16 Standards | Partly met | Automatic accessibility checks pass on the screens tested, which is not a full WCAG 2.2 audit. POPIA needs a legal review. Real-device testing is not done. No central error monitoring: faults stay on the device unless reported. |
| 17 Pilot | **Not run** | The kit is in `pilot/`. There is no evidence yet about learning. |

## Needs a person

1. Apply the migration to the live Learnora database, then check a teacher and a learner account end to end.
2. Try the app on real entry-level Android phones: speed, heat, offline, PDF.
3. A physical sciences educator reviews the practicals and the curriculum map.
4. Speakers of South African languages who teach science review translations.
5. A legal adviser reviews consent and POPIA. A department and schools agree to a pilot.
