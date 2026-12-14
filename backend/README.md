# Asmanjas Backend

FastAPI + PostgreSQL + SQLAlchemy 2.x + Alembic backend for **Asmanjas**.

## Prerequisites
- Python 3.12+ (tested on Python 3.13)
- PostgreSQL 15+

## Setup
1. Install dependencies from `backend/`:
   ```powershell
   pip install -r requirements.txt
   ```
2. Copy `.env.example` to `.env` (or edit `backend/.env`) and configure:
   - `APP_NAME` (default `Asmanjas`)
   - `ENVIRONMENT` (`development` or `production`)
   - `DATABASE_URL` (e.g. `postgresql+psycopg://postgres:password@localhost:5432/asmanjas`)
   - `JWT_SECRET_KEY` (at least 32 characters in production)
   - `JWT_ALGORITHM` (default `HS256`)
   - `ACCESS_TOKEN_EXPIRE_MINUTES` (default `1440`)
   - `CORS_ORIGINS` (comma-separated origins, e.g. `http://localhost:5173`)
   - `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT_SECONDS`, `AI_MAX_INPUT_CHARS`, `AI_REQUESTS_PER_MINUTE`

## Database Migrations
Run from `backend/`:
```powershell
alembic upgrade head
```

## Create Initial Admin
Admins cannot register via `/api/v1/auth/register`. Create an admin via CLI from `backend/`:
```powershell
python -m scripts.create_admin --email admin@asmanjas.dev --name "Admin" --password "strongpassword123"
```
(Omit flags to enter values interactively.)

## Run Development Server
From `backend/`:
```powershell
python -m uvicorn app.main:app --reload
```
- Health check: `http://127.0.0.1:8000/health`
- Swagger UI: `http://127.0.0.1:8000/docs`

## Run Tests
From `backend/`:
```powershell
python -m pytest -v
```
Tests run inside rolled-back PostgreSQL transactions and mock the external AI gateway using `respx`.

## Deployment (Render)
Blueprint configuration is in `../render.yaml` (`asmanjas-api` web service + `asmanjas-db` managed PostgreSQL, Python `3.13.9` pinned via `PYTHON_VERSION` and `.python-version`).

### Post-Deploy Checklist
1. In the Render dashboard, set `AI_API_KEY` and `CORS_ORIGINS` (your deployed frontend origin, e.g. `https://asmanjas.onrender.com`).
2. Confirm `/health` returns `{"status":"ok","db":"ok"}` and `/docs` loads.
3. Open a Render Shell for `asmanjas-api` and create the production admin:
   ```bash
   python -m scripts.create_admin
   ```
4. Run the full demo journey against the live URL (register author -> create book & chapters -> save content -> test AI suggestion -> submit -> approve as admin -> read & review as second user -> check `/dashboard/me` and `/admin/dashboard`).
5. Confirm browser requests from the deployed frontend domain succeed without CORS errors.
