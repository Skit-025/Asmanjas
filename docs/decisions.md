# Architecture Decisions (Asmanjas V1)

## 1. Immutable Snapshots (`PublishedEdition`)
When an admin approves a `PublicationRequest`, the backend copies the book's metadata and all ordered chapters into a JSONB `snapshot` on `published_editions` inside a single `FOR UPDATE` row-locked transaction. The public library reads exclusively from `published_editions`, guaranteeing that drafts, pending submissions, and rejected edits can never leak to readers or alter a published edition.

## 2. Modular Monolith
The backend is structured as a single FastAPI application with clear internal boundaries (`routers/` for HTTP, `services/` for business rules and SQL, `models/` for ORM tables, `schemas/` for Pydantic I/O, and `core/` for security, errors, prompts, and rate limiting). This avoids premature microservice, Redis, or Celery complexity while keeping modules cleanly separated.

## 3. Local Browser Dictation
Voice dictation runs locally in the user's browser. The backend never receives audio files and exposes no speech-to-text endpoint, keeping latency, bandwidth, and infrastructure footprint minimal.

## 4. Single OpenAI-Compatible AI Gateway
All AI features (`grammar`, `improve`, `fix-transcript`) go through one OpenAI-compatible `POST {AI_BASE_URL}/chat/completions` call in `services/ai_service.py` via `httpx.AsyncClient`. Provider API keys remain strictly on the backend and are never logged or returned. AI endpoints only return suggestions; they never write to chapter records.

## 5. Persistent Per-User `ai_enabled` Setting
`users.ai_enabled` (default `True`) is stored in PostgreSQL and enforced server-side on every AI endpoint (`403 Forbidden` when disabled). The frontend also uses this setting to decide whether raw dictation transcripts are sent to `/ai/fix-transcript` or edited manually.

## 6. Published Books Are Read-Only in V1
Once a book is `published`, its metadata and chapters are locked against edits and deletion. Supporting new editions of an already-published book is deferred to V2.
