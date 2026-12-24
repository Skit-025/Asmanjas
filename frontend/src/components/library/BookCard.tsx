import { Link } from "react-router-dom";

import type { LibraryBookItemOut } from "../../api/library";
import { formatIstDateTime } from "../../utils/dateTime";
import { BookmarkMenuButton } from "./BookmarkMenuButton";

export function BookCard({ book }: { book: LibraryBookItemOut }) {
  const tags = book.tags ?? [];
  const isHindi =
    (book.language || "").toLowerCase().startsWith("hi") ||
    /[\u0900-\u097F]/.test(book.title);

  return (
    <div className="relative flex flex-col">
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
        {isHindi ? (
          <span className="rounded-full border border-white/30 bg-black/45 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/95 backdrop-blur-sm">
            HINDI
          </span>
        ) : null}
        <BookmarkMenuButton
          bookId={book.id}
          bookTitle={book.title}
          authorId={book.author_id}
          authorName={book.author_name}
          variant="icon"
        />
      </div>

      <Link
        to={`/library/${book.id}`}
        className="group flex flex-1 flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-accent/60"
      >
        <div>
        {book.cover_url ? (
          <div className="mb-4 overflow-hidden rounded-lg border border-border/60 bg-surface-muted">
            <img
              src={book.cover_url}
              alt={`${book.title} cover`}
              className="aspect-[5/7] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              loading="lazy"
            />
          </div>
        ) : null}

        <div className="flex items-start justify-between gap-2">
          {book.genre ? (
            <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-accent">
              {book.genre}
            </span>
          ) : (
            <span />
          )}
          <span className="text-xs font-medium text-ink-muted">
            {book.average_rating !== null && book.average_rating !== undefined
              ? `★ ${book.average_rating.toFixed(1)} (${book.review_count})`
              : "No ratings"}
          </span>
        </div>

        <h2 className="mt-3 font-serif text-xl font-semibold leading-snug text-ink">
          {book.title}
        </h2>
        <p className="mt-1 text-xs font-medium text-ink-muted">
          By {book.author_name} · {book.estimated_pages ?? 1} pages
        </p>

        {book.description ? (
          <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
            {book.description}
          </p>
        ) : null}

        {tags.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] text-ink-muted"
              >
                #{tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>

        <p className="mt-4 text-[11px] text-ink-muted">
          Published {formatIstDateTime(book.published_at)}
        </p>
      </Link>
    </div>
  );
}
