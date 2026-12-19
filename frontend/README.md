# Asmanjas Frontend

React 18 + Vite + TypeScript + Tailwind CSS + Tiptap frontend for **Asmanjas** (*"A creative space for writers and readers."*).

## Prerequisites
- Node.js 18+
- Running Asmanjas backend at `http://localhost:8000` (see `../backend/README.md`)

## Setup
1. Install dependencies from `frontend/`:
   ```powershell
   npm install
   ```
2. Configure `frontend/.env`:
   ```env
   VITE_API_URL=http://localhost:8000/api/v1
   ```
   (Only public environment variables belong in `frontend/.env`.)

## Scripts
From `frontend/`:
- `npm run dev` — Start Vite dev server (`http://localhost:5173`)
- `npm run build` — Run TypeScript strict check (`tsc`) and production Vite build
- `npm run preview` — Preview the production build locally

## Regenerating API Types
With the backend schema available, regenerate `src/types/generated.ts`:
```powershell
npx openapi-typescript http://localhost:8000/openapi.json -o src/types/generated.ts
```

## Architecture Notes
- `src/api/*` — Axios client (`client.ts` with Bearer interceptor, 401 handler, and error normalizer) plus TanStack Query hooks per domain.
- `src/context/*` — `AuthContext`, `ThemeContext` (light/dark persisted in `localStorage`), and `ToastContext`.
- `src/components/editor/*` — Tiptap rich-text studio (`StarterKit`, `Underline`, `Placeholder`), `@dnd-kit` chapter sidebar, `AiSuggestionPanel` with word-level diff, and `useAutosave` hook.
- `src/pages/admin/*` — Lazy-loaded admin queue and read-only submission review pages guarded by `AdminRoute`.
- `vercel.json` — SPA rewrite to `/index.html`.

## Deployment (Vercel)
1. **Vercel Project Settings:**
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. **Environment Variable (Vercel Dashboard):**
   - `VITE_API_URL=https://<your-render-service>.onrender.com/api/v1` (no trailing slash).
3. **Backend CORS (Render Dashboard -> `asmanjas-api` -> Environment):**
   - Set `CORS_ORIGINS=https://<your-vercel-app>.vercel.app` (no trailing slash; if you add a custom domain, comma-separate them: `https://<your-vercel-app>.vercel.app,https://asmanjas.example.com`).
4. **Speech Model Caching & Size Limits:**
   - `vercel.json` configures `Cache-Control: public, max-age=31536000, immutable` for `/assets/*` and `/models/*`.
   - When Phase F6 is completed with Whisper via `@huggingface/transformers`, model weights (~40–75 MB) are downloaded directly by the browser from Hugging Face Hub and cached in the browser's Cache/IndexedDB storage, keeping the Vercel bundle well within deployment size limits.

### Post-Deploy Checklist
- [ ] Visit `https://<your-vercel-app>.vercel.app` and verify the home page, favicon, and dark/light theme toggle load.
- [ ] Open DevTools -> Network and verify API calls hit `https://<your-render-service>.onrender.com/api/v1` without CORS errors.
- [ ] Run the full demo journey on the live URLs: register author -> create book & chapters -> autosave -> AI grammar/improve -> submit -> approve as admin -> read & review as second user.
- [ ] Test at `375 px` mobile width (chapters drawer, toolbar wrapping, library cards, reader TOC drawer).
- **If Render free tier sleeps:** The first request after ~15 minutes of inactivity can take 30–50 s while the container wakes up (`GET /health` wakes it); retry once if the 30 s axios timeout fires during cold start.
- **If the free AI model rate-limits (`429`):** Wait for the `Retry-After` countdown shown in the AI panel, or switch `AI_MODEL` in Render if needed.
