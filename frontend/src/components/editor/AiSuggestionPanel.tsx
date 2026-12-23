import { useEffect, useMemo, useState } from "react";

import type { AiMode } from "../../api/ai";
import { useToast } from "../../context/ToastContext";
import { ApiClientError } from "../../types/api";
import { computeWordDiff } from "../../utils/wordDiff";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";

export interface AiSuggestionPanelProps {
  mode: Exclude<AiMode, "fix_transcript">;
  original: string;
  suggestion: string | null;
  loading: boolean;
  error: unknown;
  documentChanged: boolean;
  onAccept: (suggestion: string) => void;
  onReject: () => void;
  onRetry: () => void;
}

export function AiSuggestionPanel({
  mode,
  original,
  suggestion,
  loading,
  error,
  documentChanged,
  onAccept,
  onReject,
  onRetry,
}: AiSuggestionPanelProps) {
  const { showToast } = useToast();
  const [countdown, setCountdown] = useState<number>(0);

  const apiError = error instanceof ApiClientError ? error : null;

  useEffect(() => {
    if (apiError?.status === 429) {
      setCountdown(apiError.retryAfter ?? 60);
    } else {
      setCountdown(0);
    }
  }, [apiError]);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdown]);

  const diffTokens = useMemo(() => {
    if (!suggestion) {
      return [];
    }
    return computeWordDiff(original, suggestion);
  }, [original, suggestion]);

  const title =
    mode === "grammar"
      ? "Grammar Suggestion"
      : mode === "hindi_translate"
      ? "Hindi Translation"
      : mode === "hindi_enhance"
      ? "Hindi Enhancement"
      : "Style Improvement";

  const canRetryError =
    apiError !== null &&
    (apiError.status === 502 ||
      apiError.status === 503 ||
      apiError.status === 504 ||
      apiError.status === 0 ||
      (apiError.status === 429 && countdown === 0));

  return (
    <aside
      aria-label={title}
      className="mx-auto mt-6 w-full max-w-prose rounded-xl border border-border bg-surface p-5 shadow-md"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            AI Assistant
          </p>
          <h3 className="font-serif text-base font-semibold text-ink">
            {title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onReject}
          className="rounded px-2 py-1 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
        >
          Close
        </button>
      </div>

      {loading ? (
        <div className="space-y-3 py-6">
          <div className="flex items-center gap-3">
            <Spinner size="sm" label="Generating suggestion..." />
            <span className="text-sm font-medium text-ink">
              {mode === "grammar"
                ? "Checking grammar and clarity..."
                : mode === "hindi_translate"
                ? "Converting text to Hindi..."
                : mode === "hindi_enhance"
                ? "Enhancing Hindi phrasing and flow..."
                : "Crafting style improvements..."}
            </span>
          </div>
          <div className="space-y-2 pt-1">
            <div className="h-3 w-11/12 animate-pulse rounded bg-surface-muted" />
            <div className="h-3 w-4/5 animate-pulse rounded bg-surface-muted" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-surface-muted" />
          </div>
          <p className="text-xs text-ink-muted">
            Waiting for AI response (usually 5–25 seconds)...
          </p>
        </div>
      ) : error ? (
        <div className="mt-4 space-y-3">
          <div
            role="alert"
            className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {apiError?.status === 429 && countdown > 0
              ? `Rate limit reached. You can retry in ${countdown}s.`
              : apiError?.message || "Could not generate an AI suggestion."}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={onReject}>
              Dismiss
            </Button>
            {canRetryError ? (
              <Button size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        </div>
      ) : suggestion !== null ? (
        <div className="mt-4 space-y-4">
          {documentChanged ? (
            <div
              role="alert"
              className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning"
            >
              The text in this selection changed while waiting for the AI
              response. Copy the suggestion or re-select text to apply safely.
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-bg p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Original
              </p>
              <p className="font-serif text-sm leading-relaxed text-ink">
                {diffTokens
                  .filter((t) => t.type !== "added")
                  .map((t, idx) =>
                    t.type === "removed" ? (
                      <mark
                        key={idx}
                        className="rounded bg-danger/20 px-0.5 text-danger line-through"
                      >
                        {t.value}
                      </mark>
                    ) : (
                      <span key={idx}>{t.value}</span>
                    )
                  )}
              </p>
            </div>

            <div className="rounded-lg border border-accent/30 bg-bg p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-accent">
                Suggestion
              </p>
              <p className="font-serif text-sm leading-relaxed text-ink">
                {diffTokens
                  .filter((t) => t.type !== "removed")
                  .map((t, idx) =>
                    t.type === "added" ? (
                      <mark
                        key={idx}
                        className="rounded bg-success/20 px-0.5 text-success"
                      >
                        {t.value}
                      </mark>
                    ) : (
                      <span key={idx}>{t.value}</span>
                    )
                  )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(suggestion);
                showToast("Suggestion copied.", "info");
              }}
            >
              Copy
            </Button>
            <Button size="sm" variant="secondary" onClick={onReject}>
              Reject
            </Button>
            <Button
              size="sm"
              disabled={documentChanged}
              onClick={() => onAccept(suggestion)}
            >
              Accept
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
