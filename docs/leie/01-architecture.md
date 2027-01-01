# LEIE: architecture

```
official website --> Worker + Workflow (every 10 min) --> R2: originals, never overwritten
                          |        ^
                          v        | token-protected door
                     Supabase  <---+--- GitHub runner: OCR, antivirus (every 3 h)
                     (queue, rules, versions, search)
                          |
        +-----------------+------------------+
 Source Intelligence   learnora-ai        exam practice
 Centre (admin)        (cited answers)    (official links)
```

## Who does what
- **The database** is the queue and the rule book. A document can move only along the allowed steps, and only through functions. Even the service key cannot change these tables directly.
- **The Worker** (`services/leie/worker`) claims jobs, checks sources, retrieves files, stores originals in R2, reads text and prepares vectors.
- **The runner** (`services/leie/runner`) does what a Worker cannot: Tesseract OCR and ClamAV.
- **The engine** (`services/leie/engine`) is one library used by both and by the tests.

## Life of a document
found → waiting → retrieved → quarantine → safety check → text read → classified → topics proposed → **waiting for a reviewer** → verified → indexed → published.
Side exits: duplicate, rejected, waiting to try again, failed, superseded, archived.

Every document stops at "waiting for a reviewer". Nothing is approved automatically.

## Checking a source
- Each source is checked once in 24 hours by default. Administrators can ask for a check at any time.
- `robots.txt` is obeyed. Requests are spaced out. ETag and Last-Modified avoid repeat downloads.
- 429 and 503 wait as told. 403 is recorded as "access refused" and is not worked around.
- A page that suddenly lists nothing is treated as a changed website, never as "all documents removed".

## Versions
The SHA-256 of each file decides whether it changed. A changed file becomes a new version with a comparison of requirements and text. The old version keeps serving until the new one is approved, and both originals are kept.

## Search
`search_official_knowledge` combines word search with vector search (bge-m3, 1,024 numbers) and returns only text that is published, approved and permitted by the source's recorded terms. If the AI service is down, word search still works.

## What the AI may say
Official text reaches the model as quoted data with its institution, title, year and page. The prompt separates official text, the AI's own explanation and AI-written practice. Citations that match no source are removed. If nothing verified was found, the tutor says so.

## Main tables
`education_sources`, `source_connectors`, `source_documents`, `document_versions`, `document_passages`, `curriculum_requirements`, `curriculum_mappings`, `exam_memos`, `ingestion_jobs`, `ingestion_events`, `content_verifications`, `source_change_events`, `knowledge_access_logs`. Topics reuse `competencies`. Official papers reuse `exam_papers`.
