import { useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

import {
  useBookmarkActions,
  useMyFavouritesQuery,
  useMyFollowingQuery,
} from "../../api/bookmarks";
import { getErrorMessage } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Button } from "../common/Button";

export interface BookmarkMenuButtonProps {
  bookId: string;
  bookTitle: string;
  authorId: string;
  authorName: string;
  variant?: "icon" | "button";
}

export function BookmarkMenuButton({
  bookId,
  bookTitle,
  authorId,
  authorName,
  variant = "icon",
}: BookmarkMenuButtonProps) {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const favQuery = useMyFavouritesQuery(isAuthenticated);
  const followQuery = useMyFollowingQuery(isAuthenticated);
  const bookmarkMutation = useBookmarkActions();

  const isBookBookmarked = Boolean(favQuery.data?.includes(bookId));
  const isAuthorBookmarked = Boolean(followQuery.data?.includes(authorId));
  const isOwnBook = Boolean(user && user.id === authorId);
  const anyBookmarked = isBookBookmarked || isAuthorBookmarked;

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      showToast("Sign in to bookmark books or authors.", "info");
      navigate("/login");
      return;
    }
    setOpen(true);
  };

  const runAction = (
    mode: "book" | "author" | "both" | "unbookmark_book" | "unbookmark_author",
    successMsg: string
  ) => {
    bookmarkMutation.mutate(
      { bookId, authorId, mode },
      {
        onSuccess: () => {
          showToast(successMsg, "success");
          setOpen(false);
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={handleOpen}
          aria-label={anyBookmarked ? "Manage bookmark" : "Bookmark book or author"}
          title={anyBookmarked ? "Bookmarked" : "Bookmark book or author"}
          className={`flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition-all active:scale-90 ${
            anyBookmarked
              ? "border-accent bg-accent text-white shadow-md"
              : "border-border bg-surface/90 text-ink-muted hover:border-accent hover:text-accent"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill={anyBookmarked ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v17l-7-4-7 4V4Z"
            />
          </svg>
        </button>
      ) : (
        <Button
          size="lg"
          variant={anyBookmarked ? "primary" : "secondary"}
          onClick={handleOpen}
          className="inline-flex items-center gap-2"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill={anyBookmarked ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v17l-7-4-7 4V4Z"
            />
          </svg>
          <span>{anyBookmarked ? "Bookmarked" : "Bookmark"}</span>
        </Button>
      )}

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Bookmark options"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Bookmark
                    </p>
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      What would you like to bookmark?
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close bookmark dialog"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-sm font-semibold text-ink-muted hover:text-ink"
                  >
                    ✕
                  </button>
                </div>

                <div className="mt-4 space-y-2.5">
                  {/* Option 1: Bookmark Book */}
                  <button
                    type="button"
                    disabled={bookmarkMutation.isPending}
                    onClick={() =>
                      runAction(
                        isBookBookmarked ? "unbookmark_book" : "book",
                        isBookBookmarked
                          ? `Removed "${bookTitle}" from bookmarks.`
                          : `Bookmarked "${bookTitle}".`
                      )
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-border bg-bg p-3.5 text-left transition-all hover:border-accent/60 hover:bg-surface-muted active:scale-[0.99]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {isBookBookmarked ? "Remove Book Bookmark" : "Bookmark this Book"}
                      </p>
                      <p className="text-xs text-ink-muted">{bookTitle}</p>
                    </div>
                    <span className="text-xs font-medium text-accent">
                      {isBookBookmarked ? "Saved ✓" : "Book only"}
                    </span>
                  </button>

                  {/* Option 2: Bookmark Author */}
                  <button
                    type="button"
                    disabled={bookmarkMutation.isPending || isOwnBook}
                    onClick={() =>
                      runAction(
                        isAuthorBookmarked ? "unbookmark_author" : "author",
                        isAuthorBookmarked
                          ? `Unbookmarked author ${authorName}.`
                          : `Bookmarked author ${authorName}.`
                      )
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-border bg-bg p-3.5 text-left transition-all hover:border-accent/60 hover:bg-surface-muted active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {isAuthorBookmarked
                          ? "Remove Author Bookmark"
                          : "Bookmark the Author"}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {isOwnBook ? "You are the author of this book" : authorName}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-accent">
                      {isOwnBook
                        ? "Own book"
                        : isAuthorBookmarked
                        ? "Saved ✓"
                        : "Author only"}
                    </span>
                  </button>

                  {/* Option 3: Bookmark Both */}
                  {!isOwnBook ? (
                    <button
                      type="button"
                      disabled={bookmarkMutation.isPending}
                      onClick={() =>
                        runAction(
                          "both",
                          `Bookmarked both "${bookTitle}" and author ${authorName}.`
                        )
                      }
                      className="flex w-full items-center justify-between rounded-xl border border-accent/50 bg-accent/10 p-3.5 text-left transition-all hover:bg-accent/15 active:scale-[0.99]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-accent">
                          Bookmark Both (Book & Author)
                        </p>
                        <p className="text-xs text-ink-muted">
                          Save "{bookTitle}" and follow {authorName}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-accent">Both →</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
