# Asmanjas

**A creative space for writers, readers, and listeners.**

Asmanjas is a full-stack literary platform built with **FastAPI + PostgreSQL + SQLAlchemy + Alembic** on the backend and **React + TypeScript + Vite + Tailwind CSS** on the frontend. Authors can write, format, dictate, narrate into audiobooks, and publish books; readers can read in desktop two-page spreads or mobile single-page view with customizable trim layouts; and writers can listen to curated or personal music seamlessly across the Studio and Private Diary.

---

## Key Features

### 1. Author Writing Studio
- **Rich-Text Chapter Editor:** Powered by Tiptap with automatic chapter saving, word counts, and chapter reordering.
- **Book Trim Sizes & Reference:** Authors choose their book's trim layout (with an in-modal visual reference guide) when creating a book.
- **Voice Dictation:** Real-time speech-to-text dictation (`useDictation`) directly into the chapter editor.
- **AI Writing Assistant:** Toggleable AI suggestions and continuation tools scoped per user/editor session.
- **Publishing & Moderation Workflow:** Authors submit books for publication; admins review, approve, or request revisions before publishing immutable `PublishedEdition` snapshots.

### 2. Responsive Book Reader
- **Desktop 2-Page Book Spread (`lg+`):** Realistic book spread with 3D page-flip animations, optional page-flip sound, keyboard navigation (`←` / `→`), and fullscreen reading.
- **Smartphone Single-Page View (`< lg`):** Automatically switches to **1 page at a time** on mobile and tablet viewports with word-wrapped, overflow-safe typography so text fits cleanly without horizontal scrolling.
- **Reader Customization:** Readers can switch trim layouts, font families, and font sizes (`sm`–`xl`), browse the Table of Contents drawer, bookmark progress, and view AI-powered next-book suggestions.

### 3. Audiobooks & Narration
- **Automated Chapter Narration:** Generate multi-chapter MP3 audiobooks from published book editions using TTS speech synthesis (`synthesize_speech`) with selectable `voice_id` and `language`.
- **Chapter-by-Chapter Audio Streaming:** Public `/audiobooks` catalogue with per-chapter audio streaming (`/api/v1/audiobooks/{id}/chapters/{chapter_number}/audio`).
- **Playback Controls & Progress:** Variable playback speed (`0.75x`, `1x`, `1.25x`, `1.5x`, `2x`), chapter switching, and persistent playback position tracking (`/api/v1/audiobooks/{id}/progress`).

### 4. Studio Music Player & Personal Music Library
- **Persistent Mini-Player:** Accessible via the headphone **Music** button in the top navigation (when signed in), the Writing Studio, and the Private Diary. Playback persists while switching chapters, books, or diary entries, and stops/clears immediately on sign-out.
- **Admin's Choice (Curated Playlists):**
  - Folder-backed curated collections (`Admin's Choice`, `Musician's Special (Admin's Frnd)`, `Devanshu's Choices`, `Ashish's Choice`) organized by genre (`Romantic`, `Feel good`, `Vibing`) plus standalone genre folders (`Sad`, `Odia`, `English`).
  - Passphrase-gated for standard users (`POST /api/v1/music/admin-choice/unlock`, cleared on logout) and automatically unlocked for admins.
  - Fast infinite-scroll loading (100 tracks per batch), random-start playlist playback, non-repeating Shuffle with history-aware Previous/Next, and Repeat (`Off` / `All` / `One`).
- **My Library (Personal Uploads & Playlists):**
  - Upload personal audio files (`MP3`, `WAV`, `M4A/AAC`, `OGG`, `FLAC`) with magic-byte format verification, per-user storage quotas, private signed streaming URLs, metadata/cover editing, custom playlists, and playback history.
  - Optional Spotify OAuth 2.0 integration (requires an active Spotify Premium account on the app owner's Spotify Developer account per Spotify Web API policy).

### 5. Private Encrypted Diary
- Encrypted-at-rest personal journal entries with search, mood/tag filters, autosave, and integrated Studio mini-player support.

### 6. Authentication, Subscriptions & Admin Dashboard
- **Authentication:** Google OAuth onboarding + email/password login with strong-password enforcement (8+ characters, no spaces, 1 uppercase, 1 lowercase, 1 number, 1 special character).
- **Admin Dashboard:** Publication review queue, reported content moderation, curated music management, and **User Management** (search, suspend/unsuspend, and delete users).

---

## Tech Stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL (`psycopg`), PyJWT, `cryptography` (Fernet), `httpx`, Pillow, `pytest`.
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Axios, Tiptap.

---

## Project Structure

```text
Asmanjas/
├── backend/
│   ├── alembic/                 # Database migrations
│   ├── app/
│   │   ├── core/                # Config, security, encryption, dependencies, storage
│   │   ├── db/                  # SQLAlchemy base & session
│   │   ├── models/              # User, Book, Chapter, Diary, Music, Platform, etc.
│   │   ├── routers/             # API endpoints (/api/v1/*)
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── services/            # Business logic (auth, books, audiobooks, music, etc.)
│   │   └── tests/               # Pytest test suite
│   ├── storage/                 # Local object storage (audiobooks, music, covers)
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/                 # Typed API clients & TanStack Query hooks
│   │   ├── components/          # Layout, editor, reader, and music components
│   │   ├── context/             # Auth, Theme, Toast, and MusicPlayer providers
│   │   ├── pages/               # App routes (Studio, Reader, Audiobooks, Diary, Music, Admin)
│   │   └── types/               # TypeScript & OpenAPI-generated types
│   └── package.json
└── README.md
```

---

## Getting Started

### Prerequisites
- Python 3.12+
- Node.js 18+
- PostgreSQL 15+

### 1. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with DATABASE_URL, JWT_SECRET_KEY, and optional OAuth/TTS keys
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

### 3. Running Tests & Build
```bash
# Backend tests
cd backend
python -m pytest -v

# Frontend production build & typecheck
cd frontend
npm run build
```
