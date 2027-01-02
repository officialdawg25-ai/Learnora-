# LEIE: verification report

Date: 2 January 2027. Labels as in the directive: VERIFIED, PARTIAL, PROPOSED, INFERRED, BLOCKED.

**In one line: the database, the administrator screens and the private file store are live. The monitor itself is not deployed, because it needs keys that only the owner can create. No official document has been published to learners.**

## What changed on 2 January 2027
| | Status | Evidence |
|---|---|---|
| Database updates | VERIFIED live | Database release run 53329428851: checked first, applied, compared with the tested copy, no checked table lost rows |
| Access by people who are not signed in | VERIFIED live | The new tables and functions answer "permission denied" |
| R2 bucket | VERIFIED: created, empty, private by default | `learnora-official-sources` |
| SAQA connection | VERIFIED from GitHub with full certificate checking | Run 53329999603. SAQA's server leaves out its issuer's certificate. The runner gets it from the issuer and checks it |
| Umalusi | PARTIAL | Answers the development environment. Does not answer GitHub's machines. Not yet tried from Cloudflare |
| Limpopo | BLOCKED | Does not answer GitHub or the development environment. Not yet tried from Cloudflare |
| The monitor (Worker) | BLOCKED | Needs the three GitHub secrets in `03-environment.md` |

"Local" below means: the real website, the real engine and the real database migrations, but a throwaway PostgreSQL database and a folder instead of R2. Approvals and the "permitted" setting in that test were made by a made-up user. They are not real approvals or permissions. No official file is in this repository.

## Each source
| | DBE curriculum | DBE NSC | DBE EMIS | Umalusi | SAQA | Limpopo |
|---|---|---|---|---|---|---|
| Connector exists | Yes | Yes | Yes | Yes | Yes | Yes |
| Discovery | VERIFIED locally: 342 links | VERIFIED locally: 10,842 links to papers and memoranda, 120 on the information pages | VERIFIED locally: 34 links | PARTIAL: 65 links; two inner pages were unavailable | PARTIAL: connection verified; discovery waits for the monitor | BLOCKED: no answer from either test network |
| Retrieval | VERIFIED locally: 1 file | VERIFIED locally: 6 files in the final run | Not tried | Not allowed by its terms | BLOCKED | BLOCKED |
| Processing | VERIFIED locally | VERIFIED locally, scans included | Not tried | No files | No files | No files |
| Review and approval | VERIFIED locally with a test user | VERIFIED locally with a test user | Not tried | No files | No files | No files |
| Indexing | VERIFIED locally: link only; text only under a test permission | Same | Not tried | No files | No files | No files |
| AI retrieval | PARTIAL: search returns passages and pages; no live AI answer | Same | Not tried | No files | No files | No files |
| Ongoing automation | BLOCKED: the Worker is not deployed | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED |
| Access or licence limits | All rights reserved; permission must be decided | Same | Same; no learner records | Written consent needed | Terms not read | Terms not read |

Each count is one check on one day. Some files are linked from more than one page.

## Real files read
| File | Pages | Read by | Result |
|---|---|---|---|
| Mathematics P1, November 2025 | 12 | OCR | Grade 12 question paper, paper 1. Flagged: check equations against the scan |
| Mathematics P2, November 2025 | 15 | OCR | Grade 12 question paper, paper 2. Same flag |
| Mathematics P1 marking guideline | 21 | Text layer | Matched to P1 only. Flagged: fractions split over lines |
| Mathematics P2 marking guideline | 26 | Text layer | Matched to P2 only. Same flag |
| Afrikaans FAL P1, November 2025 | 17 | Text layer | Grade 12 question paper |
| Mathematics examination guidelines, 2021 | 16 | Text layer | 29 proposed topics, 9 requirements |
| CAPS Mathematics, Grades 10 to 12 | 62 | Text layer | 53 proposed topics, 76 requirements. No year was found, so none is claimed |

OCR misreads some equations: `5x²` came out as `5x’`. Topics and requirements are proposals. No educator has checked them.

