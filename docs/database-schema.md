# Database Schema Overview

All tables use UUID primary keys (except `user_preferences.user_id` FK PK) and timezone-aware timestamps managed via Alembic migrations in `backend/alembic/versions/`.

- **Identity & Preferences:** `users`, `user_preferences`
- **Writing & Publishing:** `books`, `chapters` (JSONB Tiptap doc, deferrable unique `(book_id, position)`), `publication_requests`, `published_editions` (immutable JSONB `snapshot`, unique `(book_id, version)`)
- **Private Diary:** `diary_entries` (`content_encrypted` Fernet ciphertext, `entry_date`, `mood`, `tags`)
- **Reading:** `reading_progress`, `bookmarks`, `favourites`
- **Community:** `reviews` (unique `(user_id, book_id)`, rating 1..5), `comments` (threaded via `parent_id`), `follows`, `notifications`, `reports`
- **Music:** `music_tracks`, `playlists`, `playlist_tracks`
- **Recommendations:** `user_interactions`, `user_genre_preferences`
- **Audiobooks & Monetisation:** `audiobooks`, `audiobook_chapters`, `audiobook_playback_progress`, `subscription_plans`, `subscriptions`, `payments`, `admin_audit_logs`
