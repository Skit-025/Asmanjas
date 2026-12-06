# Asmanjas

**A creative space for writers, readers, and listeners.**

Asmanjas is a full-stack literary, publishing, and audio platform built with **FastAPI + PostgreSQL + SQLAlchemy + Alembic** on the backend and **React 18 + TypeScript + Vite + Tailwind CSS** on the frontend. Authors can write, format, dictate on-device, and publish books; readers can read in realistic desktop two-page spreads or mobile single-page view; listeners can enjoy pre-generated neural audiobooks with synchronized word-by-word highlighting or clone their own voice for 3 hours; and writers can play curated or personal music seamlessly across the Studio and Private Diary.

---

## Table of Contents

1. [Key Features (A–Z)](#key-features-az)
2. [System Architecture & Flow Diagrams](#system-architecture--flow-diagrams)
3. [Tech Stack](#tech-stack)
4. [Folder Structure](#folder-structure)
5. [How Core Workflows Function](#how-core-workflows-function)
6. [Clone & Local Setup Guide](#clone--local-setup-guide)
7. [Running Tests & Production Build](#running-tests--production-build)

---

## Key Features (A–Z)

### 1. Author Writing Studio
- **Rich-Text Chapter Editor:** Powered by **Tiptap** (`@tiptap/react`) with chapter reordering (`@dnd-kit`), automatic chapter saving, and live word counts.
- **Book Trim Sizes & Cover Upload:** Authors select a book trim layout (with an in-modal visual reference guide) and upload cover images.
- **On-Device Voice Dictation:** Browser-based speech-to-text dictation running via `@huggingface/transformers` in a dedicated Web Worker (`src/workers/whisperWorker.ts`) directly into the active chapter.
- **Opt-In AI Writing Assistant:** Toggleable grammar/improvement suggestions scoped per user/editor session.
- **Publishing & Listening Configuration:** Authors can enable audiobook narration and choose a default voice (or preview a 10s cloned voice) during submission, or toggle/update listening anytime after publication.

### 2. Responsive Book Reader (`Library`)
- **Desktop 2-Page Spread (`lg+`):** Realistic open-book spread with 3D page-turn animations (`book-leaf-flip-next` / `book-leaf-flip-prev`), optional page-flip sound, side `‹` / `›` buttons, and keyboard (`←` / `→`) navigation across both pages and chapters.
- **Mobile Single-Page View (`< lg`):** Automatically switches to **1 page at a time** on phones and tablets with overflow-safe typography.
- **Reader Customization:** Readers can customize trim size, font family (`Lora`, `Inter`, Google Fonts), font size (`sm`–`xl`), browse the Table of Contents drawer, manage bookmarks, leave star ratings/reviews, and get AI-powered next-book suggestions.

### 3. Audiobooks, Neural Narration & Ephemeral Voice Cloning
- **Library-Style Audiobook Catalog:** Matches the Library layout with cover art, genre filters, search, star ratings, and instant **▶ Play** right from the card in the Author's or Admin's chosen voice—or click any card to open the full Book Reader & Voice Studio.
- **Book-Reader Audio Interface with Synced Highlighting:**
  - Displays the audiobook inside the 2-page desktop spread / 1-page mobile reader.
  - **60fps Word-by-Word Highlighting:** Synchronized to `<audio>` playback (`requestAnimationFrame` + syllable/punctuation-weighted word offsets) across all playback speeds (`0.75x`, `1x`, `1.25x`, `1.5x`, `2x`).
  - **Auto Page & Chapter Flipping:** Automatically triggers the 3D page-turn animation and continues reading the next page/chapter when the highlighter reaches the end of a page.
- **5 Expressive Neural Voices (Pre-Saved Per Page):**
  - `Female · narrator` (`en-US-AvaMultilingualNeural`)
  - `Female · whisper` (`en-US-EmmaNeural` soft/whisper profile)
  - `Male · angry` (`en-US-GuyNeural` intense/dramatic profile)
  - `Male · narrator 1` (`en-US-AndrewMultilingualNeural`)
  - `Male · narrator 2` (`en-US-BrianMultilingualNeural` deep resonant profile)
- **Pre-Generation Gate & Grayscale-to-Color Reveal:** When a book is published with listening enabled (or when listening is enabled by the Author/Admin), the backend pre-generates all pages across all 5 voices into disk storage (`status = "processing"` with live `pregen_done / pregen_total` progress). Until 100% ready, the card renders in **black & white** and playback is locked; once ready, it smoothly transitions to **full color** and plays with zero page-to-page pauses.
- **10-Second Ephemeral Voice Cloning (`Reverb-TTS`):** Users can record (browser 16-bit PCM `.wav`) or upload a ~10s voice clip with matching transcript text. The raw recording is used once to synthesize cloned narration and **immediately deleted**; cloned playback expires automatically after **3 hours** (`410 Gone`).
- **Ratings, Feedback & AI Recommendations:** Users can rate audiobooks (`1–5 ★`), send `+ve` / `-ve` feedback, and receive AI recommendations strictly from available audiobooks based on user profile genres and current book.

### 4. Studio Music Player & Personal Music Library
- **Persistent Mini-Player:** Accessible from the top nav (**Music**), Studio, and Private Diary; persists across route/chapter switches and clears on sign-out.
- **Admin's Choice (Curated Playlists):** Folder-backed curated collections organized by genre/mood, passphrase-gated for standard users (`POST /api/v1/music/admin-choice/unlock`) and automatically unlocked for admins.
- **Personal Library & Playlists:** Upload `MP3`, `WAV`, `M4A/AAC`, `OGG`, or `FLAC` tracks with magic-byte verification, custom playlists, shuffle/repeat, and playback history.

### 5. Private Encrypted Diary
- Encrypted-at-rest personal journal entries (Fernet / `cryptography`) with search, mood/tag filters, autosave, and Studio mini-player integration.

### 6. Authentication, Subscriptions & Admin Dashboard
- **Authentication:** Argon2 password hashing (`argon2-cffi`), JWT access/refresh tokens (`pyjwt`), and Google OAuth onboarding.
- **Admin Dashboard:** Publication approval/revision queue, reported content moderation, curated music management, audiobook listening management, and user management (search, suspend/unsuspend, delete).

---

## System Architecture & Flow Diagrams

### 1. High-Level Architecture

```mermaid
flowchart LR
    Client["React 18 + TypeScript + Vite\n(Tiptap, TanStack Query, Tailwind)"]
    Worker["Web Worker\n(@huggingface/transformers Whisper)"]
    API["FastAPI Backend (/api/v1/*)\nAuth, Books, Library, Audiobooks, Music, Diary, Admin"]
    DB[("PostgreSQL\nSQLAlchemy 2 + Alembic")]
    Storage[("Object / Local Storage\nCovers, Music, Page Audio & Hashes")]
    TTS["TTS Providers\nEdge-TTS (5 Neural Voices)\nReverb-TTS (10s Voice Cloning)"]

    Client -->|"REST + Blob Streaming (Axios)"| API
    Client <-->|"On-Device Dictation"| Worker
    API --> DB
    API --> Storage
    API --> TTS
```

### 2. Publishing & Audiobook Pre-Generation Flow

```mermaid
flowchart TD
    A["Author writes chapters in Studio"] --> B["Submit for Publication\n(Optional: Enable Listening + Voice)"]
    B --> C["Admin Reviews & Approves"]
    C --> D["Immutable PublishedEdition Created"]
    D -->|"audiobook_enabled = true\n(or Author/Admin Enables Listening)"| E["Audiobook status = 'processing'\nCard shown in Grayscale + Progress %"]
    E --> F["Background Batch Pre-Generation\nAll Pages × All 5 Neural Voices (.mp3/.wav + .hash)"]
    F --> G["100% Saved on Disk\nstatus = 'ready'"]
    G --> H["Card animates Grayscale → Full Color\nLibrary Listen & Audiobook Play Unlocked"]
```

### 3. Ephemeral 10s Voice Cloning Flow

```mermaid
sequenceDiagram
    participant U as Browser (VoiceSelectorPanel)
    participant API as FastAPI (/audiobooks/{id}/clone-session)
    participant R as Reverb-TTS
    participant FS as Ephemeral Storage (3h TTL)

    U->>U: Record 10s 16-bit PCM .wav + Transcript
    U->>API: POST ref_audio (.wav) + ref_text + page text
    API->>R: Synthesize cloned audio
    API->>API: Immediately delete raw ref_audio
    API->>FS: Save cloned audio + expires_at (now + 3h)
    API-->>U: Return clone_session_id + expires_at
    U->>API: POST /page-audio (clone_session_id)
    alt Within 3 hours
        API-->>U: Stream cloned audio
    else After 3 hours
        API->>FS: Delete session folder
        API-->>U: 410 Gone (Session expired)
    end
```

---

## Tech Stack

### Backend
- **Framework & Server:** Python 3.12+, `fastapi`, `uvicorn[standard]`
- **Database & Migrations:** PostgreSQL 15+, `sqlalchemy` (2.x), `alembic`, `psycopg[binary]`
- **Config & Validation:** `pydantic-settings`, `email-validator`
- **Auth & Security:** `argon2-cffi`, `pyjwt`, `cryptography` (Fernet diary encryption)
- **TTS & Audio:** `edge-tts` (expressive neural preset voices), `reverb-tts` + `soundfile` + `numpy` + `torch` (10s zero-shot voice cloning), Windows SAPI5 / OpenAI-compatible fallback
- **HTTP & Testing:** `httpx`, `pytest`

### Frontend
- **Core:** `react` 18.3, `react-dom` 18.3, `typescript` 5.5, `vite` 5.4
- **Routing & State:** `react-router-dom` 6.26, `@tanstack/react-query` 5, `axios`
- **Styling & Fonts:** `tailwindcss` 3.4, `postcss`, `autoprefixer`, `@fontsource/lora`, `@fontsource/inter`
- **Rich Text & DnD:** `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/extension-underline`, `@dnd-kit/core`, `@dnd-kit/sortable`
- **On-Device AI Dictation:** `@huggingface/transformers` (Whisper Web Worker)

---

## Folder Structure

```text
Asmanjas/
├── backend/
│   ├── alembic/                     # Versioned PostgreSQL migrations
│   ├── app/
│   │   ├── core/                    # Config (.env), JWT/Argon2 security, Fernet encryption,
│   │   │                            # dependencies, object storage, TTS providers (Edge-TTS & Reverb-TTS)
│   │   ├── db/                      # SQLAlchemy declarative Base & SessionLocal
│   │   ├── models/                  # ORM models (User, Book, Chapter, Publication, Diary, Music, Audiobook)
│   │   ├── routers/                 # FastAPI routers (/api/v1/auth, books, chapters, library,
│   │   │                            # reading, reviews, community, music, audiobooks, diary, ai, dashboard)
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── services/                # Business logic & background pre-generation services
│   │   ├── tests/                   # Pytest integration & feature tests
│   │   └── main.py                  # FastAPI app factory, CORS, static covers, startup warmup
│   ├── static/covers/               # Static book cover assets
│   ├── storage/                     # Local storage (audiobooks, music, uploads, ephemeral clone sessions)
│   ├── .env.example                 # Environment template
│   └── requirements.txt             # Backend Python dependencies
├── frontend/
│   ├── src/
│   │   ├── api/                     # Typed Axios API clients & React Query hooks
│   │   ├── assets/                  # Logos, illustrations, and media assets
│   │   ├── components/              # Reusable UI (common, layout, studio, library, audiobooks, music)
│   │   ├── context/                 # AuthContext, ThemeContext, ToastContext, MusicPlayerContext
│   │   ├── data/                    # Book trim sizes & Google Fonts metadata
│   │   ├── hooks/                   # Autosave, dictation, and custom hooks
│   │   ├── pages/                   # Route pages (Home, Studio, Library, Reader, Audiobooks, Music, Diary, Admin)
│   │   ├── types/                   # TypeScript & OpenAPI-generated types
│   │   ├── utils/                   # Pagination (paginateChapter.ts), page-flip sound, date formatting
│   │   └── workers/                 # Whisper on-device speech-to-text Web Worker
│   └── package.json                 # Frontend dependencies & scripts
└── README.md
```

---

## How Core Workflows Function

1. **Page Pagination Parity (`paginateChapter.ts` ↔ `_paginate_chapter_texts`):**
   - Both the frontend reader and backend audiobook pre-generator split each chapter's Tiptap JSON using identical budgets (`151` words on Page 1 to account for the Chapter title header, `210` words on subsequent pages).
   - Each pre-generated page audio file is paired with a 16-char SHA-256 `.hash` sidecar (`ch_{ch}_p_{page}.hash`) so cached audio always matches the exact words rendered on that page.
2. **Word-Level Highlight Synchronization:**
   - During playback, a `requestAnimationFrame` loop reads `audio.currentTime / audio.duration` (which automatically scales with `audio.playbackRate` at `0.75x`–`2x`) and maps progress against cumulative character + punctuation-pause weights (`getPageWordCumulativeOffsets`) with monotonic progression and zero layout-shift CSS.
3. **Curated Music Unlocking:**
   - Curated playlists under `Admin's Choice` require admins or an unlock token issued by `POST /api/v1/music/admin-choice/unlock` using `MUSIC_CURATED_UNLOCK_PASSWORD` from `backend/app/core/config.py` (or `.env`).

---

## Clone & Local Setup Guide

### Prerequisites
- **Python** 3.12+ (3.13 supported)
- **Node.js** 18+ and `npm`
- **PostgreSQL** 15+

### 1. Clone the Repository
```bash
git clone <your-repository-url> Asmanjas
cd Asmanjas
```

### 2. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
pip install edge-tts
```

Create `.env` from `.env.example` and configure your database and secrets:
```bash
# Windows PowerShell: Copy-Item .env.example .env
cp .env.example .env
```
Update `backend/.env` with at least:
- `DATABASE_URL=postgresql+psycopg://postgres:<password>@localhost:5432/asmanjas`
- `JWT_SECRET_KEY=<your-strong-random-secret>`
- `DIARY_ENCRYPTION_KEY=<fernet-or-secret-key>`

Run database migrations and start the backend server:
```bash
alembic upgrade head
python -m uvicorn app.main:app --port 8000
```
> **Note:** On startup, the backend automatically warms up any incomplete public audiobook caches in the background and preloads `Reverb-TTS` (for 10s voice cloning) in offline cache mode once downloaded.

### 3. Frontend Setup
Open a new terminal in `frontend/`:
```bash
cd frontend
npm install
npm run dev
```
The frontend dev server runs at `http://localhost:5173` and proxies/connects to the backend at `http://127.0.0.1:8000`.

---

## Running Tests & Production Build

### Backend Tests (`pytest`)
```bash
cd backend
python -m pytest -v
```
To run specific test suites:
```bash
python -m pytest app/tests/test_audiobooks_reverb.py -v
python -m pytest app/tests/test_music.py -v
```

### Frontend Typecheck & Production Build
```bash
cd frontend
npm run build
```
