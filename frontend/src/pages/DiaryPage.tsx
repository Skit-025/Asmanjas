import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getErrorMessage } from "../api/client";
import {
  autosaveDiaryContentApi,
  DiaryEntryOut,
  useCreateDiaryMutation,
  useDeleteDiaryMutation,
  useDiaryEntriesQuery,
  useUpdateDiaryMutation,
} from "../api/diary";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { TiptapEditor } from "../components/editor/TiptapEditor";
import { useToast } from "../context/ToastContext";
import type { TiptapJson } from "../hooks/useAutosave";

export function DiaryPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DiaryEntryOut | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");

  const [titleInput, setTitleInput] = useState("");
  const [moodInput, setMoodInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  const autosaveTimerRef = useRef<number | null>(null);

  const entriesQuery = useDiaryEntriesQuery({
    q: search.trim() || undefined,
    tag: tagFilter.trim() || undefined,
  });
  const createEntry = useCreateDiaryMutation();
  const updateEntry = useUpdateDiaryMutation();
  const deleteEntry = useDeleteDiaryMutation();

  const entries = entriesQuery.data ?? [];
  const activeEntry =
    entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;

  useEffect(() => {
    if (activeEntry) {
      setSelectedId(activeEntry.id);
      setTitleInput(activeEntry.title);
      setMoodInput(activeEntry.mood);
      setTagsInput(activeEntry.tags.join(", "));
      setSaveState("saved");
    }
  }, [activeEntry?.id]);

  const handleNewEntry = () => {
    createEntry.mutate(
      { title: "Untitled entry" },
      {
        onSuccess: (created) => {
          setSelectedId(created.id);
          showToast("New private diary entry created.", "success");
        },
        onError: (err) => showToast(getErrorMessage(err), "error"),
      }
    );
  };

  const handleSaveMeta = (e: FormEvent) => {
    e.preventDefault();
    if (!activeEntry) {
      return;
    }
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    updateEntry.mutate(
      {
        entryId: activeEntry.id,
        payload: {
          title: titleInput.trim(),
          mood: moodInput.trim(),
          tags: parsedTags,
        },
      },
      {
        onSuccess: () => showToast("Entry details saved.", "success"),
        onError: (err) => showToast(getErrorMessage(err), "error"),
      }
    );
  };

  const handleContentChange = (json: TiptapJson) => {
    if (!activeEntry) {
      return;
    }
    setSaveState("dirty");
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    const targetId = activeEntry.id;
    autosaveTimerRef.current = window.setTimeout(() => {
      setSaveState("saving");
      void autosaveDiaryContentApi(targetId, json)
        .then(() => setSaveState("saved"))
        .catch((err) => showToast(getErrorMessage(err), "error"));
    }, 1200);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) {
      return;
    }
    deleteEntry.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        setSelectedId(null);
        showToast("Diary entry deleted.", "info");
      },
      onError: (err) => showToast(getErrorMessage(err), "error"),
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            Encrypted Private Journal
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            My Diary
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Strictly private and encrypted at rest. Never shared in search,
            recommendations, or publishing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => navigate("/music")}
            title="Music Library"
            aria-label="Music Library"
            className="inline-flex items-center gap-1.5"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
              <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
            </svg>
            <span>Music</span>
          </Button>
          <Button onClick={handleNewEntry} loading={createEntry.isPending}>
            New entry
          </Button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[280px_1fr]">
        {/* Left List & Filters */}
        <aside className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search diary..."
            className="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-ink"
          />
          <input
            type="text"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            placeholder="Filter by tag..."
            className="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-ink"
          />

          {entriesQuery.isLoading ? (
            <div className="flex justify-center py-8">
              <Spinner label="Loading diary..." />
            </div>
          ) : entriesQuery.isError ? (
            <p className="text-xs text-danger">
              {getErrorMessage(entriesQuery.error)}
            </p>
          ) : entries.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-muted">
              No diary entries yet.
            </p>
          ) : (
            <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                      entry.id === activeEntry?.id
                        ? "border-accent/50 bg-accent/10"
                        : "border-transparent hover:bg-surface-muted"
                    }`}
                  >
                    <p className="truncate font-serif text-sm font-semibold text-ink">
                      {entry.title || "Untitled entry"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {entry.entry_date}
                      {entry.mood ? ` · ${entry.mood}` : ""}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Right Editor */}
        <section className="rounded-xl border border-border bg-surface p-6">
          {activeEntry ? (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveMeta}
                className="grid gap-3 border-b border-border pb-4 sm:grid-cols-[1fr_140px_1fr_auto]"
              >
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Entry title"
                  className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-ink"
                />
                <input
                  type="text"
                  value={moodInput}
                  onChange={(e) => setMoodInput(e.target.value)}
                  placeholder="Mood"
                  className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-ink"
                />
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags (comma separated)"
                  className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-ink"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    loading={updateEntry.isPending}
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setDeleteTarget(activeEntry)}
                  >
                    Delete
                  </Button>
                </div>
              </form>

              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Date: {activeEntry.entry_date}</span>
                <span>
                  {saveState === "saving"
                    ? "Encrypting & saving..."
                    : saveState === "dirty"
                    ? "Unsaved..."
                    : "Encrypted & saved"}
                </span>
              </div>

              <TiptapEditor
                chapterId={activeEntry.id}
                initialContent={activeEntry.content as TiptapJson}
                isLocked={false}
                onContentChange={(json) => handleContentChange(json)}
              />
            </div>
          ) : (
            <EmptyState
              title="Your private diary is empty"
              description="Create an entry to capture personal thoughts, daily reflections, or private notes."
              action={<Button onClick={handleNewEntry}>Write first entry</Button>}
            />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete diary entry"
        message={`Permanently delete "${deleteTarget?.title || "this entry"}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleteEntry.isPending}
      />
    </div>
  );
}
