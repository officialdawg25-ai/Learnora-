# Deliverables 7, 8, 9 — Curriculum and visual-resource data model, official resource integration, Learnora PASS

> **Re-based 20 Dec 2026.** Read [07-blueprint-alignment.md](./07-blueprint-alignment.md) first: it overrides this document where they disagree (schema reuse of the live intelligence foundation, Grade 10–11 Maths pilot widgets, delivery inside the blueprint phases).

## 1. Curriculum and visual-resource database design (Deliverable 7)

### 1.1 Principle: extend what exists

The live schema already has a generic curriculum graph:

- `competency_frameworks`
- `competencies` (with parent and level)
- `competency_prerequisites`
- `learning_objectives`
- `learner_competency_evidence`
- `learner_competency_mastery`

The DVIE **reuses these as the curriculum spine** and adds only what is missing. The full draft DDL is in [`proposed-schema.sql`](./proposed-schema.sql). It is deliberately **not** in `supabase/migrations/` until the drift in Deliverable 1 §7 is resolved and the owner approves.

```mermaid
erDiagram
  competency_frameworks ||--o{ competencies : contains
  competencies ||--o{ competencies : "parent (subject>topic>subtopic>objective)"
  competencies ||--o{ competency_prerequisites : requires
  competencies ||--o{ learning_objectives : "objective FK (new)"
  competencies }o--o{ visual_concepts : "concept_competencies"
  visual_concepts ||--o{ misconceptions : has
  visual_concepts }o--o{ visual_templates : "template_concepts"
  visual_templates ||--o{ visual_resources : instantiated_as
  visual_resources ||--o{ visual_reviews : reviewed_by
  academic_resources ||--o{ academic_resource_versions : versions
  academic_resource_versions }o--o{ competencies : "resource_competency_links"
  academic_resource_versions ||--o{ exam_questions : contains
  exam_questions }o--o{ competencies : assesses
  exam_questions }o--o{ visual_resources : "supported_by"
  lessons ||--o{ visual_resources : embeds
  visual_resources ||--o{ visual_interaction_events : generates
```

### 1.2 Additions

| Object | Type | Purpose |
|---|---|---|
| `competencies` + columns | ALTER | `node_kind` (qualification / phase / subject / topic / subtopic / objective), `grade` (R–12 or a tertiary level), `official_reference` (CAPS doc, section, page), `source_version_id` → `academic_resource_versions`, `alignment_status` (proposed / specialist_verified / withdrawn) |
| `learning_objectives.competency_id` | ALTER | Real FK. `competency_code` is kept for backward compatibility |
| `visual_concepts` | NEW | `concept_key` (e.g. `phys.mech.newton1`), affordance flags, definition, grade-depth notes |
| `concept_competencies` | NEW | Many-to-many. One concept can serve several grades or objectives |
| `misconceptions` | NEW | `code`, description, diagnostic cue, linked remediation template, source |
| `visual_templates` | NEW | Registry mirror of code modules: key, semver, modes, grade bands, param schema hash, assumptions, provenance class, bundle KB, min device tier, review status |
| `visual_resources` | NEW | Approved instances (template + params + language + scenes), `verifier_result`, provenance, review status, `content_hash` for caching |
| `visual_reviews` | NEW | Append-only review decisions with reviewer role, checklist results and cited source |
| `visual_interaction_events` | NEW | Pedagogical telemetry (Deliverable 12). Partitioned by month, retention-limited |
| `academic_resources` / `academic_resource_versions` | NEW | Official and approved library with licence and attribution (§2) |
| `resource_competency_links` | NEW | Maps documents, pages and sections to curriculum nodes |
| `exam_questions` | NEW | Past-paper question metadata, marks, competency tags, memo reference and diagram need. **Question text and memo content are stored only where the licence allows** |
| `visual_coverage_gaps` | NEW | Concepts that were requested but have no approved template; drives the authoring backlog |

### 1.3 RLS outline

- **Curriculum, concepts, misconceptions, approved templates and resources:** readable by anyone authenticated (and anonymous where the course is public). Writable only by platform admins holding a new `curriculum.manage` permission, or by service-role functions.
- **Educator-authored `visual_resources`:** owner and academy managers can write drafts. Publication requires review through the existing atomic review pattern.
- **`provenance_class = 'official_source'`:** a check constraint plus trigger allow it only when `academic_resource_versions.licence_status = 'cleared'`, set by the admin import function.
- **`visual_interaction_events`:**
  - insert-own only, through an RPC that validates event types
  - a learner reads their own events
  - educators read only aggregates for authorised classes (reuse `private.is_class_staff()`)
  - guardians see summaries only within the consent scope
  - no raw cross-learner reads
- **`exam_questions`:** visible to entitled learners (`learning.exam_prep`). Memo fields are revealed only after an attempt, through an RPC.

### 1.4 The end-to-end chain (the brief's example)

```
CAPS FET Physical Sciences (framework)
 └ Grade 11 › Mechanics › Newton's Laws (topic) › Newton's First Law (objective, official_reference: CAPS p.__)
     ├ learning_objectives → lesson "Inertia and Newton's First Law"
     ├ concept_competencies → visual_concepts phys.mech.newton1
     │    ├ misconceptions M1–M3
     │    └ visual_templates sim.newton1.cart@1.2.0 → visual_resources (approved)
     ├ resource_competency_links → NSC paper versions (licence permitting)
     │    └ exam_questions Q2.1, Q2.3 (marks, memo ref)
     └ learner_competency_evidence / mastery ← checks + exam practice
```

