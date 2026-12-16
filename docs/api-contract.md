# Asmanjas V1 API Contract

Base URL: `/api/v1` (except `GET /health` at root).

All authenticated endpoints expect `Authorization: Bearer <access_token>`.

## Error Format

Every error response uses a consistent JSON envelope:

```json
{
  "error": {
    "code": "not_found",
    "message": "Book not found"
  }
}
```

| HTTP Status | `error.code` | When |
| --- | --- | --- |
| `400` | `bad_request` | Empty required text, oversized chapter (> 1 MB) or AI input (> `AI_MAX_INPUT_CHARS`), invalid reorder IDs, empty book submission, blank rejection reason |
| `401` | `unauthorized` | Missing, invalid, or expired JWT; invalid login credentials |
| `403` | `forbidden` | Non-admin on admin route, AI disabled for user, admin approving own book, author reviewing own book |
| `404` | `not_found` | Resource does not exist or belongs to another user (private books/chapters) |
| `409` | `conflict` | Duplicate email, duplicate review, editing/deleting locked book/chapter, double approve/reject |
| `422` | `validation_error` | Pydantic request validation failure (short password, invalid Tiptap JSON, rating out of 1..5, etc.) |
| `429` | `rate_limit_exceeded` | Per-user AI rate limit exceeded (includes `Retry-After` header) |
| `502` | `ai_provider_error` | Upstream AI gateway failure or malformed response |
| `503` | `service_unavailable` | `AI_API_KEY` not configured |
| `503` | `db_unavailable` | Database connectivity check failed on `/health` |
| `504` | `ai_timeout` | Upstream AI gateway timed out after retry |

---

## Health

### `GET /health`
Public. Checks DB connectivity (`SELECT 1`).
- **Response `200`:** `{"status": "ok", "db": "ok"}`

---

## Auth

### `POST /api/v1/auth/register`
Public. Creates a `"user"` account (email lowercased, password min 8 chars).
- **Request:** `{"name": "Ananya Verma", "email": "ananya@example.com", "password": "strongpassword123"}`
- **Response `201`:** `{"access_token": "<jwt>", "token_type": "bearer", "user": {"id": "<uuid>", "name": "Ananya Verma", "email": "ananya@example.com", "role": "user", "bio": "", "ai_enabled": true, "created_at": "..."}}`

### `POST /api/v1/auth/login`
Public.
- **Request:** `{"email": "ananya@example.com", "password": "strongpassword123"}`
- **Response `200`:** Same shape as `/auth/register`.

### `GET /api/v1/auth/me`
Auth required.
- **Response `200`:** `UserOut`

---

## Users

### `PATCH /api/v1/users/me`
Auth required. Updates `name` and/or `bio`.
- **Request:** `{"name": "Ananya V.", "bio": "Fiction writer"}`
- **Response `200`:** `UserOut`

### `PATCH /api/v1/users/me/settings`
Auth required. Persists `ai_enabled`.
- **Request:** `{"ai_enabled": false}`
- **Response `200`:** `UserOut`

### `GET /api/v1/users/{user_id}`
Public. Returns public-safe author info (`id`, `name`, `bio`, `created_at` — never email or password hash).

---

## Books (Private Author Workspace)

### `POST /api/v1/books`
Auth required. Creates a `draft` book.
- **Request:** `{"title": "Monsoon Letters", "description": "Stories", "genre": "Literary"}`
- **Response `201`:** `BookOut`

### `GET /api/v1/books/my`
Auth required. Lists the current user's books ordered by `updated_at` descending.
- **Response `200`:** `list[BookOut]`

### `GET /api/v1/books/{book_id}`
Auth required (owner only; returns `404` otherwise). Includes `status`, `rejection_reason`, and ordered `chapters`.
- **Response `200`:** `BookDetailOut`

### `PATCH /api/v1/books/{book_id}`
Auth required (owner only; editable only in `draft` or `rejected`, else `409`).
- **Request:** `{"title": "New Title", "description": "...", "genre": "..."}`
- **Response `200`:** `BookOut`

### `DELETE /api/v1/books/{book_id}`
Auth required (owner only; deletable only in `draft` or `rejected`, else `409`).
- **Response `204`:** Empty body.

---

## Chapters

### `POST /api/v1/books/{book_id}/chapters`
Auth required (owner only, editable status only). Auto-assigns 1-based `position`.
- **Request:** `{"title": "Chapter 1", "content": {"type": "doc", "content": []}}` (`content` optional)
- **Response `201`:** `ChapterOut`

### `PATCH /api/v1/chapters/{chapter_id}`
Auth required (owner only, editable status only). Updates chapter title.
- **Request:** `{"title": "Updated Chapter Title"}`
- **Response `200`:** `ChapterOut`

