import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useCreateBookMutation } from "../../api/books";
import { getErrorMessage } from "../../api/client";
import bookReferenceImg from "../../assets/Book reference.jpg";
import { useToast } from "../../context/ToastContext";
import { BOOK_SIZE_OPTIONS, DEFAULT_BOOK_SIZE } from "../../data/bookSizes";
import { Button } from "./Button";
import { Modal } from "./Modal";

export interface NewBookModalProps {
  open: boolean;
  onClose: () => void;
}

export function NewBookModal({ open, onClose }: NewBookModalProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createBook = useCreateBookMutation();

  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [bookSize, setBookSize] = useState(DEFAULT_BOOK_SIZE);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  const handleClose = () => {
    if (!createBook.isPending) {
      setTitleError(null);
      onClose();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError("Book title is required.");
      return;
    }
    setTitleError(null);

    createBook.mutate(
      {
        title: trimmed,
        genre: genre.trim(),
        description: description.trim(),
        cover_url: "",
        tags: [],
        font_family: "Lora",
        book_size: bookSize,
      },
      {
        onSuccess: (created) => {
          setTitle("");
          setGenre("");
          setDescription("");
          setBookSize(DEFAULT_BOOK_SIZE);
          onClose();
          showToast("Book created.", "success");
          navigate(`/books/${created.id}/edit`);
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Start a new book"
      description="Create a draft and begin writing chapter by chapter."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="new-book-title"
            className="block text-sm font-medium text-ink"
          >
            Title
          </label>
          <input
            id="new-book-title"
            type="text"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Monsoon Letters"
            className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
          {titleError ? (
            <p className="mt-1 text-xs text-danger">{titleError}</p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="new-book-genre"
            className="block text-sm font-medium text-ink"
          >
            Genre
          </label>
          <input
            id="new-book-genre"
            type="text"
            maxLength={80}
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            placeholder="e.g. Literary Fiction, Fantasy, Essays"
            className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="new-book-size"
              className="block text-sm font-medium text-ink"
            >
              Book Layout / Size
            </label>
            <button
              type="button"
              onClick={() => setReferenceOpen(true)}
              className="text-xs font-medium text-accent hover:underline"
            >
              Reference →
            </button>
          </div>
          <select
            id="new-book-size"
            value={bookSize}
            onChange={(e) => setBookSize(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          >
            {BOOK_SIZE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} — {opt.categories.join(", ")} ({opt.subtitle})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="new-book-description"
            className="block text-sm font-medium text-ink"
          >
            Description
          </label>
          <textarea
            id="new-book-description"
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="A short synopsis for readers..."
            className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            variant="secondary"
            onClick={handleClose}
            disabled={createBook.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" loading={createBook.isPending}>
            Create & Open Studio
          </Button>
        </div>
      </form>

      {referenceOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setReferenceOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Standard Book Sizes Reference
                </h3>
                <p className="text-xs text-ink-muted">
                  Choose the trim size that best fits your book&apos;s genre and reading experience.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReferenceOpen(false)}
                className="rounded-lg px-2 py-1 text-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                ✕
              </button>
            </div>
            <img
              src={bookReferenceImg}
              alt="Standard Book Sizes Reference"
              className="mx-auto max-h-[70vh] w-auto rounded-xl border border-border object-contain"
            />
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
