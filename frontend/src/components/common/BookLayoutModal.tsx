import { useState } from "react";

import bookReferenceImg from "../../assets/Book reference.jpg";
import { BOOK_SIZE_OPTIONS, getBookSizeOption } from "../../data/bookSizes";
import { Modal } from "./Modal";

export interface BookLayoutModalProps {
  open: boolean;
  selectedSize: string;
  authorChoiceSize: string;
  onSelect: (sizeId: string) => void;
  onClose: () => void;
}

export function BookLayoutModal({
  open,
  selectedSize,
  authorChoiceSize,
  onSelect,
  onClose,
}: BookLayoutModalProps) {
  const [showChart, setShowChart] = useState(false);
  const authorOpt = getBookSizeOption(authorChoiceSize);

  return (
    <Modal
      open={open}
      onClose={() => {
        setShowChart(false);
        onClose();
      }}
      title="Book Layout & Size"
      description="Switch between every standard trim layout or return to the Author's Choice."
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">
            Current: <strong className="text-ink">{selectedSize} in</strong>
          </span>
          <button
            type="button"
            onClick={() => setShowChart((prev) => !prev)}
            className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-accent hover:border-accent"
          >
            {showChart ? "← Back to Layouts" : "Reference →"}
          </button>
        </div>

        {showChart ? (
          <div className="overflow-hidden rounded-xl border border-border bg-bg p-2">
            <img
              src={bookReferenceImg}
              alt="Standard Book Sizes Reference"
              className="mx-auto max-h-[65vh] w-auto rounded-lg object-contain"
            />
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {/* Pinned Author's Choice */}
            <button
              type="button"
              onClick={() => {
                onSelect(authorOpt.id);
                onClose();
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                selectedSize === authorOpt.id
                  ? "border-accent bg-accent/10"
                  : "border-border bg-surface-muted hover:border-accent/60"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className="shrink-0 rounded border border-accent/60 bg-surface shadow-sm"
                  style={{
                    width: `${Math.round(authorOpt.widthIn * 3.4)}px`,
                    height: `${Math.round(authorOpt.heightIn * 3.4)}px`,
                  }}
                />
                <div>
                  <span className="inline-block rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                    Author&apos;s Choice
                  </span>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {authorOpt.label}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {authorOpt.categories.join(", ")} · {authorOpt.subtitle}
                  </p>
                </div>
              </div>
              {selectedSize === authorOpt.id ? (
                <span className="text-xs font-semibold text-accent">Active</span>
              ) : null}
            </button>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {BOOK_SIZE_OPTIONS.map((opt) => {
                const active = selectedSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelect(opt.id);
                      onClose();
                    }}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? "border-accent bg-accent/10"
                        : "border-border bg-bg hover:border-accent/60"
                    }`}
                  >
                    <div
                      className={`shrink-0 rounded border shadow-sm ${
                        active
                          ? "border-accent bg-accent/20"
                          : "border-border bg-surface"
                      }`}
                      style={{
                        width: `${Math.round(opt.widthIn * 3.2)}px`,
                        height: `${Math.round(opt.heightIn * 3.2)}px`,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {opt.label}
                      </p>
                      <p className="truncate text-[11px] font-medium text-accent">
                        {opt.categories.join(" · ")}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">
                        {opt.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