### `PUT /api/v1/chapters/{chapter_id}/content`
Auth required (owner only, editable status only). Lightweight autosave: validates Tiptap JSON (`type == "doc"`, `content` is a list) and 1 MB max size, updates `word_count` and `updated_at`.
- **Request:** `{"content": {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Hello world"}]}]}}`
- **Response `200`:** `{"word_count": 2, "updated_at": "2026-12-04T17:00:00Z"}`

### `PATCH /api/v1/books/{book_id}/chapters/reorder`
Auth required (owner only, editable status only). Reorders all chapters in one transaction.
- **Request:** `{"chapter_ids": ["<uuid-2>", "<uuid-1>"]}`
- **Response `200`:** `list[ChapterOut]`

### `DELETE /api/v1/chapters/{chapter_id}`
Auth required (owner only, editable status only). Deletes chapter and compacts remaining positions to `1..N`.
- **Response `204`:** Empty body.

---

## Publishing & Admin Review

### `POST /api/v1/books/{book_id}/submit`
Auth required (owner only). Requires `draft` or `rejected` status and at least one chapter with content. Moves book to `pending_review` and creates a `pending` `PublicationRequest`.
- **Response `201`:** `PublicationRequestOut`

### `GET /api/v1/admin/publications/pending?page=1&page_size=20`
Admin required. Oldest-first paginated queue.
- **Response `200`:** `{"items": [...], "total": 1, "page": 1, "page_size": 20}`

### `GET /api/v1/admin/publications/{request_id}`
Admin required. Full submitted book metadata and chapters.
- **Response `200`:** `PublicationDetailOut`

### `POST /api/v1/admin/publications/{request_id}/approve`
Admin required (cannot approve own book -> `403`). Row-locked single transaction creating an immutable `PublishedEdition` snapshot and setting book status to `published`.
- **Response `200`:** `PublishedEditionOut`

### `POST /api/v1/admin/publications/{request_id}/reject`
Admin required. Requires non-empty `reason`. Moves book back to `rejected` so the author can revise and resubmit.
- **Request:** `{"reason": "Please expand chapter 1."}`
- **Response `200`:** `PublicationRequestOut`

---

## Public Library

### `GET /api/v1/library/books?q=&genre=&sort=newest&page=1&page_size=20`
Public. Reads only `published_editions`. `sort` is `newest` or `title`; `page_size` max `50`.
- **Response `200`:** `{"items": [{"id": "<book_id>", "title": "...", "author_id": "...", "author_name": "...", "genre": "...", "description": "...", "version": 1, "published_at": "...", "average_rating": 4.5, "review_count": 2}], "total": 1, "page": 1, "page_size": 20}`

### `GET /api/v1/library/books/{book_id}`
Public. Returns published metadata, public-safe `author`, `average_rating`, `review_count`, and chapter summaries (`position`, `title`, `word_count` — no content).

### `GET /api/v1/library/books/{book_id}/chapters/{chapter_number}`
Public. Returns chapter `content` from the immutable `PublishedEdition` snapshot.

---

## Reviews

### `POST /api/v1/books/{book_id}/reviews`
Auth required. Published books only; not your own book (`403`); one per user per book (`409`); `rating` 1..5; `text` max 2000 chars.
- **Request:** `{"rating": 5, "text": "Evocative and concise."}`
- **Response `201`:** `ReviewOut`

### `GET /api/v1/library/books/{book_id}/reviews?page=1&page_size=20`
Public. Paginated reviews with `reviewer_name`.

---

## AI Assistance

### `POST /api/v1/ai/grammar`
### `POST /api/v1/ai/improve`
### `POST /api/v1/ai/fix-transcript`
Auth required. Requires `user.ai_enabled == true` (`403` otherwise), non-empty text <= `AI_MAX_INPUT_CHARS`, per-user sliding-window rate limit (`AI_REQUESTS_PER_MINUTE`). Never mutates database state.
- **Request:** `{"text": "He go to school.", "language": "English"}` (`language` optional)
- **Response `200`:** `{"original": "He go to school.", "suggestion": "He goes to school."}`

---

## Dashboards

### `GET /api/v1/dashboard/me`
Auth required. SQL `GROUP BY` counts (`total_books`, `draft_count`, `pending_review_count`, `published_count`, `rejected_count`) and up to 5 `recent_books`.

### `GET /api/v1/admin/dashboard`
Admin required. SQL `GROUP BY` counts (`pending_count`, `approved_count`, `rejected_count`) and up to 5 `oldest_pending` requests.
