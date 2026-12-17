# Security & Privacy

- **Password Hashing & Tokens:** Argon2 (`argon2-cffi`) for passwords; HS256 JWT access tokens (`PyJWT`) with `exp`.
- **Authorization:** Every private resource (`books`, `chapters`, `diary_entries`, `bookmarks`) enforces `owner_id == current_user.id` server-side and returns `404` to non-owners. Admin endpoints enforce `require_admin` (`403` for normal users) and block admin self-approval.
- **Diary Encryption at Rest:** `diary_entries.content_encrypted` is encrypted using Fernet (`cryptography`) before persistence. Neither admins nor public search/recommendations can read diary entries.
- **On-Device Audio Privacy:** Microphone audio is processed exclusively in the browser (`whisperWorker.ts`) and never transmitted to the backend or third-party STT APIs.
- **Webhook Security:** `/api/v1/subscriptions/webhook` verifies HMAC-SHA256 signatures (`X-Webhook-Signature`) using `PAYMENT_WEBHOOK_SECRET`.
