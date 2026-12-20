# Learnora 2.0 — Dynamic Visual Intelligence Engine (DVIE): audit and architecture

**Stage:** audit and architecture only (Part 15 of the brief). No application code, database or deployment was changed.
**Date:** 20 December 2026 · **Audited branch:** `staging/learnora-platform-v1` (merged into `claude/relaxed-carson-mke8me`)

> **Update 20 Dec 2026:** migrations and functions are reconciled with the live project ([00-reconciliation-2026-12-20.md](./00-reconciliation-2026-12-20.md)). The audit missed the branch `claude/stoic-clarke-ko83zo`, which already contains a PWA, Android, routing, tests and an overlapping curriculum-graph migration. The DVIE roadmap must be re-based on that work before Phase 0 starts.

## Deliverable map

| # | Deliverable | Where |
|---|---|---|
| 1 | Existing Learnora architecture audit | [01-platform-audit.md](./01-platform-audit.md) |
| 2 | DVIE architecture | [02-engine-architecture.md §1](./02-engine-architecture.md) |
| 3 | Visual decision and selection framework | [02 §2](./02-engine-architecture.md) |
| 4 | Subject-specific examples (8 worked) | [03-subject-examples.md §B](./03-subject-examples.md) |
| 5 | Interactive simulation architecture | [03 §A](./03-subject-examples.md) |
| 6 | Visual accuracy and verification framework; rendering architecture | [02 §3–4](./02-engine-architecture.md) |
| 7 | Curriculum and visual-resource database design | [04 §1](./04-curriculum-resources-pass.md) + [proposed-schema.sql](./proposed-schema.sql) (draft, not a migration) |
| 8 | Official resource integration assessment | [04 §2](./04-curriculum-resources-pass.md) |
| 9 | Learnora PASS integration | [04 §3](./04-curriculum-resources-pass.md) |
| 10 | Learner UX and interaction design | [05 §1, §3](./05-experience-accessibility-performance.md) |
| 11 | Accessibility specification | [05 §2](./05-experience-accessibility-performance.md) |
| 12 | Rural-first performance architecture; effectiveness measurement | [05 §4–5](./05-experience-accessibility-performance.md) |
| 13 | AI and infrastructure cost analysis | [06 §1](./06-cost-security-roadmap-acceptance.md) |
| 14 | Security and privacy assessment | [06 §2](./06-cost-security-roadmap-acceptance.md) |
| 15 | Phased implementation roadmap | [06 §3](./06-cost-security-roadmap-acceptance.md) |
| 16 | Acceptance criteria and testing strategy | [06 §4](./06-cost-security-roadmap-acceptance.md) |

## Five decisions that shape everything else

1. **Deterministic first.** Scientific and mathematical visuals are reviewed code templates, driven by unit-tested models. AI chooses templates and fills validated parameters; it never draws science.
2. **One Visual Spec contract.** It serves lessons, the tutor and PASS. Specs are about 1 KB, cacheable and work offline.
3. **Extend the existing curriculum graph.** Reuse `competencies`, `learning_objectives` and the evidence tables. No parallel curriculum system.
4. **Visuals are never evidence.** Only unaided checks, transfer and retention items create mastery evidence. Support fades toward exam conditions.
5. **Understanding is not paywalled.** Template visuals are free to serve, so they are not metered. Only AI-assisted paths use the existing entitlement system.

## Status summary

- **VERIFIED:**
  - repository structure, dependencies and build
  - live schema (97 tables, all RLS), migration ledger (83 remote vs 75 repo)
  - Edge Function inventory (12 deployed, 4 without source)
  - deployed `learnora-ai` v6 behaviour, entitlement tables, zero learning content, zero AI activity
- **PARTIAL:** lesson model, curriculum graph, assessment types, AI ↔ lesson context, knowledge ingestion.
- **ABSENT:** any visual, simulation, graphing or notation capability; PWA/offline; Android wrapper; test harness; CAPS/NSC/PASS data.
- **BLOCKED:**
  - DBE website access and licence terms (host not reachable from this session)
  - Cloudflare Pages/R2 state not re-verified (no working Cloudflare API access in this session)
  - real-account and device testing

## Owner decisions needed before Phase 0

1. Approve reconciling repository migrations and functions with the live project. This means committing the 8 remote-only migrations and 4 function sources, and aligning 20 version timestamps.
2. Approve sending a DBE permission request and getting legal review for the official-content use cases in Deliverable 8.
3. Confirm the Phase 1 pilot concepts (proposed: Newton's First Law and linear equations) and name the subject specialists who will sign off.
