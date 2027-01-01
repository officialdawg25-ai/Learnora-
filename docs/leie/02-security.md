# LEIE: security assessment

| Area | Control | Checked by |
|---|---|---|
| Table access | Row security on every new table; people and the service key have no direct write | `130_leie.sql`, `pipeline.test.ts` |
| Roles | `sources:view`, `sources:manage`, `sources:verify`, checked inside each function | `pipeline.test.ts` |
| Skipping approval | A constraint and the step rules refuse it | both |
| Audit | Events and decisions cannot be edited or deleted | `pipeline.test.ts` |
| Keys | Service key only in Worker secrets; not in logs, `/health` or errors | `worker.test.ts` |
| Runner | Own token (at least 32 characters), constant-time check, fixed list of functions, cannot write originals | `worker.test.ts` |
| Stored originals | Needs the administrator's own sign-in; unsafe files never open; each visit is recorded | `worker.test.ts` |
| Fetching | Only each connector's own hosts, including after redirects; size and time limits | `engine.test.ts` |
| Harmful files | Scripts, launch actions, embedded files and archive bombs rejected; ClamAV afterwards; a late hit withdraws the document | `engine.test.ts`, `tools.test.ts`, `pipeline.test.ts` |
| Hidden instructions in documents | Quoted as data, cannot close the quotation or forge a source label | `official_test.ts` |
| Privacy | The AI access log holds who, which feature and which documents. It does not hold the question. | migration |

## What remains
- A model can still be misled by text it is shown. The controls reduce this risk; human approval is the main defence.
- OCR of equations is unreliable. Such documents are flagged for checking against the scan.
- No outside penetration test has been done.
- POPIA review by a qualified person has not been done. This document is not a claim of compliance.
