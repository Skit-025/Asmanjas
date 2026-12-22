import { FormEvent, useState } from "react";

import { useConfirmDeleteBookMutation } from "../../api/books";
import { getErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { Button } from "./Button";

export interface ConfirmPasswordDeleteModalProps {
  book: { id: string; title: string } | null;
  onClose: () => void;
  onDeleted?: () => void;
}

export function ConfirmPasswordDeleteModal({
  book,
  onClose,
  onDeleted,
}: ConfirmPasswordDeleteModalProps) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const confirmDelete = useConfirmDeleteBookMutation();
  const { showToast } = useToast();

  if (!book) {
    return null;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg("Please enter your password.");
      return;
    }
    setErrorMsg(null);
    confirmDelete.mutate(
      { bookId: book.id, password },
      {
        onSuccess: () => {
          setPassword("");
          onClose();
          showToast(`"${book.title}" deleted permanently.`, "success");
          onDeleted?.();
        },
        onError: (err) => {
          setErrorMsg(getErrorMessage(err));
        },
      }
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm book deletion"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-danger">
              Permanent Action
            </p>
            <h2 className="font-serif text-lg font-semibold text-ink">
              Delete "{book.title}"?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-sm font-semibold text-ink-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        <p className="mt-3 text-sm text-ink-muted">
          This will permanently delete this book, its chapters, and any published
          edition. Enter your account password to confirm.
        </p>

        {errorMsg ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="relative">
            <label htmlFor="confirm-delete-password" className="sr-only">
              Password
            </label>
            <input
              id="confirm-delete-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoFocus
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 pr-16 text-sm text-ink"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-medium text-ink-muted hover:text-ink"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="danger"
              loading={confirmDelete.isPending}
            >
              Confirm Delete
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