## 2. Official resource integration assessment (Deliverable 8)

### 2.1 What I could and could not verify

| Item | Status |
|---|---|
| Reachability of `education.gov.za` (home, CAPS, NSC past papers, learners pages, disclaimer) | **BLOCKED.** DNS for `www.education.gov.za` does not resolve in this cloud session's network policy. I did not read the pages, file formats, terms of use or licence statements. |
| Copyright position | **Requires legal confirmation.** As general background, not legal advice: works made by or under the direction of the State are generally subject to State copyright under the South African Copyright Act 98 of 1978. Public availability on a government website does not by itself grant redistribution or derivative rights. |

### 2.2 Recommended integration posture

| Use | Proposed handling | Until rights are confirmed |
|---|---|---|
| **Linking** to official documents (deep link + citation) | Low risk; preserves attribution | ✅ Allowed: store URL, title, date accessed and checksum |
| **Metadata and curriculum mapping** (our own structured index of topics, objectives and page references) | Learnora's own work, citing the source | ✅ Allowed; specialist-verified |
| **Internal AI retrieval** over official text | Copies the text into our DB | ⛔ Only after a written permission or licence is recorded in `academic_resource_versions.licence_*` |
| **Redistributing** PDFs, past papers or memoranda inside the app | Redistribution | ⛔ Requires permission |
| **Adapting** official diagrams | Derivative work | ⛔ Requires permission. Otherwise redraw from first principles as `programmatic_diagram` with no claim of officialness |
| **Paraphrased exam-style questions** written by Learnora educators | Original work | ✅ Labelled "Learnora practice — not an official paper" (the deployed AI already enforces this wording) |

**Action for the owner:** request written permission from DBE (Directorate responsible for curriculum/examinations publications) covering the use cases above, and get qualified SA legal review. Record the outcome per document in `licence_status`, `licence_terms` and `licence_evidence_path`.

### 2.3 Import pipeline (admin-only, once a document is cleared)

1. **Register** the source URL, document type (CAPS / NSC paper / memo / exam guideline / Mind the Gap / workbook / PAT / SBA), subject, grade, year, session (Nov/May-June/supplementary), paper number and language.
2. **Fetch and store** the original in a private bucket (`learnora-academic-resources`), record its SHA-256, and create a version row. Re-imports that change the checksum create a new version; old versions stay for traceability.
3. **Extract** with a PDF text extractor in a background job. Maths and diagrams are flagged for manual handling, not auto-OCR'd into "facts".
4. **Map**: a curriculum specialist links pages and sections to competency nodes and splits papers into `exam_questions` with marks and memo references.
5. **Review**: import → review → approve → publish → (withdraw). **Unverified documents never enter `knowledge_chunks` as published**, which extends the existing draft→publish rule.
6. **Attribution**: every rendered reference shows the document title, year, issuing body and version, plus a "view original" link.

### 2.4 Academic resource library (Part 8 of the brief)

An admin "Resource Library" workspace (extending `PlatformAdminWorkspace`) with these features:

- list and filter by type, subject, grade, year, licence and status
- import wizard
- version diff (checksum, page count)
- mapping editor (page ↔ competency)
- question splitter
- review queue
- publish and withdraw, with reason and audit event
- coverage dashboard (which objectives have explanation, visual, simulation, practice and exam items)

Educator-created resources go through the existing course publication review pattern.

## 3. Learnora PASS integration (Deliverable 9)

### 3.1 Entitlement and entry

The live `platform_features` already defines `learning.exam_prep` in the Access, Plus and Pro plans. PASS gates **exam-paper practice and analytics** with it. **Concept visuals and simulations stay free**, so understanding is not paywalled (this protects rural and no-fee learners; see Deliverable 13).

### 3.2 Learner flow

```
Select subject + exam → topic map (CAPS-weighted, from exam guidelines once cleared)
 → per topic: Requirement (official reference) · Explanation · Visual/Sim · Practice · Timed exam items
 → submit → memo-aligned marking (objective items auto; structured items: rubric + educator/AI-assisted *draft* feedback, never final marks by AI)
 → mark-loss analysis → misconception tags → targeted visual revision → unaided re-test → delayed retention check
```

### 3.3 Mark-loss → misconception → visual

- Each `exam_questions` row lists the competencies it assesses and the *typical mark-loss reasons* (e.g. "free-body diagram missing normal force", "no reason given in geometry").
- Learner answers are tagged with a reason. Structured items are tagged deterministically where possible (e.g. `fbd_construct` checks which arrows are missing); otherwise an educator tags them, or an AI suggests a tag that a human confirms.
- When a reason recurs (≥ 2 of the last 5 related items), PASS schedules a **targeted drill**. Example: repeated force-diagram losses produce a set of 5 `fbd_construct` items across scenarios (incline, hanging mass, constant velocity) with the Newton sim available on the first two only.

### 3.4 Fading visual support (avoiding dependence)

Each learner × concept pair has a support level `S3 → S0`:

| Level | Support |
|---|---|
| S3 | Full interactive visual + hints |
| S2 | Static diagram, no hints |
| S1 | Visual only on request, and requesting it is recorded |
| S0 | Exam conditions, no visual |

Promotion needs two consecutive correct unaided items. A failure drops one level, never straight to S3. Timed mocks are always S0. The dashboard shows learners their own progression toward S0 as the goal.