## Faults that only the real site showed, now fixed and tested
1. Long lists were refused, so they are now saved in parts.
2. Each file was listed twice, as a view link and a download link.
3. The exam year was missed when it appeared only in the page title.
4. Symbol-font mathematics was unreadable.
5. A clean paper was rejected because chance bytes in a picture spelled `/JS`.
6. Headings on covers were ignored, so memoranda had no grade and no match.
7. A question heading lost in a scan gave the wrong question in a citation. Now the right question, or only the page, is named.
8. Formula fragments were taken as section headings.
9. Certificate faults were reported only as "could not be reached".

## Acceptance scenario
| Step | Status | Evidence or blocker |
|---|---|---|
| 1. A source publishes a document | VERIFIED | The November 2025 papers are on the DBE site |
| 2. The connector detects it | VERIFIED locally | A check run by hand, not by the schedule |
| 3. Retrieval by an authorised mechanism | PARTIAL | Public links, slow requests. A person must still decide what the terms allow |
| 4. Original stored in R2 | BLOCKED | The bucket exists. The Worker that writes to it is not deployed |
| 5. Content hash | VERIFIED locally | SHA-256 |
| 6. Extraction | VERIFIED locally | Equations need checking |
| 7. Classified as Grade 12 Mathematics | VERIFIED locally | Papers, memoranda and guidelines |
| 8. Topics and outcomes | PARTIAL | Proposals, for curriculum documents and guidelines only |
| 9. Mapped to the curriculum version | PARTIAL | Needs a person to confirm topics and a published framework |
| 10. Provenance and version | VERIFIED locally | |
| 11. Verification by policy | VERIFIED locally | No real reviewer has approved anything |
| 12. Approved content indexed | VERIFIED locally | Link only until the terms permit more |
| 13. The Mathematics tutor retrieves it | PARTIAL | Search tested on real text; the tutor's code tested with fixtures |
| 14. The tutor explains it | BLOCKED | Needs an approved document and permission |
| 15. Source and page can be opened | PARTIAL | Shown in browser tests with fixtures |
| 16. The admin screen shows real history | PARTIAL | History is recorded; the screen was tested with saved database answers |
| 17. Previous version kept | PARTIAL | Tested with fixtures; no real revision has been seen |
| 18. Audit log | VERIFIED locally | |

**The scenario has not been passed in production, so LEIE is not accepted as complete.**

## The 21 deliverables
| | Deliverable | Status |
|---|---|---|
| 1, 2 | Audit, architecture | VERIFIED: `00`, `01` |
| 3 | Connectors | PARTIAL: see the source table |
| 4 | Migrations | VERIFIED live. `20270102180000_leie_runner_sources.sql` is live too (run 53335025230) |
| 5 | R2 | PARTIAL: the bucket exists; the code is tested in a local Worker |
| 6, 7 | Processing, OCR | VERIFIED locally |
| 8 | Classification | VERIFIED locally on the files above |
| 9 | Mapping | PARTIAL: proposals only |
| 10 | Versions and changes | PARTIAL: fixtures only |
| 11 | Meaning search | PARTIAL: word search on real text; vector search with test vectors, not the live AI service |
| 12 | AI integration | PARTIAL: tested with fixtures |
| 13 | Source Intelligence Centre | PARTIAL: tested in a browser on desktop and phone sizes. Live; shows every source as not checked |
| 14 | Approval workflows | VERIFIED locally |
| 15 | Monitoring and logging | PARTIAL: not running |
| 16 | Automated tests | VERIFIED: 27 engine, 26 pipeline, 3 tool and 4 Worker tests, database checks and browser tests |
| 17 to 20 | Security, deployment, variables, runbook | VERIFIED as documents: `02` to `05` |
| 21 | This report | PARTIAL: there is no production deployment to verify |

Antivirus was tested with a test signature only. None of the real files has had a ClamAV scan.

## Blockers
| Blocker | Who can remove it |
|---|---|
| The live database cannot be reached from here, so three migrations wait | The owner of the Learnora Supabase project |
| No Cloudflare deploy token or Worker secrets | The owner of the Cloudflare account |
| Permission to keep copies, index, quote or show text | A responsible person, with the DBE and Umalusi |
| SAQA's certificate | SAQA |
| Limpopo's connection | To be tried again from the deployed Worker |
| Topic mapping | A curriculum educator |

After the first two are removed, follow `04-deployment.md`, then repeat the scenario in staging.
