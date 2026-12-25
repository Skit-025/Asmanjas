import { FormEvent, KeyboardEvent, useState } from "react";

import { getErrorMessage } from "../../api/client";
import { useCreateReviewMutation } from "../../api/reviews";
import { useToast } from "../../context/ToastContext";
import { ApiClientError } from "../../types/api";
import { Button } from "../common/Button";

export interface ReviewFormProps {
  bookId: string;
  onReviewSubmitted?: (rating: number) => void;
}

const MAX_REVIEW_CHARS = 2000;

export function ReviewForm({ bookId, onReviewSubmitted }: ReviewFormProps) {
  const { showToast } = useToast();
  const createReview = useCreateReviewMutation(bookId);

  const [rating, setRating] = useState<number>(5);
  const [text, setText] = useState("");
  const [alreadyReviewed, setAlreadyReviewed] = useState(false);

  const handleStarKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    star: number
  ) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setRating(Math.min(5, star + 1));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setRating(Math.max(1, star - 1));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createReview.mutate(
      { rating, text: text.trim() },
      {
        onSuccess: () => {
          const submittedRating = rating;
          setText("");
          showToast("Review submitted. Thank you!", "success");
          onReviewSubmitted?.(submittedRating);
        },
        onError: (err) => {
          if (err instanceof ApiClientError && err.status === 409) {
            setAlreadyReviewed(true);
            showToast("You have already reviewed this book.", "info");
            return;
          }
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  if (alreadyReviewed) {
    return (
      <div className="rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
        You have already reviewed this book.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-border bg-surface p-6 shadow-sm"
    >
      <h3 className="font-serif text-lg font-semibold text-ink">
        Write a review
      </h3>

      <div className="mt-4">
        <span className="block text-sm font-medium text-ink">Rating</span>
        <div
          role="radiogroup"
          aria-label="Star rating"
          className="mt-1.5 flex items-center gap-1"
        >
          {[1, 2, 3, 4, 5].map((star) => {
            const active = star <= rating;
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={rating === star}
                aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                onClick={() => setRating(star)}
                onKeyDown={(e) => handleStarKeyDown(e, star)}
                className={`rounded px-1.5 py-1 text-xl transition-colors ${
                  active ? "text-warning" : "text-border hover:text-ink-muted"
                }`}
              >
                ★
              </button>
            );
          })}
          <span className="ml-2 text-xs text-ink-muted">{rating} / 5</span>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between">
          <label
            htmlFor="review-text"
            className="block text-sm font-medium text-ink"
          >
            Review (optional)
          </label>
          <span className="text-xs text-ink-muted">
            {text.length} / {MAX_REVIEW_CHARS}
          </span>
        </div>
        <textarea
          id="review-text"
          rows={3}
          maxLength={MAX_REVIEW_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Share your thoughts on this book..."
          className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
        />
      </div>

      <div className="mt-4 flex justify-end">
        <Button type="submit" loading={createReview.isPending}>
          Submit review
        </Button>
      </div>
    </form>
  );
}
