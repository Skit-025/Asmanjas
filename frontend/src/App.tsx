import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";

import { Spinner } from "./components/common/Spinner";
import { Footer } from "./components/layout/Footer";
import { Navbar } from "./components/layout/Navbar";
import { AdminRoute, ProtectedRoute } from "./components/layout/ProtectedRoute";
import { StudioMiniPlayer } from "./components/music/StudioMiniPlayer";
import { BookDetailPage } from "./pages/BookDetailPage";
import { BookmarksPage } from "./pages/BookmarksPage";
import { CompleteSignupPage } from "./pages/CompleteSignupPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GoogleCallbackPage } from "./pages/GoogleCallbackPage";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { LoginPage } from "./pages/LoginPage";
import { MyBooksPage } from "./pages/MyBooksPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RegisterPage } from "./pages/RegisterPage";

const BookEditorPage = lazy(() =>
  import("./pages/BookEditorPage").then((m) => ({ default: m.BookEditorPage }))
);
const DiaryPage = lazy(() =>
  import("./pages/DiaryPage").then((m) => ({ default: m.DiaryPage }))
);
const ReaderPage = lazy(() =>
  import("./pages/ReaderPage").then((m) => ({ default: m.ReaderPage }))
);
const AdminDashboardPage = lazy(() =>
  import("./pages/admin/AdminDashboardPage").then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const AudiobooksPage = lazy(() =>
  import("./pages/AudiobooksPage").then((m) => ({
    default: m.AudiobooksPage,
  }))
);
const SubscriptionsPage = lazy(() =>
  import("./pages/SubscriptionsPage").then((m) => ({
    default: m.SubscriptionsPage,
  }))
);
const CheckoutPage = lazy(() =>
  import("./pages/CheckoutPage").then((m) => ({
    default: m.CheckoutPage,
  }))
);
const AdminReviewPage = lazy(() =>
  import("./pages/admin/AdminReviewPage").then((m) => ({
    default: m.AdminReviewPage,
  }))
);
const MusicPlayerPage = lazy(() =>
  import("./pages/MusicPlayerPage").then((m) => ({
    default: m.MusicPlayerPage,
  }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" label="Loading view..." />
    </div>
  );
}

function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<RouteFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <StudioMiniPlayer />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/complete-signup" element={<CompleteSignupPage />} />
        <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/audiobooks" element={<AudiobooksPage />} />
        <Route path="/audiobooks/:audiobookId" element={<AudiobooksPage />} />
        <Route path="/plans" element={<SubscriptionsPage />} />
        <Route path="/plans/checkout" element={<CheckoutPage />} />
        <Route path="/library/:bookId" element={<BookDetailPage />} />
        <Route
          path="/library/:bookId/read/:chapterNumber"
          element={<ReaderPage />}
        />

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/dashboard/books" element={<MyBooksPage />} />
          <Route path="/bookmarks" element={<BookmarksPage />} />
          <Route path="/diary" element={<DiaryPage />} />
          <Route path="/music" element={<MusicPlayerPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/books/:bookId/edit" element={<BookEditorPage />} />
          <Route
            path="/books/:bookId/edit/:chapterId"
            element={<BookEditorPage />}
          />
        </Route>

        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route
            path="/admin/reviews/:requestId"
            element={<AdminReviewPage />}
          />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
