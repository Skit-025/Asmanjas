import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { FormEvent, useState } from "react";

import {
  useCreateChapterMutation,
  useDeleteChapterMutation,
  useRenameChapterMutation,
  useReorderChaptersMutation,
} from "../../api/chapters";
import { getErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import type { ChapterOut } from "../../types/chapter";
import { estimateChapterPageRanges, type ChapterPageSpan } from "../../utils/paginateChapter";
import { Button } from "../common/Button";
import { ConfirmDialog } from "../common/ConfirmDialog";

interface SortableChapterItemProps {
  chapter: ChapterOut;
  pageSpan?: ChapterPageSpan;
  isActive: boolean;
  isLocked: boolean;
  onSelect: (chapterId: string) => void;
  onStartRename: (chapter: ChapterOut) => void;
  onRequestDelete: (chapter: ChapterOut) => void;
}

function SortableChapterItem({
  chapter,
  pageSpan,
  isActive,
  isLocked,
  onSelect,
  onStartRename,
  onRequestDelete,
}: SortableChapterItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: chapter.id, disabled: isLocked });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`group rounded-lg border transition-colors ${
        isDragging ? "z-10 opacity-75 shadow-md" : ""
      } ${
        isActive
          ? "border-accent/50 bg-accent/10"
          : "border-transparent hover:bg-surface-muted"
      }`}
    >
      <div className="flex items-center gap-1.5 px-2 py-2">
        {!isLocked ? (
          <button
            type="button"
            aria-label={`Drag to reorder ${chapter.title}`}
            className="cursor-grab touch-none rounded px-1 py-0.5 text-xs text-ink-muted hover:text-ink active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            ⋮⋮
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => onSelect(chapter.id)}
          className="min-w-0 flex-1 text-left"
        >
          <p className="truncate text-sm font-medium text-ink">
            {chapter.position}. {chapter.title}
          </p>
          <p className="text-[11px] text-ink-muted">
            {chapter.word_count} {chapter.word_count === 1 ? "word" : "words"}
            {pageSpan ? (
              <span className="ml-1.5 text-accent/90 font-medium">
                · pp. {pageSpan.startPage}–{pageSpan.endPage}
              </span>
            ) : null}
          </p>
        </button>

        {!isLocked ? (
          <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <button
              type="button"
              onClick={() => onStartRename(chapter)}
              aria-label={`Rename ${chapter.title}`}
              className="rounded px-1.5 py-0.5 text-[11px] text-ink-muted hover:bg-border/60 hover:text-ink"
            >
              Rename
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(chapter)}
              aria-label={`Delete ${chapter.title}`}
              className="rounded px-1.5 py-0.5 text-[11px] text-danger hover:bg-danger/10"
            >
              Delete
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export interface ChapterSidebarProps {
  bookId: string;
  chapters: ChapterOut[];
  activeChapterId: string | undefined;
  isLocked: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectChapter: (chapterId: string) => void;
}

export function ChapterSidebar({
  bookId,
  chapters,
  activeChapterId,
  isLocked,
  mobileOpen,
  onCloseMobile,
  onSelectChapter,
}: ChapterSidebarProps) {
  const { showToast } = useToast();
  const createChapter = useCreateChapterMutation(bookId);
  const renameChapter = useRenameChapterMutation(bookId);
  const deleteChapter = useDeleteChapterMutation(bookId);
  const reorderChapters = useReorderChaptersMutation(bookId);

  const [newTitle, setNewTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ChapterOut | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) {
      return;
    }
    createChapter.mutate(
      { title: trimmed },
      {
        onSuccess: (created) => {
          setNewTitle("");
          setAdding(false);
          onSelectChapter(created.id);
          onCloseMobile();
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  const handleRenameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!renamingId) {
      return;
    }
    const trimmed = renameValue.trim();
    if (!trimmed) {
      return;
    }
    renameChapter.mutate(
      { chapterId: renamingId, title: trimmed },
      {
        onSuccess: () => {
          setRenamingId(null);
          setRenameValue("");
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) {
      return;
    }
    const deletedId = deleteTarget.id;
    deleteChapter.mutate(deletedId, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast("Chapter deleted.", "info");
        if (deletedId === activeChapterId) {
          const remaining = chapters.filter((c) => c.id !== deletedId);
          if (remaining[0]) {
            onSelectChapter(remaining[0].id);
          }
        }
      },
      onError: (err) => {
        showToast(getErrorMessage(err), "error");
      },
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (isLocked) {
      return;
    }
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    const oldIndex = chapters.findIndex((c) => c.id === active.id);
    const newIndex = chapters.findIndex((c) => c.id === over.id);
    if (oldIndex < 0 || newIndex < 0) {
      return;
    }
    const reordered = arrayMove(chapters, oldIndex, newIndex);
    reorderChapters.mutate(
      reordered.map((c) => c.id),
      {
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Chapters ({chapters.length})
        </h2>
        {!isLocked ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAdding((prev) => !prev)}
          >
            {adding ? "Cancel" : "+ Add"}
          </Button>
        ) : null}
      </div>

      {adding && !isLocked ? (
        <form
          onSubmit={handleAddSubmit}
          className="border-b border-border p-3 space-y-2"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Chapter title..."
            maxLength={200}
            autoFocus
            className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-sm text-ink"
          />
          <Button
            type="submit"
            size="sm"
            className="w-full"
            loading={createChapter.isPending}
          >
            Add chapter
          </Button>
        </form>
      ) : null}

      {renamingId ? (
        <form
          onSubmit={handleRenameSubmit}
          className="border-b border-border bg-surface-muted/50 p-3 space-y-2"
        >
          <label className="block text-[11px] font-medium text-ink-muted">
            Rename chapter
          </label>
          <input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            maxLength={200}
            autoFocus
            className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-sm text-ink"
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              loading={renameChapter.isPending}
              className="flex-1"
            >
              Save
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setRenamingId(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex-1 overflow-y-auto p-2">
        {chapters.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-ink-muted">
            No chapters yet. Add your first chapter to begin writing.
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={chapters.map((c) => c.id)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="space-y-1">
                {(() => {
                  const { spans } = estimateChapterPageRanges(chapters);
                  const spanMap = new Map(spans.map((s) => [s.chapterId, s]));
                  return chapters.map((chapter) => (
                    <SortableChapterItem
                      key={chapter.id}
                      chapter={chapter}
                      pageSpan={spanMap.get(chapter.id)}
                      isActive={chapter.id === activeChapterId}
                      isLocked={isLocked}
                      onSelect={(id) => {
                        onSelectChapter(id);
                        onCloseMobile();
                      }}
                      onStartRename={(ch) => {
                        setRenamingId(ch.id);
                        setRenameValue(ch.title);
                      }}
                      onRequestDelete={(ch) => setDeleteTarget(ch)}
                    />
                  ));
                })()}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete chapter"
        message={`Are you sure you want to delete "${deleteTarget?.title ?? ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleteChapter.isPending}
      />
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        aria-label="Chapters"
        className="hidden w-72 shrink-0 border-r border-border bg-surface md:block"
      >
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chapters drawer"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface shadow-xl">
            <div className="flex justify-end border-b border-border px-3 py-2">
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close chapters drawer"
                className="rounded px-2 py-1 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{sidebarContent}</div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
