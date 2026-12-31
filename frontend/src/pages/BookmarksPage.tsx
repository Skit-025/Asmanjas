import { Link } from "react-router-dom";

import {
  useBookmarkActions,
  useMyFavouritesDetailsQuery,
  useMyFollowingDetailsQuery,
} from "../api/bookmarks";
import { getErrorMessage } from "../api/client";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function BookmarksPage() {
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const favsQuery = useMyFavouritesDetailsQuery(isAuthenticated);
  const followsQuery = useMyFollowingDetailsQuery(isAuthenticated);
  const bookmarkActions = useBookmarkActions();

  if (favsQuery.isLoading || followsQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading your bookmarks..." />
      </div>
    );
  }

  if (favsQuery.isError || followsQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load bookmarks"
          description={getErrorMessage(favsQuery.error ?? followsQuery.error)}
          action={
            <Button
              onClick={() => {
                void favsQuery.refetch();
                void followsQuery.refetch();
              }}
            >
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const books = favsQuery.data ?? [];
  const authors = followsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/library"
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            ← Back to Library
          </Link>
          <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-accent">
            Saved Collection
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            My Bookmarks
          </h1>
        </div>
        <Link to="/library">
          <Button variant="secondary">Explore Library</Button>
        </Link>
      </div>

      {/* Bookmarked Books */}
      <section aria-label="Bookmarked books" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Bookmarked Books ({books.length})
          </h2>
        </div>

        {books.length === 0 ? (
          <EmptyState
            title="No bookmarked books yet"
            description="Tap the bookmark icon on any book in the library to save it here."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {books.map((book) => (
              <div
                key={book.book_id}
                className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-sm"
              >
                <div>
                  {book.genre ? (
                    <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-accent">
                      {book.genre}
                    </span>
                  ) : null}
                  <Link to={`/library/${book.book_id}`}>
                    <h3 className="mt-3 font-serif text-lg font-semibold text-ink hover:text-accent">
                      {book.title}
                    </h3>
                  </Link>
                  <p className="mt-1 text-xs text-ink-muted">
                    By {book.author_name}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                  <Link
                    to={`/library/${book.book_id}`}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Read Book →
                  </Link>
                  <button
                    type="button"
                    disabled={bookmarkActions.isPending}
                    onClick={() =>
                      bookmarkActions.mutate(
                        {
                          bookId: book.book_id,
                          authorId: "",
                          mode: "unbookmark_book",
                        },
                        {
                          onSuccess: () => {
                            void favsQuery.refetch();
                            showToast("Book bookmark removed.", "info");
                          },
                        }
                      )
                    }
                    className="text-xs font-medium text-ink-muted hover:text-danger hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bookmarked Authors */}
      <section aria-label="Bookmarked authors" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Bookmarked Authors ({authors.length})
          </h2>
        </div>

        {authors.length === 0 ? (
          <EmptyState
            title="No bookmarked authors yet"
            description="Bookmark an author from any book card or detail page to follow their work."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {authors.map((author) => (
              <div
                key={author.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-sm"
              >
                <div>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    {author.name}
                  </h3>
                  {author.bio ? (
                    <p className="mt-2 line-clamp-2 text-xs text-ink-muted">
                      {author.bio}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-ink-muted">
                      Asmanjas Author
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                  <Link
                    to={`/library?q=${encodeURIComponent(author.name)}`}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    View Books →
                  </Link>
                  <button
                    type="button"
                    disabled={bookmarkActions.isPending}
                    onClick={() =>
                      bookmarkActions.mutate(
                        {
                          bookId: "",
                          authorId: author.id,
                          mode: "unbookmark_author",
                        },
                        {
                          onSuccess: () => {
                            void followsQuery.refetch();
                            showToast("Author bookmark removed.", "info");
                          },
                        }
                      )
                    }
                    className="text-xs font-medium text-ink-muted hover:text-danger hover:underline"
                  >
                    Unbookmark
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
