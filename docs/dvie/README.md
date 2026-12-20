# Learnora 2.0 — Dynamic Visual Intelligence Engine (DVIE): audit and architecture

**Stage:** architecture done and re-based on the blueprint; blueprint Phase 0 groundwork in the repository (tests, bundle budget, pure widget models). No database, deployment or learner-facing screen was changed.
**Date:** 20 December 2026 · **Audited branch:** `staging/learnora-platform-v1` (merged into `claude/relaxed-carson-mke8me`)

> **Start with [07-blueprint-alignment.md](./07-blueprint-alignment.md).** `claude/stoic-clarke-ko83zo` (the product blueprint and the live intelligence foundation) is merged into this branch. The DVIE is now the detailed design of blueprint **L-02 Concept Visualiser** and **L-03 Virtual Experiment Studio** and is delivered inside the blueprint's phases. Document 07 overrides 01–06 where they disagree. Migrations and functions are reconciled with the live project ([00](./00-reconciliation-2026-12-20.md)).

## Deliverable map

| # | Deliverable | Where |
|---|---|---|
| 1 | Existing Learnora architecture audit | [01-platform-audit.md](./01-platform-audit.md) |
| 2 | DVIE architecture | [02-engine-architecture.md §1](./02-engine-architecture.md) |
| 3 | Visual decision and selection framework | [02 §2](./02-engine-architecture.md) |
| 4 | Subject-specific examples (8 worked) | [03-subject-examples.md §B](./03-subject-examples.md) |
| 5 | Interactive simulation architecture | [03 §A](./03-subject-examples.md) |
| 6 | Visual accuracy and verification framework; rendering architecture | [02 §3–4](./02-engine-architecture.md) |
| 7 | Curriculum and visual-resource database design | [07 §2](./07-blueprint-alignment.md) + [proposed-schema.sql](./proposed-schema.sql) (draft on the live tables, not a migration) |
| 8 | Official resource integration assessment | [04 §2](./04-curriculum-resources-pass.md) |
| 9 | Learnora PASS integration | [04 §3](./04-curriculum-resources-pass.md) |
| 10 | Learner UX and interaction design | [05 §1, §3](./05-experience-accessibility-performance.md) |
| 11 | Accessibility specification | [05 §2](./05-experience-accessibility-performance.md) |
| 12 | Rural-first performance architecture; effectiveness measurement | [05 §4–5](./05-experience-accessibility-performance.md) |
| 13 | AI and infrastructure cost analysis | [06 §1](./06-cost-security-roadmap-acceptance.md) |
| 14 | Security and privacy assessment | [06 §2](./06-cost-security-roadmap-acceptance.md) |
| 15 | Phased implementation roadmap | [07 §4](./07-blueprint-alignment.md) (06 §3 is superseded) |
| 16 | Acceptance criteria and testing strategy | [06 §4](./06-cost-security-roadmap-acceptance.md) |

## Five decisions that shape everything else

1. **Deterministic first.** Scientific and mathematical visuals are reviewed code templates, driven by unit-tested models. AI chooses templates and fills validated parameters; it never draws science.
2. **One Visual Spec contract.** It serves lessons, the tutor and PASS. Specs are about 1 KB, cacheable and work offline.
3. **Extend the existing curriculum graph.** Reuse the live `competencies`, `misconceptions`, `question_misconceptions` and evidence tables from the intelligence foundation. No parallel curriculum system.
4. **Visuals are never evidence.** Interacting with a widget writes nothing. A check answered with a visual on screen is `assisted = true` evidence. Support fades toward exam conditions.
5. **Understanding is not paywalled.** Template visuals are free to serve, so they are not metered. Only AI-assisted paths use the existing entitlement system.

## Status summary (20 Dec 2026)

- **VERIFIED:** Visual Spec v2 and both pilot widget models (unit tests); the visual registry is **live in production** (`20261220070857_visual_registry`); the two widget screens work for reviewers (30 browser checks, axe clean, 360 px). **Grades 1–12 catalogue:** 20 more widgets (Mathematics, Physical Sciences, Life Sciences, Geography) are registered as drafts in production (`20261220190319_visual_catalogue`), with science and maths unit tests and 130 browser checks.
- **"Show me" is built and live but dormant:** learners see it only for a topic that has a specialist-approved widget mapped to it.
- **Not released to learners, by design:** all 22 widgets are drafts until a specialist approves them in the review panel. Details and steps: [07 §6](./07-blueprint-alignment.md).
- **UNVERIFIED:** curriculum alignment and grade ranges of every widget (each says "not yet checked against CAPS").
- **BLOCKED:** pilot curriculum content (blueprint D1); DBE licence terms; real-device testing.

## Owner decisions needed

1. Merge strategy for this branch (blueprint TD10).
2. ~~Approve the Phase 2 visual tables~~ Approved and applied 20 Dec 2026.
3. Name specialists to review the widgets: Mathematics (Grades 1–11), Physical Sciences, Life Sciences and Geography (Grades 7–12). The review panel can filter by subject and grade.
4. Approve sending a DBE permission request and getting legal review ([04 §2](./04-curriculum-resources-pass.md)).
