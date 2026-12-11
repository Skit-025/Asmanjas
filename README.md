# Asmanjas

**An AI-Full-Stack creative platform for writers, readers, and listeners.**

Asmanjas is an **AI-full-stack** literary, publishing, translation, and neural audio platform built with **FastAPI + PostgreSQL + SQLAlchemy + Alembic + Google Gemini + Neural TTS** on the backend and **React 18 + TypeScript + Vite + Tailwind CSS + On-Device Whisper** on the frontend. Authors can write, dictate offline in-browser, edit with AI grammar/style/Hindi tools, translate entire books into natural Hindi with live line-by-line pen animation, and publish books and neural audiobooks with custom background music; readers can read in realistic desktop two-page spreads or mobile single-page view; listeners can enjoy pre-generated English and Hindi audiobooks with 60fps word-by-word highlighting or 10-second ephemeral voice cloning; and writers can stream curated, personal, or Spotify music seamlessly across the Studio and Private Diary.

---

## Table of Contents

1. [AI-Full-Stack Capabilities](#ai-full-stack-capabilities)
2. [Key Features (A–Z)](#key-features-az)
3. [System Architecture & Flow Diagrams](#system-architecture--flow-diagrams)
4. [Tech Stack](#tech-stack)
5. [Folder Structure](#folder-structure)
6. [How Core Workflows Function](#how-core-workflows-function)
7. [Clone & Local Setup Guide](#clone--local-setup-guide)
8. [Running Tests & Production Build](#running-tests--production-build)

---

## AI-Full-Stack Capabilities

| Layer | AI Capability | Implementation |
| --- | --- | --- |
| **Book Translation** | Whole-book English → natural literary Hindi (Devanagari) | Google AI Studio (`TRANSLATE_KEY` / `GOOGLE_API_KEY`, Gemini models) with strict Devanagari & index validation, chapter-level streaming, live pen-writing view, and 5s auto-retry for Admin & Pro+ |
| **Inline AI Editor** | **Fix grammar**, **Improve**, **Convert to Hindi**, **Enhance Hindi** | FastAPI `/api/v1/ai/*` endpoints + `AiSuggestionPanel` word-diff review (Hindi actions gated to Admin & Asmanjas Pro+) |
| **On-Device Dictation** | Zero-server private voice-to-text typing | `@huggingface/transformers` Whisper running in `src/workers/whisperWorker.ts` |
| **Neural Audiobooks** | 5 English neural voices + 2 Hindi voices + fallback | `edge-tts` (English + `hi-IN-SwaraNeural` / `hi-IN-MadhurNeural` fallback) & Speechify (`mihika`, `kathan`) |
| **Voice Cloning** | 10-second ephemeral zero-shot voice cloning | `Reverb-TTS` / `Pocket-TTS` (`HF_TOKEN`) with immediate source deletion & 3h TTL |
| **AI Discovery** | Personalized book & audiobook recommendations | Genre, reading interaction, and catalog similarity scoring (`/api/v1/recommendations/*`) |

---

## Key Features (A–Z)

### 1. Author Writing Studio & AI Writing Tools
- **Rich-Text Chapter Editor:** Powered by **Tiptap** (`@tiptap/react`) with drag-and-drop chapter reordering (`@dnd-kit`), automatic chapter saving, page themes, and live word/page-range estimates.
- **Book Trim Sizes & Cover Upload:** Authors choose a trim layout (with an in-modal visual guide) and upload/crop covers (local or Cloudinary).
- **On-Device Voice Dictation:** Browser-based speech-to-text dictation running via `@huggingface/transformers` in a dedicated Web Worker directly into the active chapter.
- **4-Button AI Writing Suite:**
  - **Fix grammar** & **Improve** (available when AI assistance is enabled).
  - **Convert to Hindi** & **Enhance Hindi** (exclusively for **Admin** and **Asmanjas Pro+** / Studio accounts) available in both the editor toolbar and floating text-selection bubble, with word-diff preview and one-click accept.
- **Live Hindi Book Translation & Pen Animation:**
  - Authors on **Admin** or **Asmanjas Pro+** can publish Original Only, Hindi Only, or Both Versions (`POST /api/v1/books/{id}/translation-jobs`).
  - Chapters are created immediately as translation starts and streamed batch-by-batch into the Hindi draft; opening the live chapter displays `LiveTranslationWriter` with a line-by-line animated fountain pen cursor (`Watch Live Ch. N ✒️`).
  - Affected or paused translation jobs automatically retry within **5 seconds** for Admin and Asmanjas Pro+ accounts.
  - If a Hindi version is rejected by admin, revising and clicking **Resubmit for review** sends it directly back to admin review with its original book settings and audio configuration intact—no re-translation required.

### 2. Responsive Book Reader (`Library`)
- **Desktop 2-Page Spread (`lg+`):** Open-book spread with 3D page-turn animations (`book-leaf-flip-next` / `book-leaf-prev`), optional page-flip sound, `‹` / `›` buttons, and keyboard (`←` / `→`) navigation.
- **Mobile Single-Page View (`< lg`):** Automatically switches to **1 page at a time** on phones and tablets.
- **Hindi Identification & Bookmarks:** Hindi books display a transparent frosted **`HINDI`** pill next to the top-right `BookmarkMenuButton` on cover cards; readers can bookmark books or follow authors, customize fonts/trim sizes, leave star ratings/reviews, and get AI recommendations.

### 3. Audiobooks, Neural Narration, Background Music & Voice Cloning
- **Audiobook Catalog & Bookmarks:** Matches the Library layout with cover art, transparent frosted **`HINDI`** tags beside the top-right bookmark icon for Hindi-voiced audiobooks, genre filters, search, star ratings, and instant **▶ Play** from cards.
- **60fps Word-by-Word Highlighting & Auto Page Flip:** Synchronized to `<audio>` playback (`requestAnimationFrame` + syllable/punctuation-weighted offsets) across `0.75x`–`2x` speeds with automatic 3D page & chapter turns.
- **Neural Voices (English & Hindi):**
  - **English (`edge-tts`):** `Female · narrator`, `Female · whisper`, `Male · angry`, `Male · narrator 1`, `Male · narrator 2`.
  - **Hindi (`Speechify` with automatic `edge-tts` fallback):** `Mihika (Hindi · Female)` (`hi-IN-SwaraNeural`) and `Kathan (Hindi · Male)` (`hi-IN-MadhurNeural`).
- **Background Music Mixing & Listener Control:** Authors and admins can attach a background music track, adjust its volume slider, and preview narration + looping background music simultaneously before publishing. Listeners can toggle **♪ Stop Bg Music** / **🔇 Music Off** anytime during playback to hear only the narrator.
- **Pre-Generation Gate & Grayscale-to-Color Reveal:** Public audiobooks pre-generate pages into disk storage (`status = "processing"` with live progress); cards smoothly transition from grayscale to full color once ready.
- **10-Second Ephemeral Voice Cloning (`Reverb-TTS` / `Pocket-TTS`):** Record or upload a ~10s voice clip with matching transcript text; the raw sample is deleted immediately after synthesis and cloned sessions expire after **3 hours** (`410 Gone`).

### 4. Persistent Studio Music Player
- **Cross-Route Mini-Player:** Accessible from the top nav (**Music**), Studio, and Private Diary; persists across route/chapter switches and clears on sign-out.
- **30-Day Signed Stream URLs & Auto-Refresh:** Signed `/api/v1/music/stream/...` tokens carry a 30-day TTL, and `MusicPlayerContext` automatically refreshes stream URLs via `/api/v1/music/stream-url/{source}/{track_id}` if playback ever encounters an expired link.
- **Curated, Personal & Spotify Playback:** Folder-backed `Admin's Choice` playlists (passphrase-gated for standard users), personal audio uploads (`MP3`, `WAV`, `M4A/AAC`, `OGG`, `FLAC`), custom playlists, shuffle/repeat, and optional Spotify OAuth playback.

### 5. Private Encrypted Diary
- Encrypted-at-rest personal journal entries (`cryptography` Fernet) with search, mood/tag filters, autosave, and Studio mini-player integration.

### 6. Authentication, Subscriptions & Admin Dashboard
- **Authentication:** Argon2 password hashing (`argon2-cffi`), JWT access/refresh tokens (`pyjwt`), and Google OAuth onboarding.
- **Subscriptions & Entitlements:** `free`, `pro` (`Creator Pro`), and `studio` (`Studio Plus`) plans governing Pro+ AI & translation features.
- **Admin Dashboard:** Single-admin full control—publication approval/rejection (including admin's own books), cover/theme change approvals, reported content moderation, curated music management, audiobook listening & voice overrides, and user management.

---

## System Architecture & Flow Diagrams

### 1. High-Level AI-Full-Stack Architecture

```mermaid
flowchart LR
    Client["React 18 + TypeScript + Vite\n(Tiptap, TanStack Query, Tailwind)"]
    Worker["Web Worker\n(@huggingface/transformers Whisper)"]
    API["FastAPI Backend (/api/v1/*)\nAuth, Books, Library, Audiobooks, Music, Diary, AI, Admin"]
    DB[("PostgreSQL\nSQLAlchemy 2 + Alembic")]
    Storage[("Local / Cloudinary Storage\nCovers, Music, Page Audio & Hashes")]
    Gemini["Google AI Studio (Gemini)\nHindi Book Translation & AI Editor"]
    TTS["Neural TTS Providers\nEdge-TTS (EN + HI Fallback)\nSpeechify (HI) · Reverb/Pocket-TTS (Clone)"]

    Client -->|"REST + Blob Streaming (Axios)"| API
    Client <-->|"On-Device Dictation"| Worker
    API --> DB
    API --> Storage
    API --> Gemini
    API --> TTS
```

### 2. Live Hindi Book Translation & Resubmission Flow

```mermaid
flowchart TD
    A["Author clicks Translate & Publish (Pro+ / Admin)"] --> B["Draft Hindi Book + Chapters Created Incrementally"]
    B --> C["Batch Translation via Google Gemini\n(Strict Index & Devanagari Validation)"]
    C --> D["Author Opens Hindi Chapter\nLiveTranslationWriter Animates Pen Line-by-Line"]
    C -->|"Error or Pause (Pro+ / Admin)"| E["Auto-Retry After 5 Seconds"]
    E --> C
    C --> F["Submitted for Admin Review"]
    F -->|"If Rejected & Revised"| G["One-Click Resubmit\nDirect to Admin with Original Settings"]
```

### 3. Ephemeral 10s Voice Cloning Flow

```mermaid
sequenceDiagram
    participant U as Browser (VoiceSelectorPanel)
    participant API as FastAPI (/audiobooks/{id}/clone-session)
    participant R as Reverb-TTS / Pocket-TTS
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
- **Auth & Security:** `argon2-cffi`, `pyjwt`, `cryptography` (Fernet diary & token encryption)
- **AI & Translation:** Google AI Studio Gemini REST / `google-genai` (`TRANSLATE_KEY`, `GOOGLE_API_KEY`) with OpenAI-compatible secondary AI gateway
- **TTS & Audio:** `edge-tts` (English + Hindi fallback voices), `speechify-api` (Hindi voices), `reverb-tts` / `pocket-tts` + `soundfile` + `numpy` + `torch` (10s zero-shot voice cloning)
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
│   │   ├── core/                    # Config (.env), prompts, JWT/Argon2 security, Fernet encryption,
│   │   │                            # music storage, TTS providers (Edge-TTS, Speechify, Reverb/Pocket-TTS)
│   │   ├── db/                      # SQLAlchemy declarative Base & SessionLocal
│   │   ├── models/                  # ORM models (User, Book, Chapter, Publication, Diary, Music, Audiobook)
│   │   ├── routers/                 # FastAPI routers (/api/v1/auth, books, chapters, library, reading,
│   │   │                            # reviews, community, music, audiobooks, diary, ai, dashboard, publishing, subscriptions)
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── services/                # Translation, AI, publishing, audiobook, music, and entitlement services
│   │   ├── tests/                   # Pytest integration & feature tests
│   │   └── main.py                  # FastAPI app factory, CORS, static covers, startup warmup & job resume
│   ├── static/covers/               # Static book cover assets
│   ├── storage/                     # Runtime local storage (gitignored: audiobooks, music, ephemeral clones)
│   ├── .env.example                 # Environment template
│   └── requirements.txt             # Backend Python dependencies
├── frontend/
│   ├── src/
│   │   ├── api/                     # Typed Axios API clients & React Query hooks
│   │   ├── assets/                  # Logos, illustrations, and media assets
│   │   ├── components/              # Reusable UI (common, layout, editor, library, audiobooks, music)
│   │   ├── context/                 # AuthContext, ThemeContext, ToastContext, MusicPlayerContext
│   │   ├── data/                    # Book trim sizes, page themes & Google Fonts metadata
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
   - Both the frontend reader and backend audiobook pre-generator split each chapter's Tiptap JSON using identical budgets (`151` words on Page 1 to account for the chapter title header, `210` words on subsequent pages).
   - Each pre-generated page audio file is paired with a 16-char SHA-256 `.hash` sidecar (`ch_{ch}_p_{page}.hash`) so cached audio always matches the exact words rendered on that page.
2. **Word-Level Highlight Synchronization:**
   - During playback, a `requestAnimationFrame` loop reads `audio.currentTime / audio.duration` (scaling with `audio.playbackRate` at `0.75x`–`2x`) and maps progress against cumulative character + punctuation-pause weights (`getPageWordCumulativeOffsets`) with monotonic progression.
3. **Curated Music Unlocking & Stream Renewal:**
   - Curated playlists under `Admin's Choice` require admin access or an unlock token issued by `POST /api/v1/music/admin-choice/unlock`.
   - Stream tokens remain valid for 30 days and auto-refresh via `GET /api/v1/music/stream-url/{source}/{track_id}` if a queued URL expires.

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

Create `.env` from `.env.example` and configure your database and keys:
```bash
# Windows PowerShell: Copy-Item .env.example .env
cp .env.example .env
```
Update `backend/.env` with your values:
- `DATABASE_URL=postgresql+psycopg://postgres:<password>@localhost:5432/asmanjas`
- `JWT_SECRET_KEY=<your-strong-random-secret>`
- `GOOGLE_API_KEY=<your-google-ai-studio-key>`
- `TRANSLATE_KEY=<your-google-ai-studio-key>` (for Hindi book translation)
- `SPEECHIFY_KEY=<your-speechify-key>` (optional; Hindi TTS automatically falls back to `edge-tts` if unavailable)
- `HF_TOKEN=<your-huggingface-token>` (optional; for Pocket-TTS voice cloning)

Run database migrations and start the backend server:
```bash
alembic upgrade head
python -m uvicorn app.main:app --port 8000
```
> **Note:** On startup, the backend resumes any interrupted translation jobs, warms up incomplete public audiobook caches in the background, and preloads TTS voice cloning models.

### 3. Frontend Setup
Open a new terminal in `frontend/`:
```bash
cd frontend
npm install
npm run dev
```
The frontend dev server runs at `http://localhost:5173` and connects to the backend at `http://127.0.0.1:8000`.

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
