import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { updateBookApi } from "../../api/books";
import { getErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { Button } from "./Button";
import { Modal } from "./Modal";

export interface RenameBookModalProps {
  book: { id: string; title: string } | null;
  onClose: () => void;
}

export function RenameBookModal({ book, onClose }: RenameBookModalProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (book) {
      setTitle(book.title);
      setError(null);
    }
  }, [book]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!book) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Book name cannot be empty.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateBookApi(book.id, { title: trimmed });
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      await queryClient.invalidateQueries({ queryKey: ["book", book.id] });
      showToast("Book name updated", "success");
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(book)}
      onClose={onClose}
      title="Rename Book"
      description="Update your draft book's name."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="rename-book-input"
            className="block text-xs font-medium text-ink-muted"
          >
            Book Name
          </label>
          <input
            id="rename-book-input"
            type="text"
            maxLength={200}
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </div>

        {error ? (
          <p className="text-xs font-medium text-danger">{error}</p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={saving}>
            Save Name
          </Button>
        </div>
      </form>
    </Modal>
  );
}
