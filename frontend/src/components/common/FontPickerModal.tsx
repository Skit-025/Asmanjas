import { useEffect, useMemo, useState } from "react";

import {
  BOOK_FONTS,
  type FontCategory,
  getFontCssFamily,
  loadGoogleFonts,
} from "../../data/fonts";

export interface FontPickerModalProps {
  open: boolean;
  selectedFont: string;
  authorChoiceFont?: string;
  title?: string;
  onSelect: (fontName: string) => void;
  onClose: () => void;
}

const CATEGORIES: readonly ("All" | FontCategory)[] = [
  "All",
  "Serif",
  "Sans",
  "Display",
  "Handwriting",
  "Mono",
];

export function FontPickerModal({
  open,
  selectedFont,
  authorChoiceFont,
  title = "Choose Typography",
  onSelect,
  onClose,
}: FontPickerModalProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | FontCategory>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BOOK_FONTS.filter((f) => {
      if (category !== "All" && f.category !== category) {
        return false;
      }
      if (!q) return true;
      return f.name.toLowerCase().includes(q);
    });
  }, [query, category]);

  // Load Google Fonts CSS for currently visible options so every font renders in its own typeface
  useEffect(() => {
    if (!open) return;
    const names = filtered.slice(0, 50).map((f) => f.name);
    if (authorChoiceFont) {
      names.unshift(authorChoiceFont);
    }
    loadGoogleFonts(names);
  }, [open, filtered, authorChoiceFont]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-surface p-6 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              {BOOK_FONTS.length} Fonts Available
            </p>
            <h2 className="font-serif text-lg font-semibold text-ink">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close font picker"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-muted text-sm font-semibold text-ink-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* Search & Category Tabs */}
        <div className="mt-4 space-y-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search fonts by name (e.g. Garamond, Merriweather, Caveat)..."
            autoFocus
            className="w-full rounded-lg border border-border bg-bg px-3.5 py-2 text-sm text-ink"
          />

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  category === cat
                    ? "bg-accent text-white"
                    : "border border-border bg-surface-muted text-ink-muted hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Pinned Author's Choice (in Reader mode) */}
        {authorChoiceFont ? (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => {
                onSelect(authorChoiceFont);
                onClose();
              }}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all ${
                selectedFont.toLowerCase() === authorChoiceFont.toLowerCase()
                  ? "border-accent bg-accent/10"
                  : "border-accent/40 bg-bg hover:bg-surface-muted"
              }`}
            >
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  Author&apos;s Choice
                </span>
                <p
                  className="mt-0.5 text-lg text-ink"
                  style={{ fontFamily: getFontCssFamily(authorChoiceFont) }}
                >
                  {authorChoiceFont}
                </p>
              </div>
              <span className="text-xs font-semibold text-accent">
                {selectedFont.toLowerCase() === authorChoiceFont.toLowerCase()
                  ? "Active ✓"
                  : "Use Author's Font"}
              </span>
            </button>
          </div>
        ) : null}

        {/* Scrollable Font List (Each font name written in its own typeface) */}
        <ul className="mt-4 flex-1 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border bg-bg">
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-ink-muted">
              No fonts match "{query}".
            </li>
          ) : (
            filtered.map((font) => {
              const active =
                selectedFont.toLowerCase() === font.name.toLowerCase();
              return (
                <li key={font.name}>
                  <button
                    type="button"
                    onClick={() => {
                      loadGoogleFonts([font.name]);
                      onSelect(font.name);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted ${
                      active ? "bg-accent/10" : ""
                    }`}
                  >
                    <span
                      className="text-lg text-ink"
                      style={{ fontFamily: getFontCssFamily(font.name) }}
                    >
                      {font.name}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {font.category}
                      </span>
                      {active ? (
                        <span className="text-xs font-semibold text-accent">
                          ✓
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
