# LEIE: infrastructure audit

Date: 1 January 2027. Based on the repository at `51e014d` and read-only views of the Cloudflare account.
Labels: VERIFIED, PARTIAL, PROPOSED, INFERRED, BLOCKED, as the directive defines them.

## 1. Verified: existed and works in code and tests
| Component | Where |
|---|---|
| One login system (Supabase Auth) and administrator permissions | `platform_administrators`, `private.has_platform_permission` |
| Curriculum topics, prerequisites and a two-person review | `competencies`, `competency_frameworks`, `import_competency_framework`, `CurriculumPanel.tsx` |
| AI gateway with consent, exam lockout, daily limits and several providers | `supabase/functions/learnora-ai` |
| Exam papers with a rights gate (original, licensed, link only) | `exam_papers`, `exam_paper_items`, `PassWorkspace.tsx` |
| Audit log and notifications | `audit_events`, `user_notifications` |

## 2. Partially implemented before this work
| Component | What was there | What was missing |
|---|---|---|
| Knowledge library | `knowledge_sources`, `knowledge_chunks`, English word search | Meaning search, page references, versions, origin |
| Educator material upload | `learnora-knowledge-ingest`, pasted text | Files, scanning, extraction |
| AI citations | Title and link | Institution, year, page, verification |
| The "agents" the directive names | Modes of one gateway: tutor, teacher, practice, study plan, science, ChemLab. Recovery paths and exam practice are database features. | They are not separate agents. None was created, to avoid a competing AI system. |

## 3. Missing before this work
Source connectors, a scheduler, a Learnora background Worker, a Learnora R2 bucket, OCR, antivirus, vector search, document versions and change detection.

## 4. Existing components changed
- `knowledge_sources`, `knowledge_chunks` and `exam_papers` gained columns. Nothing was removed.
- `learnora-ai` also searches approved official text. If the new functions are absent it behaves as before.
- Platform administration gained a second view. The review queues are unchanged.
- CI uses the PostgreSQL 17 image that includes the vector extension.

## 5. Risks found and how they are handled
| Risk | Handling |
|---|---|
| The repository is public | No secret is in it. Keys are Worker or GitHub secrets. |
| Official files could carry scripts or hidden instructions | Safety scan, quarantine, antivirus, and document text treated as quoted data |
| Being public does not mean reuse is allowed | Terms start as "not known". Until a person records permission, only links are published. |
| Learner records at EMIS | The connector reads published statistics pages only and excludes learner-record links |

## 6. Blockers
See `07-verification-report.md`.
