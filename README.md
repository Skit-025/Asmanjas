# Asmanjas

# Folder structure 
    Asmanjas/
    ├── backend/
    │   ├── alembic/
    │   │   ├── versions/
    │   │   ├── env.py
    │   │   └── script.py.mako
    │   ├── app/
    │   │   ├── core/
    │   │   │   ├── __init__.py
    │   │   │   ├── config.py
    │   │   │   ├── dependencies.py
    │   │   │   ├── errors.py
    │   │   │   ├── prompts.py
    │   │   │   ├── rate_limit.py
    │   │   │   └── security.py
    │   │   ├── db/
    │   │   │   ├── __init__.py
    │   │   │   ├── base.py
    │   │   │   └── session.py
    │   │   ├── models/
    │   │   │   ├── __init__.py
    │   │   │   ├── book.py
    │   │   │   ├── chapter.py
    │   │   │   ├── publication.py
    │   │   │   ├── review.py
    │   │   │   └── user.py
    │   │   ├── routers/
    │   │   │   ├── __init__.py
    │   │   │   ├── ai.py
    │   │   │   ├── auth.py
    │   │   │   ├── books.py
    │   │   │   ├── chapters.py
    │   │   │   ├── dashboard.py
    │   │   │   ├── library.py
    │   │   │   ├── publishing.py
    │   │   │   ├── reviews.py
    │   │   │   └── users.py
    │   │   ├── schemas/
    │   │   │   ├── __init__.py
    │   │   │   ├── ai.py
    │   │   │   ├── auth.py
    │   │   │   ├── book.py
    │   │   │   ├── chapter.py
    │   │   │   ├── dashboard.py
    │   │   │   ├── library.py
    │   │   │   ├── publication.py
    │   │   │   ├── review.py
    │   │   │   └── user.py
    │   │   ├── services/
    │   │   │   ├── __init__.py
    │   │   │   ├── ai_service.py
    │   │   │   ├── auth_service.py
    │   │   │   ├── book_service.py
    │   │   │   ├── dashboard_service.py
    │   │   │   ├── library_service.py
    │   │   │   ├── publishing_service.py
    │   │   │   └── review_service.py
    │   │   ├── tests/
    │   │   │   ├── __init__.py
    │   │   │   ├── conftest.py
    │   │   │   ├── test_ai.py
    │   │   │   ├── test_auth.py
    │   │   │   ├── test_books_permissions.py
    │   │   │   └── test_publishing_flow.py
    │   │   ├── __init__.py
    │   │   └── main.py
    │   ├── scripts/
    │   │   └── create_admin.py
    │   ├── .env
    │   ├── .env.example
    │   ├── alembic.ini
    │   ├── pytest.ini
    │   └── requirements.txt
    ├── docs/
    │   ├── api-contract.md
    │   └── decisions.md
    ├── frontend/
    │   ├── src/
    │   │   ├── api/
    │   │   │   ├── ai.ts
    │   │   │   ├── auth.ts
    │   │   │   ├── books.ts
    │   │   │   ├── chapters.ts
    │   │   │   ├── client.ts
    │   │   │   ├── dashboard.ts
    │   │   │   ├── library.ts
    │   │   │   ├── publishing.ts
    │   │   │   └── reviews.ts
    │   │   ├── assets/
    │   │   │   ├── Explore.jpeg
    │   │   │   ├── Listen audiobooks.jpeg
    │   │   │   ├── My Books.jpeg
    │   │   │   └── My Diary.jpeg
    │   │   ├── components/
    │   │   │   ├── common/
    │   │   │   │   ├── AiToggle.tsx
    │   │   │   │   └── Button.tsx
    │   │   │   ├── editor/
    │   │   │   │   ├── AiSuggestionPanel.tsx
    │   │   │   │   ├── ChapterSidebar.tsx
    │   │   │   │   ├── DictationButton.tsx
    │   │   │   │   ├── EditorToolbar.tsx
    │   │   │   │   ├── TiptapEditor.tsx
    │   │   │   │   └── TranscriptReview.tsx
    │   │   │   ├── layout/
    │   │   │   │   ├── Navbar.tsx
    │   │   │   │   └── ProtectedRoute.tsx
    │   │   │   └── library/
    │   │   │       ├── BookCard.tsx
    │   │   │       └── ReviewForm.tsx
    │   │   ├── context/
    │   │   │   └── AuthContext.tsx
    │   │   ├── hooks/
    │   │   │   ├── useAutosave.ts
    │   │   │   └── useDictation.ts
    │   │   ├── pages/
    │   │   │   ├── admin/
    │   │   │   │   ├── AdminDashboardPage.tsx
    │   │   │   │   └── AdminReviewPage.tsx
    │   │   │   ├── BookDetailPage.tsx
    │   │   │   ├── BookEditorPage.tsx
    │   │   │   ├── DashboardPage.tsx
    │   │   │   ├── LibraryPage.tsx
    │   │   │   ├── LoginPage.tsx
    │   │   │   ├── ProfilePage.tsx
    │   │   │   ├── ReaderPage.tsx
    │   │   │   └── RegisterPage.tsx
    │   │   ├── types/
    │   │   │   ├── api.ts
    │   │   │   ├── book.ts
    │   │   │   ├── chapter.ts
    │   │   │   └── user.ts
    │   │   ├── App.tsx
    │   │   ├── index.css
    │   │   └── main.tsx
    │   ├── .env
    │   ├── index.html
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── vite.config.ts
    ├── .gitattributes
    ├── .gitignore
    ├── README.md
    └── render.yaml