# Asmanjas Architecture

Asmanjas is structured as a modular monolith with a React + Vite + TypeScript frontend and a FastAPI + PostgreSQL + SQLAlchemy 2.x backend.

- **Backend (`backend/app/`):**
  - `routers/`: Thin HTTP controllers under `/api/v1` (`auth`, `users`, `books`, `chapters`, `diary`, `publishing`, `library`, `reading`, `reviews`, `community`, `music`, `recommendations`, `exports`, `subscriptions`, `audiobooks`, `ai`, `dashboard`).
  - `services/`: Business logic, transaction boundaries, ownership checks, and SQL queries.
  - `models/`: Typed SQLAlchemy 2.x ORM models tracked by Alembic migrations.
  - `core/`: Configuration (`config.py`), Argon2/JWT (`security.py`), Fernet diary encryption (`encryption.py`), error handlers (`errors.py`), rate limiting (`rate_limit.py`), storage abstraction (`storage.py`), and TTS provider abstraction (`tts_provider.py`).
- **Frontend (`frontend/src/`):**
  - `api/`: Axios client with Bearer token interceptor + TanStack Query hooks.
  - `context/`: `AuthContext`, `ThemeContext`, `ToastContext`.
  - `components/editor/`: Tiptap rich-text editor, `@dnd-kit` chapter sidebar, `AiSuggestionPanel`, `DictationButton`, `TranscriptReview`.
  - `workers/whisperWorker.ts`: On-device Whisper ONNX speech recognition via `@huggingface/transformers`.
