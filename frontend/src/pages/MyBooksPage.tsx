import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useMyBooksQuery } from "../api/books";
import { getErrorMessage } from "../api/client";
import { Button } from "../components/common/Button";
import { ConfirmPasswordDeleteModal } from "../components/common/ConfirmPasswordDeleteModal";
import { EmptyState } from "../components/common/EmptyState";
import { NewBookModal } from "../components/common/NewBookModal";
import { RenameBookModal } from "../components/common/RenameBookModal";
import { Spinner } from "../components/common/Spinner";
import { StatusBadge } from "../components/common/StatusBadge";

type BookTab = "all" | "draft" | "published" | "pending_review";

const TABS: { key: BookTab; label: string }[] = [
  { key: "all", label: "All Books" },
  { key: "draft", label: "Draft" },
  { key: "published", label: "Published" },
  { key: "pending_review", label: "Under Review" },
];

export function MyBooksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") ?? "all";
  const activeTab: BookTab =
    rawTab === "draft" || rawTab === "published" || rawTab === "pending_review"
      ? rawTab
      : "all";

  const [newBookOpen, setNewBookOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const booksQuery = useMyBooksQuery();

  if (booksQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading your books..." />
      </div>
    );
  }

  if (booksQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load your books"
          description={getErrorMessage(booksQuery.error)}
          action={
            <Button onClick={() => void booksQuery.refetch()}>Retry</Button>
          }
        />
      </div>
    );
  }

  const allBooks = booksQuery.data ?? [];
  const counts: Record<BookTab, number> = {
    all: allBooks.length,
    draft: allBooks.filter((b) => b.status === "draft" || b.status === "rejected")
      .length,
    published: allBooks.filter((b) => b.status === "published").length,
    pending_review: allBooks.filter((b) => b.status === "pending_review").length,
  };

  const filteredBooks = allBooks.filter((b) => {
    if (activeTab === "all") return true;
    if (activeTab === "draft") {
      return b.status === "draft" || b.status === "rejected";
    }
    return b.status === activeTab;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/dashboard"
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            ← Back to Studio
          </Link>
          <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-accent">
            Author Catalog
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            All My Books
          </h1>
        </div>
        <Button size="lg" onClick={() => setNewBookOpen(true)}>
          New book
        </Button>
      </div>

      {/* Status Classification Tabs */}
      <div
        role="tablist"
        aria-label="Filter books by status"
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() =>
                setSearchParams(tab.key === "all" ? {} : { tab: tab.key })
              }
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-accent text-white"
                  : "border border-border bg-surface text-ink-muted hover:border-accent/60 hover:text-ink"
              }`}
            >
              {tab.label} ({counts[tab.key]})
            </button>
          );
        })}
      </div>

      {filteredBooks.length === 0 ? (
        <EmptyState
          title={`No ${activeTab === "all" ? "" : activeTab.replace("_", " ")} books`}
          description="Create a new book or switch tabs to view your other manuscripts."
          action={
            <Button onClick={() => setNewBookOpen(true)}>Create Book</Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBooks.map((book) => (
            <div
              key={book.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/books/${book.id}/edit`}>
                    <h2 className="font-serif text-lg font-semibold text-ink hover:text-accent">
                      {book.title}
                    </h2>
                  </Link>
                  <StatusBadge status={book.status} />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-medium text-accent">
                    {book.genre || "Uncategorized"}
                  </span>
                  <span>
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
