# Subsystems: Audiobooks, Recommendations & Subscriptions

## Audiobook Generation
- Configured via `TTS_API_KEY`, `TTS_BASE_URL`, and `TTS_MODEL` in `backend/.env` (`app/core/tts_provider.py`).
- Audio files are stored via `StorageBackend` (`app/core/storage.py`, local `storage/` or S3 when `STORAGE_BACKEND=s3` + `boto3` credentials are configured).
- If `TTS_API_KEY` is unset, `/api/v1/audiobooks/generate` returns `503 Service Unavailable` rather than fabricating audio.

## Hybrid Recommendation Engine
- Implemented in `app/services/recommendation_service.py`.
- Combines genre preferences, content token similarity across `PublishedEdition` metadata, collaborative reader co-occurrence (`user_interactions`), and rating/review-count quality safeguards.
- Respects `user_preferences.allow_recommendations` (falls back to non-personalized popularity ranking when `false`) and never reads `diary_entries`.

## Subscriptions & Entitlements
- Plans (`free`, `pro`) and entitlements are managed in `app/services/entitlement_service.py` and enforced server-side.
- Payment webhooks verify HMAC-SHA256 signatures before activating paid subscriptions.
