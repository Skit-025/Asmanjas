import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import exploreImg from "../assets/explore.jpeg";
import listenAudiobooksImg from "../assets/listen-audiobooks.jpeg";
import myBooksImg from "../assets/my-books.jpeg";
import myDiaryImg from "../assets/my-diary.jpeg";
import { useMyBooksQuery } from "../api/books";
import { getErrorMessage } from "../api/client";
import { useMyDashboardQuery } from "../api/dashboard";
import { Button } from "../components/common/Button";
import { ConfirmPasswordDeleteModal } from "../components/common/ConfirmPasswordDeleteModal";
import { EmptyState } from "../components/common/EmptyState";
import { NewBookModal } from "../components/common/NewBookModal";
import { RenameBookModal } from "../components/common/RenameBookModal";
import { Spinner } from "../components/common/Spinner";
import { StatusBadge } from "../components/common/StatusBadge";
import { useAuth } from "../context/AuthContext";

export function DashboardPage() {
  const { user } = useAuth();
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeStatusFilter = searchParams.get("status") ?? "all";

  const dashboardQuery = useMyDashboardQuery();
  const booksQuery = useMyBooksQuery();

  if (dashboardQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading studio..." />
      </div>
    );
  }

  if (dashboardQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load your studio"
          description={getErrorMessage(dashboardQuery.error)}
          action={
            <Button onClick={() => void dashboardQuery.refetch()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const dash = dashboardQuery.data;
  const stats = [
    { key: "all", label: "Total Books", value: dash?.total_books ?? 0 },
    { key: "draft", label: "Drafts", value: dash?.draft_count ?? 0 },
    {
      key: "pending_review",
      label: "Pending Review",
      value: dash?.pending_review_count ?? 0,
    },
    { key: "published", label: "Published", value: dash?.published_count ?? 0 },
    {
      key: "rejected",
      label: "Needs Revision",
      value: dash?.rejected_count ?? 0,
    },
  ];

  const myBooks = booksQuery.data ?? [];
  const filteredBooks =
    activeStatusFilter === "all"
      ? myBooks
      : myBooks.filter((b) => b.status === activeStatusFilter);

  const topRatedBooks = [...filteredBooks]
    .sort((a, b) => {
      const ra = a.average_rating ?? -1;
      const rb = b.average_rating ?? -1;
      if (rb !== ra) return rb - ra;
      const ca = a.review_count ?? 0;
      const cb = b.review_count ?? 0;
      if (cb !== ca) return cb - ca;
      return (
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    })
    .slice(0, 3);

  const selectStatusFilter = (key: string) => {
    if (key === "all") {
      setSearchParams({});
    } else {
      setSearchParams({ status: key });
    }
    document
      .getElementById("my-books")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            Writer Studio
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Welcome back{user ? `, ${user.name}` : ""}
          </h1>
        </div>
        <Button size="lg" onClick={() => setNewBookOpen(true)}>
          New book
        </Button>
      </div>

      {/* Stat Cards */}
      <section aria-label="Book statistics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {stats.map((stat) => {
            const selected = activeStatusFilter === stat.key;
            return (
              <button
                key={stat.key}
                type="button"
                onClick={() => selectStatusFilter(stat.key)}
                className={`rounded-xl border p-4 text-left shadow-sm transition-colors ${
                  selected
                    ? "border-accent bg-accent/10"
                    : "border-border bg-surface hover:border-accent/50"
                }`}
              >
                <p className="text-xs font-medium text-ink-muted">
                  {stat.label}
                </p>
                <p className="mt-2 font-serif text-2xl font-semibold text-ink">
                  {stat.value}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Space Tiles */}
      <section aria-label="Workspace spaces">
        <h2 className="mb-4 font-serif text-xl font-semibold text-ink">
          Your Creative Spaces
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <a
            href="#my-books"
            className="group overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="aspect-[16/10] overflow-hidden bg-surface-muted">
              <img
                src={myBooksImg}
                alt="My Books"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <h3 className="font-serif text-base font-semibold text-ink">
                My Books
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Continue writing drafts and manage chapters.
              </p>
            </div>
          </a>

          <Link
            to="/library"
            className="group overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="aspect-[16/10] overflow-hidden bg-surface-muted">
              <img
                src={exploreImg}
                alt="Explore Library"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <h3 className="font-serif text-base font-semibold text-ink">
                Explore Library
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Browse published editions and read reviews.
              </p>
            </div>
          </Link>

          <Link
            to="/audiobooks"
            className="group overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="aspect-[16/10] overflow-hidden bg-surface-muted">
              <img
                src={listenAudiobooksImg}
                alt="Listen Audiobooks"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <h3 className="font-serif text-base font-semibold text-ink">
                Listen Audiobooks
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Listen to generated audiobooks from published works.
              </p>
            </div>
          </Link>

          <Link
            to="/diary"
            className="group overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="aspect-[16/10] overflow-hidden bg-surface-muted">
              <img
                src={myDiaryImg}
                alt="My Diary"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <h3 className="font-serif text-base font-semibold text-ink">
                My Diary
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Private, encrypted daily journal kept separate from books.
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Top Rated Books (Top 3) & See All Books */}
      <section id="my-books" aria-label="My top rated books">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="font-serif text-xl font-semibold text-ink">
              Top Rated Books
            </h2>
            {activeStatusFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-xs text-ink-muted hover:text-ink"
              >
                Filter: {activeStatusFilter.replace("_", " ")} ✕
              </button>
            ) : null}
          </div>
          <Link to="/dashboard/books">
            <Button size="sm" variant="secondary">
              See all books →
            </Button>
          </Link>
        </div>

        {booksQuery.isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner label="Loading your books..." />
          </div>
        ) : booksQuery.isError ? (
          <EmptyState
            title="Could not load books"
            description={getErrorMessage(booksQuery.error)}
            action={
              <Button onClick={() => void booksQuery.refetch()}>Retry</Button>
            }
          />
        ) : topRatedBooks.length === 0 ? (
          <EmptyState
            title={
              activeStatusFilter === "all"
                ? "No books yet"
                : "No books in this status"
            }
            description={
              activeStatusFilter === "all"
                ? "Begin your first manuscript and write chapter by chapter."
                : "Try clearing the status filter or create a new book."
            }
            action={
              activeStatusFilter === "all" ? (
                <Button onClick={() => setNewBookOpen(true)}>
                  Create your first book
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setSearchParams({})}>
                  Show all books
                </Button>
              )
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {topRatedBooks.map((book) => (
              <div
                key={book.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-accent/60"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/books/${book.id}/edit`}>
                      <h3 className="font-serif text-lg font-semibold text-ink hover:text-accent">
                        {book.title}
                      </h3>
                    </Link>
                    <StatusBadge status={book.status} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-accent">
                      {book.genre || "Uncategorized"}
                    </span>
                    <span className="text-ink-muted">
                      {book.average_rating !== null &&
                      book.average_rating !== undefined
                        ? `★ ${book.average_rating.toFixed(1)} (${book.review_count ?? 0})`
                        : "No ratings"}
                    </span>
                  </div>
                  {book.description ? (
                    <p className="mt-2 line-clamp-2 text-sm text-ink-muted">
                      {book.description}
                    </p>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="text-xs text-ink-muted">
                    Updated {new Date(book.updated_at).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-3">
                    {book.status === "draft" || book.status === "rejected" ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRenameTarget({ id: book.id, title: book.title })
                        }
                        className="text-xs font-medium text-ink-muted hover:text-accent hover:underline"
                      >
                        Rename
                      </button>
                    ) : null}
                    <Link
                      to={`/books/${book.id}/edit`}
                      className="text-xs font-semibold text-accent hover:underline"
                    >
                      Open →
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ id: book.id, title: book.title })
                      }
                      className="text-xs font-medium text-danger hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <NewBookModal open={newBookOpen} onClose={() => setNewBookOpen(false)} />
      <RenameBookModal
        book={renameTarget}
        onClose={() => setRenameTarget(null)}
      />
      <ConfirmPasswordDeleteModal
        book={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
