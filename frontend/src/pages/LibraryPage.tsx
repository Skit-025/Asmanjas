import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { getErrorMessage } from "../api/client";
import {
  type LibrarySortOption,
  useLibraryBooksQuery,
  useLibraryFacetsQuery,
} from "../api/library";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { BookCard } from "../components/library/BookCard";

const PAGE_SIZE = 12;

export function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get("q") ?? "";
  const urlGenre = searchParams.get("genre") ?? "";
  const urlTag = searchParams.get("tag") ?? "";
  const rawSort = searchParams.get("sort");
  const validSorts: readonly LibrarySortOption[] = [
    "rating",
    "newest",
    "oldest",
    "title",
    "title_desc",
  ];
  const urlSort: LibrarySortOption = validSorts.includes(
    rawSort as LibrarySortOption
  )
    ? (rawSort as LibrarySortOption)
    : "rating";
  const urlPage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const [searchInput, setSearchInput] = useState(urlQ);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  // Debounce search query changes into URL params
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput === urlQ) {
        return;
      }
      const next = new URLSearchParams(searchParams);
      if (searchInput.trim()) {
        next.set("q", searchInput.trim());
      } else {
        next.delete("q");
      }
      next.set("page", "1");
      setSearchParams(next, { replace: true });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchInput, urlQ, searchParams, setSearchParams]);

  const facetsQuery = useLibraryFacetsQuery();
  const libraryQuery = useLibraryBooksQuery({
    q: urlQ,
    genre: urlGenre,
    tag: urlTag,
    sort: urlSort,
    page: urlPage,
    pageSize: PAGE_SIZE,
  });

  const handleGenreChange = (nextGenre: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextGenre) {
      next.set("genre", nextGenre);
    } else {
      next.delete("genre");
    }
    next.set("page", "1");
    setSearchParams(next);
  };

  const handleTagChange = (nextTag: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTag && nextTag !== urlTag) {
      next.set("tag", nextTag);
    } else {
      next.delete("tag");
    }
    next.set("page", "1");
    setSearchParams(next);
  };

  const handleSortChange = (nextSort: LibrarySortOption) => {
    const next = new URLSearchParams(searchParams);
    next.set("sort", nextSort);
    next.set("page", "1");
    setSearchParams(next);
  };

  const handlePageChange = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(nextPage));
    setSearchParams(next);
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearchParams({});
  };

  const facets = facetsQuery.data;
  const hasActiveFilters = Boolean(urlQ || urlGenre || urlTag);

  const data = libraryQuery.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            Public Library
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Explore Published Books
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Discover top-rated stories and essays published by Asmanjas authors.
          </p>
        </div>

        <Link to="/bookmarks">
          <Button variant="secondary">Bookmarks →</Button>
        </Link>
      </div>

      {/* Search, Genre, Tag & Sort */}
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-[1fr_190px_190px_170px]">
          <div>
            <label htmlFor="library-search" className="sr-only">
              Search by title or author
            </label>
            <input
              id="library-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title or author..."
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label htmlFor="library-genre" className="sr-only">
              Select genre
            </label>
            <select
              id="library-genre"
              value={urlGenre}
              onChange={(e) => handleGenreChange(e.target.value)}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="">All genres</option>
              {facets?.genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="library-tag" className="sr-only">
              Select tag
            </label>
            <select
              id="library-tag"
              value={urlTag}
              onChange={(e) => {
                const next = new URLSearchParams(searchParams);
                if (e.target.value) {
                  next.set("tag", e.target.value);
                } else {
                  next.delete("tag");
                }
                next.set("page", "1");
                setSearchParams(next);
              }}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="">All tags</option>
              {facets?.tags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="library-sort" className="sr-only">
              Sort books
            </label>
            <select
              id="library-sort"
              value={urlSort}
              onChange={(e) => {
                handleSortChange(e.target.value as LibrarySortOption);
              }}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="rating">Top rated</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="title">Title (A–Z)</option>
              <option value="title_desc">Title (Z–A)</option>
            </select>
          </div>
        </div>

        {facets && facets.tags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="mr-1 text-xs font-medium text-ink-muted">Tags:</span>
            {facets.tags.slice(0, 18).map((tag) => {
              const active = urlTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleTagChange(tag)}
                  className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${
                    active
                      ? "bg-accent text-white"
                      : "border border-border bg-surface-muted text-ink-muted hover:border-accent/60 hover:text-ink"
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto text-xs font-medium text-accent hover:underline"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {libraryQuery.isLoading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner size="lg" label="Loading library..." />
        </div>
      ) : libraryQuery.isError ? (
        <EmptyState
          title="Could not load library"
          description={getErrorMessage(libraryQuery.error)}
          action={
            <Button onClick={() => void libraryQuery.refetch()}>Retry</Button>
          }
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No published books found"
          description={
            hasActiveFilters
              ? "Try adjusting your search, genre, or tag filter."
              : "Approved books will appear here once published."
          }
          action={
            urlQ || urlGenre ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border pt-6">
              <Button
                size="sm"
                variant="secondary"
                disabled={urlPage <= 1}
                onClick={() => handlePageChange(urlPage - 1)}
              >
                ← Previous
              </Button>
              <span className="text-xs text-ink-muted">
                Page {urlPage} of {totalPages} ({data.total}{" "}
                {data.total === 1 ? "book" : "books"})
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={urlPage >= totalPages}
                onClick={() => handlePageChange(urlPage + 1)}
              >
                Next →
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
