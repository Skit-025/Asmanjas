import { useEffect, useMemo, useState } from "react";

import {
  BOOK_PAGE_THEMES,
  getBookPageTheme,
  isThemeRecommendedForGenre,
  type PageThemeRange,
} from "../../data/pageThemes";
import type { ChapterPageSpan } from "../../utils/paginateChapter";
import { Button } from "./Button";
import { Modal } from "./Modal";
import { PageThemeDecor } from "./PageThemeDecor";

export interface PageThemesModalProps {
  open: boolean;
  bookGenre?: string;
  estimatedTotalPages: number;
  chapterSpans?: ChapterPageSpan[];
  initialRanges: PageThemeRange[];
  isLocked?: boolean;
  isPublished?: boolean;
  themeChangeCount?: number;
  pendingThemeChange?: boolean;
  saving?: boolean;
  onSave: (ranges: PageThemeRange[]) => Promise<void> | void;
  onClose: () => void;
}

export function PageThemesModal({
  open,
  bookGenre = "",
  estimatedTotalPages,
  chapterSpans = [],
  initialRanges,
  isLocked = false,
  isPublished = false,
  themeChangeCount = 0,
  pendingThemeChange = false,
  saving = false,
  onSave,
  onClose,
}: PageThemesModalProps) {
  const remainingPostPublishChanges = Math.max(0, 2 - themeChangeCount);
  const canEditThemes = isPublished
    ? remainingPostPublishChanges > 0 && !pendingThemeChange
    : !isLocked;
  const effectiveLocked = !canEditThemes;
  const [ranges, setRanges] = useState<PageThemeRange[]>(initialRanges);
  const [selectedThemeId, setSelectedThemeId] = useState<string>(() => {
    const rec = BOOK_PAGE_THEMES.find((t) =>
      isThemeRecommendedForGenre(t, bookGenre)
    );
    return rec?.id ?? BOOK_PAGE_THEMES[1].id;
  });
  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(
    Math.max(10, Math.min(25, estimatedTotalPages || 20))
  );
  const [label, setLabel] = useState<string>("");
  const [genreFilter, setGenreFilter] = useState<"all" | "recommended">("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const sorted = [...initialRanges].sort(
      (a, b) => a.start_page - b.start_page || a.end_page - b.end_page
    );
    setRanges(sorted);
    const maxEnd = sorted.reduce((m, r) => Math.max(m, r.end_page), 0);
    const nextStart = maxEnd > 0 ? maxEnd + 1 : 1;
    setStartPage(nextStart);
    setEndPage(
      Math.max(nextStart, Math.min(nextStart + 14, Math.max(estimatedTotalPages, nextStart + 14)))
    );
    setLabel("");
    setErrorMsg(null);
  }, [open, initialRanges, estimatedTotalPages]);

  const filteredThemes = useMemo(() => {
    if (genreFilter === "recommended" && bookGenre.trim()) {
      const rec = BOOK_PAGE_THEMES.filter((t) =>
        isThemeRecommendedForGenre(t, bookGenre)
      );
      if (rec.length > 0) return rec;
    }
    return BOOK_PAGE_THEMES;
  }, [genreFilter, bookGenre]);

  const selectedTheme = getBookPageTheme(selectedThemeId);

  const handleAddRange = () => {
    setErrorMsg(null);
    const s = Math.max(1, Math.floor(Number(startPage) || 1));
    const e = Math.max(1, Math.floor(Number(endPage) || 1));
    if (e < s) {
      setErrorMsg("End page must be greater than or equal to start page.");
      return;
    }
    const next: PageThemeRange = {
      id: `range-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      start_page: s,
      end_page: e,
      theme_id: selectedThemeId,
      label: label.trim(),
    };
    const updated = [...ranges, next].sort(
      (a, b) => a.start_page - b.start_page || a.end_page - b.end_page
    );
    setRanges(updated);
    const nextStart = e + 1;
    setStartPage(nextStart);
    setEndPage(nextStart + 14);
    setLabel("");
  };

  const handleRemoveRange = (id: string) => {
    setRanges((prev) => prev.filter((r) => r.id !== id));
  };

  const handleApplyFullBook = () => {
    const total = Math.max(1, estimatedTotalPages || 200);
    setStartPage(1);
    setEndPage(total);
  };

  const hasOverlap = useMemo(() => {
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i].start_page <= ranges[i - 1].end_page) return true;
    }
    return false;
  }, [ranges]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Indian & Genre Page Themes"
      description="Assign atmospheric Indian heritage visuals to specific page ranges (e.g. Pages 1–18, Pages 19–36)."
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
        {isPublished ? (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              pendingThemeChange
                ? "border-warning/40 bg-warning/10 text-warning"
                : remainingPostPublishChanges === 0
                ? "border-danger/40 bg-danger/10 text-danger"
                : "border-accent/40 bg-accent/10 text-ink"
            }`}
          >
            {pendingThemeChange ? (
              <p className="font-medium">
                A theme change request is currently pending Admin approval.
              </p>
            ) : remainingPostPublishChanges === 0 ? (
              <p className="font-medium">
                Post-publication theme change limit reached (2 of 2 used).
              </p>
            ) : (
              <p>
                <strong>Published Book:</strong> You can request{" "}
                <strong>{remainingPostPublishChanges}</strong> more page theme{" "}
                {remainingPostPublishChanges === 1 ? "change" : "changes"} (of 2
                allowed). Changes go live once approved by an Admin.
              </p>
            )}
          </div>
        ) : null}

        {/* Header info & Genre filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/60 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-ink-muted">
            <span>
              Genre:{" "}
              <strong className="text-ink">
                {bookGenre.trim() || "General"}
              </strong>
            </span>
            <span>·</span>
            <span>
              Est. Book Length:{" "}
              <strong className="text-ink">{estimatedTotalPages} pages</strong>
            </span>
          </div>
          {bookGenre.trim() ? (
            <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setGenreFilter("all")}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  genreFilter === "all"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                All Themes ({BOOK_PAGE_THEMES.length})
              </button>
              <button
                type="button"
                onClick={() => setGenreFilter("recommended")}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  genreFilter === "recommended"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                For {bookGenre}
              </button>
            </div>
          ) : null}
        </div>

        {/* Theme Visual Gallery */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            1. Choose a Page Theme
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {filteredThemes.map((t) => {
              const active = t.id === selectedThemeId;
              const recommended = isThemeRecommendedForGenre(t, bookGenre);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={effectiveLocked}
                  onClick={() => setSelectedThemeId(t.id)}
                  className={`group relative overflow-hidden rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-accent ring-2 ring-accent/30"
                      : "border-border hover:border-accent/60"
                  } ${effectiveLocked ? "opacity-75 cursor-not-allowed" : ""}`}
                  style={{ background: t.bgStyle, color: t.textColor }}
                >
                  <PageThemeDecor theme={t} />
                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-serif text-sm font-bold leading-snug">
                          {t.name}
                        </p>
                        <p
                          className="text-[10px] font-medium uppercase tracking-wider"
                          style={{ color: t.accentColor }}
                        >
                          {t.indianOrigin}
                        </p>
                      </div>
                      {recommended ? (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                          style={{
                            backgroundColor: t.highlightBg,
                            color: t.accentColor,
                            border: `1px solid ${t.borderColor}`,
                          }}
                        >
                          Genre Match
                        </span>
                      ) : null}
                    </div>
                    <p
                      className="mt-1.5 text-[11px] leading-relaxed"
                      style={{ color: t.mutedColor }}
                    >
                      {t.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {t.genres.slice(0, 3).map((g) => (
                        <span
                          key={g}
                          className="rounded px-1.5 py-0.5 text-[9px] font-medium"
                          style={{
                            backgroundColor: t.highlightBg,
                            color: t.textColor,
                          }}
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Add Range Form */}
        {!effectiveLocked ? (
          <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                2. Assign &ldquo;{selectedTheme.name}&rdquo; to Page Range
              </p>
              <button
                type="button"
                onClick={handleApplyFullBook}
                className="text-[11px] font-medium text-accent hover:underline"
              >
                Fill Full Book (1–{Math.max(1, estimatedTotalPages || 200)})
              </button>
            </div>

            {chapterSpans.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Chapters:
                </span>
                {chapterSpans.map((ch) => (
                  <button
                    key={ch.chapterId}
                    type="button"
                    onClick={() => {
                      setStartPage(ch.startPage);
                      setEndPage(ch.endPage);
                      setLabel(`Ch. ${ch.position}: ${ch.title}`);
                    }}
                    title={`Select Ch. ${ch.position}: ${ch.title} (Pages ${ch.startPage}–${ch.endPage})`}
                    className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent hover:text-accent"
                  >
                    Ch.{ch.position} ({ch.startPage}–{ch.endPage})
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div>
                <label className="block text-[11px] font-medium text-ink-muted">
                  From Page
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={startPage}
                  onChange={(e) => setStartPage(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-ink-muted">
                  To Page
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={endPage}
                  onChange={(e) => setEndPage(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-ink-muted">
                  Scene / Section Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Ujjayini Cremation Ground"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {errorMsg ? (
              <p className="text-xs font-medium text-danger">{errorMsg}</p>
            ) : null}

            <div className="flex justify-end">
              <Button size="sm" variant="secondary" onClick={handleAddRange}>
                + Add Theme Range
              </Button>
            </div>
          </div>
        ) : null}

        {/* Active Page Ranges */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              3. Active Page-Range Themes ({ranges.length})
            </p>
            {hasOverlap ? (
              <span className="text-[11px] text-warning">
                Overlapping ranges use the first matching rule.
              </span>
            ) : null}
          </div>

          {ranges.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3.5 py-4 text-center text-xs text-ink-muted">
              No page themes assigned yet. Readers will see standard paper until you add one or more page ranges above.
            </p>
          ) : (
            <div className="space-y-2">
              {ranges.map((r) => {
                const t = getBookPageTheme(r.theme_id);
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="h-8 w-8 shrink-0 rounded-lg border shadow-sm"
                        style={{
                          background: t.bgStyle,
                          borderColor: t.accentColor,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink">
                            Pages {r.start_page}–{r.end_page}
                          </span>
                          <span className="truncate font-serif text-sm font-semibold text-ink">
                            {t.name}
                          </span>
                        </div>
                        {r.label ? (
                          <p className="truncate text-xs text-ink-muted">
                            {r.label}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {!effectiveLocked ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveRange(r.id)}
                        className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-danger hover:bg-danger/10"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
          <Button size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {!effectiveLocked ? (
            <Button
              size="sm"
              loading={saving}
              onClick={async () => {
                let toSave = ranges;
                if (toSave.length === 0) {
                  const s = Math.max(1, Math.floor(Number(startPage) || 1));
                  const e = Math.max(
                    s,
                    Math.floor(Number(endPage) || estimatedTotalPages || s)
                  );
                  toSave = [
                    {
                      id: `range-${Date.now()}`,
                      start_page: s,
                      end_page: e,
                      theme_id: selectedThemeId,
                      label: label.trim(),
                    },
                  ];
                }
                await onSave(toSave);
                onClose();
              }}
            >
              {isPublished
                ? "Request Theme Change (Admin Approval)"
                : "Save Page Themes"}
            </Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
