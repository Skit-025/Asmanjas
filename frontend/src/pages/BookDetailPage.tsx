import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import {
  type AudiobookDetailOut,
  disableBookListeningApi,
  getAudiobookByBookApi,
  getVoiceChoiceOwnerLabel,
  getVoiceLabel,
  setBookListeningApi,
  setBookListeningWithCloneApi,
} from "../api/audiobooks";
import { useDeleteBookMutation } from "../api/books";
import { VoiceSelectorPanel } from "../components/audiobooks/VoiceSelectorPanel";
import { Modal } from "../components/common/Modal";
import { getErrorMessage } from "../api/client";
import { useLibraryBookDetailQuery } from "../api/library";
import {
  getBookSuggestionsApi,
  type RecommendedBookOut,
  type SuggestionSentiment,
} from "../api/recommendations";
import {
  useBookReviewsQuery,
  useDeleteReviewMutation,
  useReportReviewMutation,
  useUpdateReviewMutation,
} from "../api/reviews";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { BookmarkMenuButton } from "../components/library/BookmarkMenuButton";
import { ReviewForm } from "../components/library/ReviewForm";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { formatIstDateTime } from "../utils/dateTime";

const REVIEWS_PAGE_SIZE = 10;

export function BookDetailPage() {
  const { bookId = "" } = useParams<{ bookId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const deleteBook = useDeleteBookMutation();
  const [adminDeleteOpen, setAdminDeleteOpen] = useState(false);
  const [audiobook, setAudiobook] = useState<AudiobookDetailOut | null>(null);
  const [listeningModalOpen, setListeningModalOpen] = useState(false);
  const [listeningVoice, setListeningVoice] = useState("female_narrator");
  const [listeningCloneMode, setListeningCloneMode] = useState(false);
  const [listeningRefAudio, setListeningRefAudio] = useState<File | Blob | null>(
    null
  );
  const [listeningRefText, setListeningRefText] = useState("");
  const [savingListening, setSavingListening] = useState(false);
  const [reviewPage, setReviewPage] = useState(1);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState<number>(5);
  const [editText, setEditText] = useState<string>("");
  const [postReviewSuggestions, setPostReviewSuggestions] = useState<{
    sentiment: SuggestionSentiment;
    items: RecommendedBookOut[];
  } | null>(null);
  const [suggestionPopupOpen, setSuggestionPopupOpen] = useState(false);
  const [excludedPopupIds, setExcludedPopupIds] = useState<string[]>([]);
  const [popupTimerKey, setPopupTimerKey] = useState(0);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  useEffect(() => {
    if (!audiobook || audiobook.status === "ready") return;
    const timer = window.setInterval(() => {
      void getAudiobookByBookApi(bookId).then((ab) => {
        if (ab) setAudiobook(ab);
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [audiobook, bookId]);

  useEffect(() => {
    if (!suggestionPopupOpen) return;
    const timer = window.setTimeout(() => {
      setSuggestionPopupOpen(false);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [suggestionPopupOpen, popupTimerKey]);

  const handleRefreshPopupSuggestions = () => {
    if (!postReviewSuggestions || loadingSuggestions) return;
    const nextExcluded = Array.from(
      new Set([
        ...excludedPopupIds,
        ...postReviewSuggestions.items.map((r) => r.book.id),
      ])
    );
    setLoadingSuggestions(true);
    void getBookSuggestionsApi({
      bookId,
      sentiment: postReviewSuggestions.sentiment,
      limit: 4,
      excludeIds: nextExcluded,
    })
      .then(async (items) => {
        if (items.length === 0 && nextExcluded.length > 0) {
          setExcludedPopupIds([]);
          const resetItems = await getBookSuggestionsApi({
            bookId,
            sentiment: postReviewSuggestions.sentiment,
            limit: 4,
          });
          setPostReviewSuggestions({
            sentiment: postReviewSuggestions.sentiment,
            items: resetItems,
          });
        } else {
          setExcludedPopupIds(nextExcluded);
          setPostReviewSuggestions({
            sentiment: postReviewSuggestions.sentiment,
            items,
          });
        }
        setPopupTimerKey((k) => k + 1);
      })
      .catch(() => {
        // Non-blocking refresh
      })
      .finally(() => {
        setLoadingSuggestions(false);
      });
  };
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<string>("");

  const detailQuery = useLibraryBookDetailQuery(bookId);
  const reviewsQuery = useBookReviewsQuery(bookId, reviewPage, REVIEWS_PAGE_SIZE);
  const updateReview = useUpdateReviewMutation(bookId);
  const deleteReview = useDeleteReviewMutation(bookId);
  const reportReview = useReportReviewMutation();

  useEffect(() => {
    if (!bookId) {
      setAudiobook(null);
      return;
    }
    let cancelled = false;
    void getAudiobookByBookApi(bookId).then((res) => {
      if (!cancelled) {
        setAudiobook(res);
        if (res?.voice_id) setListeningVoice(res.voice_id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  if (detailQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading book details..." />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Book not found"
          description={
            detailQuery.isError
              ? getErrorMessage(detailQuery.error)
              : "This published book could not be found."
          }
          action={
            <Link to="/library">
              <Button>Back to Library</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const book = detailQuery.data;
  const isOwnBook = Boolean(user && user.id === book.author.id);
  const reviewsData = reviewsQuery.data;
  const totalReviewPages = reviewsData
    ? Math.max(1, Math.ceil(reviewsData.total / reviewsData.page_size))
    : 1;
  const userAlreadyReviewed = Boolean(
    user && reviewsData?.items.some((r) => r.user_id === user.id)
  );

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-10 sm:px-6">
      <div>
        <Link
          to="/library"
          className="text-xs font-medium text-ink-muted hover:text-ink"
        >
          ← Back to Library
        </Link>

        {/* Literary Header with Optional Cover */}
        <div className="mt-4 flex flex-col gap-6 rounded-2xl border border-border bg-surface p-8 shadow-sm sm:flex-row sm:p-10">
          {book.cover_url ? (
            <img
              src={book.cover_url}
              alt={`${book.title} cover`}
              className="aspect-[5/7] w-44 shrink-0 self-start rounded-xl border border-border/70 object-cover shadow-md"
            />
          ) : null}

          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3">
              {book.genre ? (
                <Link
                  to={`/library?genre=${encodeURIComponent(book.genre)}`}
                  className="rounded-full border border-border bg-surface-muted px-3 py-0.5 text-xs font-medium text-accent hover:border-accent/60"
                >
                  {book.genre}
                </Link>
              ) : null}
              <span className="text-xs text-ink-muted">
                {book.estimated_pages ?? 1} pages · Edition {book.version} · Published{" "}
                {formatIstDateTime(book.published_at)}
              </span>
            </div>

            <h1 className="mt-3 font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl">
              {book.title}
            </h1>

            <p className="mt-2 text-sm text-ink-muted">
              By{" "}
              <Link
                to={`/library?q=${encodeURIComponent(book.author.name)}`}
                className="font-medium text-ink hover:text-accent hover:underline"
              >
                {book.author.name}
              </Link>
            </p>

            {(book.tags ?? []).length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(book.tags ?? []).map((tag) => (
                  <Link
                    key={tag}
                    to={`/library?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-xs text-ink-muted hover:border-accent/60 hover:text-ink"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            ) : null}

          {book.description ? (
            <p className="mt-5 max-w-prose font-serif text-base leading-relaxed text-ink-muted">
              {book.description}
            </p>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-border pt-6">
            {book.chapters.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <Link to={`/library/${book.id}/read/${book.chapters[0].position}`}>
                  <Button size="lg">Start reading</Button>
                </Link>
                {audiobook ? (
                  audiobook.status === "ready" ? (
                    <Link to={`/audiobooks?bookId=${book.id}`}>
                      <Button size="lg" variant="secondary">
                        🎧 Listen
                      </Button>
                    </Link>
                  ) : (
                    <Button
                      size="lg"
                      variant="secondary"
                      disabled
                      title="Pre-saving all pages and voices; playback unlocks once ready."
                    >
                      🎧 Preparing Audio ({Math.round(audiobook.pregen_progress ?? 0)}%)
                    </Button>
                  )
                ) : null}
              </div>
            ) : (
              <Button size="lg" disabled>
                No chapters available
              </Button>
            )}

            <BookmarkMenuButton
              bookId={book.id}
              bookTitle={book.title}
              authorId={book.author.id}
              authorName={book.author.name}
              variant="button"
            />

            {user?.id === book.author.id || user?.role === "admin" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setListeningModalOpen(true)}
              >
                {audiobook
                  ? `Listening (${getVoiceChoiceOwnerLabel(audiobook.voice_choice_by)})`
                  : "Enable Listening"}
              </Button>
            ) : null}

            {user?.role === "admin" ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setAdminDeleteOpen(true)}
              >
                Delete Book
              </Button>
            ) : null}

            <div className="text-sm text-ink-muted">
              {book.average_rating !== null && book.average_rating !== undefined ? (
                <span>
                  ★ <strong className="text-ink">{book.average_rating.toFixed(1)}</strong>{" "}
                  ({book.review_count}{" "}
                  {book.review_count === 1 ? "review" : "reviews"})
                </span>
              ) : (
                <span>No reviews yet</span>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* Author Bio */}
      {book.author.bio ? (
        <section className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-serif text-lg font-semibold text-ink">
            About {book.author.name}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            {book.author.bio}
          </p>
        </section>
      ) : null}

      {/* Table of Contents */}
      <section aria-label="Chapters">
        <h2 className="mb-4 font-serif text-2xl font-semibold text-ink">
          Chapters ({book.chapters.length})
        </h2>
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {book.chapters.map((ch) => (
            <Link
              key={ch.position}
              to={`/library/${book.id}/read/${ch.position}`}
              className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface-muted"
            >
              <span className="font-serif text-base font-medium text-ink">
                {ch.position}. {ch.title}
              </span>
              <span className="shrink-0 text-xs text-ink-muted">
                {ch.word_count} {ch.word_count === 1 ? "word" : "words"}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Reviews Section */}
      <section aria-label="Reader reviews" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold text-ink">
            Reviews
          </h2>
          {book.average_rating !== null && book.average_rating !== undefined ? (
            <span className="text-sm text-ink-muted">
              ★ <strong className="text-ink">{book.average_rating.toFixed(1)}</strong>{" "}
              average across {book.review_count}{" "}
              {book.review_count === 1 ? "review" : "reviews"}
            </span>
          ) : null}
        </div>

        {!isAuthenticated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-5">
            <p className="text-sm text-ink-muted">
              Sign in to rate and review this book.
            </p>
            <Link to="/login" state={{ from: location }}>
              <Button size="sm">Sign in to review</Button>
            </Link>
          </div>
        ) : isOwnBook ? (
          <div className="rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
            You cannot review your own book.
          </div>
        ) : userAlreadyReviewed ? (
          <div className="rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
            You have already reviewed this book.
          </div>
        ) : (
          <ReviewForm
            bookId={book.id}
            onReviewSubmitted={(submittedRating) => {
              const sentiment: SuggestionSentiment =
                submittedRating >= 4 ? "positive" : "negative";
              setLoadingSuggestions(true);
              void getBookSuggestionsApi({
                bookId: book.id,
                sentiment,
                limit: 3,
              })
                .then((items) => {
                  setPostReviewSuggestions({ sentiment, items });
                  if (items.length > 0) {
                    setSuggestionPopupOpen(true);
                  }
                })
                .catch(() => {
                  // Non-blocking recommendation fetch
                })
                .finally(() => {
                  setLoadingSuggestions(false);
                });
            }}
          />
        )}

        {loadingSuggestions ? (
          <div className="rounded-xl border border-accent/30 bg-accent/5 p-5">
            <Spinner label="Finding AI-recommended books for you..." />
          </div>
        ) : postReviewSuggestions && postReviewSuggestions.items.length > 0 ? (
          <div className="rounded-xl border border-accent/40 bg-accent/5 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-accent">
                  AI Recommended Next Read
                </p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">
                  {postReviewSuggestions.sentiment === "positive"
                    ? "Glad you enjoyed it! You might also love:"
                    : "Looking for a different vibe? Try these tailored picks:"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPostReviewSuggestions(null)}
                aria-label="Dismiss recommendations"
                className="rounded px-2 py-1 text-xs text-ink-muted hover:bg-surface hover:text-ink"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {postReviewSuggestions.items.map((rec) => (
                <Link
                  key={rec.book.id}
                  to={`/library/${rec.book.id}`}
                  className="flex flex-col justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-accent"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-medium text-accent">
                        {rec.book.genre || "General"}
                      </span>
                      <span>
                        {rec.book.average_rating !== null &&
                        rec.book.average_rating !== undefined
                          ? `★ ${rec.book.average_rating.toFixed(1)}`
                          : "New"}
                      </span>
                    </div>
                    <h4 className="mt-1.5 font-serif text-base font-semibold text-ink">
                      {rec.book.title}
                    </h4>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      By {rec.book.author_name}
                    </p>
                    <p className="mt-2 text-xs text-ink-muted">{rec.reason}</p>
                  </div>
                  <span className="mt-3 text-xs font-medium text-accent">
                    View book →
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        {reviewsQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner label="Loading reviews..." />
          </div>
        ) : reviewsQuery.isError ? (
          <EmptyState
            title="Could not load reviews"
            description={getErrorMessage(reviewsQuery.error)}
            action={
              <Button onClick={() => void reviewsQuery.refetch()}>Retry</Button>
            }
          />
        ) : !reviewsData || reviewsData.items.length === 0 ? (
          <EmptyState
            title="No reviews yet"
            description="Be the first reader to share your thoughts."
          />
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              {reviewsData.items.map((rev) => {
                const canManage = Boolean(
                  user && (user.role === "admin" || user.id === rev.user_id)
                );
                const ageMs = Date.now() - new Date(rev.created_at).getTime();
                const withinOneHour = ageMs <= 60 * 60 * 1000;
                const canEdit = canManage && withinOneHour;
                const isEditing = editingReviewId === rev.id;

                return (
                  <article
                    key={rev.id}
                    className="rounded-xl border border-border bg-surface p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {rev.reviewer_name}
                        </span>
                        <span
                          aria-label={`${rev.rating} out of 5 stars`}
                          className="text-sm text-warning"
                        >
                          {"★".repeat(rev.rating)}
                          {"☆".repeat(5 - rev.rating)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <time
                          dateTime={rev.created_at}
                          className="text-xs text-ink-muted"
                        >
                          {new Date(rev.created_at).toLocaleDateString()}
                        </time>
                        {canEdit && !isEditing ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReviewId(rev.id);
                              setEditRating(rev.rating);
                              setEditText(rev.text);
                            }}
                            className="text-xs font-medium text-accent hover:underline"
                          >
                            Edit
                          </button>
                        ) : null}
                        {canManage && !isEditing ? (
                          <button
                            type="button"
                            disabled={deleteReview.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Delete this review? This action cannot be undone."
                                )
                              ) {
                                deleteReview.mutate(rev.id, {
                                  onSuccess: () => {
                                    showToast("Review deleted.", "success");
                                  },
                                  onError: (err) => {
                                    showToast(getErrorMessage(err), "error");
                                  },
                                });
                              }
                            }}
                            className="text-xs font-medium text-danger hover:underline disabled:opacity-50"
                          >
                            Delete
                          </button>
                        ) : null}
                        {isAuthenticated && !isEditing && user?.id !== rev.user_id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReportingReviewId(
                                reportingReviewId === rev.id ? null : rev.id
                              );
                              setReportReason("");
                            }}
                            className="text-xs font-medium text-ink-muted hover:text-warning hover:underline"
                          >
                            Report
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {reportingReviewId === rev.id ? (
                      <div className="mt-3 space-y-2 rounded-lg border border-warning/40 bg-bg p-3">
                        <label
                          htmlFor={`report-reason-${rev.id}`}
                          className="block text-xs font-medium text-ink"
                        >
                          Report reason (sent to admin)
                        </label>
                        <input
                          id={`report-reason-${rev.id}`}
                          type="text"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          placeholder="Why should an admin review this comment?"
                          className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setReportingReviewId(null);
                              setReportReason("");
                            }}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            loading={reportReview.isPending}
                            disabled={reportReason.trim().length < 3}
                            onClick={() => {
                              reportReview.mutate(
                                {
                                  reviewId: rev.id,
                                  reason: reportReason.trim(),
                                },
                                {
                                  onSuccess: () => {
                                    setReportingReviewId(null);
                                    setReportReason("");
                                    showToast(
                                      "Review reported to moderators.",
                                      "success"
                                    );
                                  },
                                  onError: (err) => {
                                    showToast(getErrorMessage(err), "error");
                                  },
                                }
                              );
                            }}
                          >
                            Submit Report
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {isEditing ? (
                      <div className="mt-3 space-y-3 border-t border-border pt-3">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setEditRating(star)}
                              aria-label={`${star} star${star === 1 ? "" : "s"}`}
                              className={`text-lg ${
                                star <= editRating ? "text-warning" : "text-border"
                              }`}
                            >
                              ★
                            </button>
                          ))}
                        </div>
                        <textarea
                          rows={3}
                          maxLength={2000}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="w-full rounded-lg border border-border bg-bg p-2.5 text-sm text-ink"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingReviewId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            loading={updateReview.isPending}
                            onClick={() => {
                              updateReview.mutate(
                                {
                                  reviewId: rev.id,
                                  payload: {
                                    rating: editRating,
                                    text: editText.trim(),
                                  },
                                },
                                {
                                  onSuccess: () => {
                                    setEditingReviewId(null);
                                    showToast("Review updated.", "success");
                                  },
                                  onError: (err) => {
                                    showToast(getErrorMessage(err), "error");
                                  },
                                }
                              );
                            }}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : rev.text ? (
                      <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                        {rev.text}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {totalReviewPages > 1 ? (
              <div className="flex items-center justify-between pt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={reviewPage <= 1}
                  onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-ink-muted">
                  Page {reviewPage} of {totalReviewPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={reviewPage >= totalReviewPages}
                  onClick={() =>
                    setReviewPage((p) => Math.min(totalReviewPages, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {suggestionPopupOpen &&
      postReviewSuggestions &&
      postReviewSuggestions.items.length > 0 ? (
        <div
          role="dialog"
          aria-label="AI book recommendation"
          className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-md rounded-2xl border border-accent bg-surface p-5 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-accent">
                AI Recommended Book
              </p>
              <h3 className="mt-0.5 font-serif text-base font-semibold text-ink">
                {postReviewSuggestions.sentiment === "positive"
                  ? "Glad you enjoyed it! Try this next:"
                  : "Not your style? Try this instead:"}
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loadingSuggestions}
                onClick={handleRefreshPopupSuggestions}
                className="rounded-lg border border-border bg-surface-muted px-2 py-1 text-xs font-medium text-ink hover:bg-border/60 disabled:opacity-50"
              >
                {loadingSuggestions ? "..." : "Refresh ↻"}
              </button>
              <button
                type="button"
                onClick={() => setSuggestionPopupOpen(false)}
                aria-label="Close AI suggestion"
                className="rounded-lg px-2 py-1 text-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {postReviewSuggestions.items.slice(0, 4).map((rec) => (
              <Link
                key={rec.book.id}
                to={`/library/${rec.book.id}`}
                onClick={() => setSuggestionPopupOpen(false)}
                className="block rounded-xl border border-border bg-bg p-3.5 transition-colors hover:border-accent"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span className="font-medium text-accent">
                    {rec.book.genre || "Library Pick"}
                  </span>
                  <span>
                    {rec.book.average_rating !== null &&
                    rec.book.average_rating !== undefined
                      ? `★ ${rec.book.average_rating.toFixed(1)}`
                      : "Published"}
                  </span>
                </div>
                <p className="mt-1 font-serif text-sm font-semibold text-ink">
                  {rec.book.title}
                </p>
                <p className="text-xs text-ink-muted">
                  By {rec.book.author_name} · {rec.reason}
                </p>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <Modal
        open={listeningModalOpen}
        onClose={() => setListeningModalOpen(false)}
        title="Manage Book Listening (Audiobook)"
        description={
          audiobook
            ? `Currently active as ${getVoiceChoiceOwnerLabel(audiobook.voice_choice_by)}: ${getVoiceLabel(audiobook.voice_id)}`
            : "Enable audio narration for this published book in your chosen voice."
        }
      >
        <div className="space-y-4">
          <VoiceSelectorPanel
            selectedVoice={listeningVoice}
            onSelectVoice={setListeningVoice}
            allowClone={true}
            isCloneMode={listeningCloneMode}
            onToggleCloneMode={setListeningCloneMode}
            refAudio={listeningRefAudio}
            onChangeRefAudio={setListeningRefAudio}
            refText={listeningRefText}
            onChangeRefText={setListeningRefText}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {audiobook ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={savingListening}
                onClick={() => {
                  setSavingListening(true);
                  void disableBookListeningApi(book.id)
                    .then(() => {
                      setAudiobook(null);
                      setListeningModalOpen(false);
                      showToast("Listening disabled for this book.", "info");
                    })
                    .catch((err) => showToast(getErrorMessage(err), "error"))
                    .finally(() => setSavingListening(false));
                }}
              >
                Remove Listening
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setListeningModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                loading={savingListening}
                onClick={() => {
                  if (
                    listeningCloneMode &&
                    (!listeningRefAudio || !listeningRefText.trim())
                  ) {
                    showToast(
                      "Please record or upload a 10s voice clip and enter its exact transcript.",
                      "warning"
                    );
                    return;
                  }
                  setSavingListening(true);
                  const action =
                    listeningCloneMode && listeningRefAudio
                      ? setBookListeningWithCloneApi({
                          bookId: book.id,
                          refAudio: listeningRefAudio,
                          refText: listeningRefText.trim(),
                        }).then((res) => {
                          setListeningRefAudio(null);
                          return res.audiobook;
                        })
                      : setBookListeningApi(book.id, {
                          voice_id: listeningVoice,
                        });
                  void action
                    .then(() => getAudiobookByBookApi(book.id))
                    .then((fresh) => {
                      setAudiobook(fresh);
                      setListeningModalOpen(false);
                      showToast("Listening enabled & published to Audiobooks!", "success");
                    })
                    .catch((err) => showToast(getErrorMessage(err), "error"))
                    .finally(() => setSavingListening(false));
                }}
              >
                {audiobook ? "Update Voice" : "Enable Listening"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={adminDeleteOpen}
        onClose={() => setAdminDeleteOpen(false)}
        onConfirm={() => {
          deleteBook.mutate(book.id, {
            onSuccess: () => {
              setAdminDeleteOpen(false);
              showToast(`"${book.title}" deleted.`, "success");
              navigate("/library", { replace: true });
            },
            onError: (err) => {
              showToast(getErrorMessage(err), "error");
            },
          });
        }}
        title="Delete book (Admin)"
        message={`Permanently delete "${book.title}" by ${book.author.name} and all of its chapters and editions? This cannot be undone.`}
        confirmLabel="Delete book"
        danger
        loading={deleteBook.isPending}
      />
    </div>
  );
}
