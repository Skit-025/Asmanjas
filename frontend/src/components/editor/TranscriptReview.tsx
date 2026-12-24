import { useEffect, useState } from "react";

import {
  useAiFixTranscriptMutation,
  useAiGrammarMutation,
  useAiImproveMutation,
} from "../../api/ai";
import { getErrorMessage } from "../../api/client";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";

export interface TranscriptReviewProps {
  rawTranscript: string;
  aiEnabled: boolean;
  alreadyStreamed?: boolean;
  onInsert: (finalText: string) => void;
  onDiscard: () => void;
}

export function TranscriptReview({
  rawTranscript,
  aiEnabled,
  alreadyStreamed = false,
  onInsert,
  onDiscard,
}: TranscriptReviewProps) {
  const fixMutation = useAiFixTranscriptMutation();
  const grammarMutation = useAiGrammarMutation();
  const improveMutation = useAiImproveMutation();

  const [editedText, setEditedText] = useState(rawTranscript);
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const [aiLabel, setAiLabel] = useState<string>("AI Cleaned Transcript");
  const [aiError, setAiError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    setEditedText(rawTranscript);
  }, [rawTranscript]);

  useEffect(() => {
    if (!aiEnabled || !rawTranscript.trim()) {
      return;
    }
    setAiLabel("AI Cleaned Transcript");
    fixMutation.mutate(
      { text: rawTranscript },
      {
        onSuccess: (res) => {
          setAiSuggestion(res.suggestion);
          setAiError(null);
        },
        onError: (err) => {
          setAiError(getErrorMessage(err));
        },
      }
    );
    // Run once when transcript review opens with aiEnabled=true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiEnabled, rawTranscript]);

  const anyAiPending =
    fixMutation.isPending || grammarMutation.isPending || improveMutation.isPending;

  const handleRunGrammar = () => {
    const source = editedText.trim();
    if (!source || anyAiPending) return;
    setAiError(null);
    setStatusNote(null);
    setAiSuggestion(null);
    setAiLabel("Grammar Fixed");
    grammarMutation.mutate(
      { text: source },
      {
        onSuccess: (res) => {
          setAiSuggestion(res.suggestion);
          setStatusNote("Grammar check complete.");
        },
        onError: (err) => {
          setAiError(getErrorMessage(err));
        },
      }
    );
  };

  const handleRunEnhance = () => {
    const source = editedText.trim();
    if (!source || anyAiPending) return;
    setAiError(null);
    setStatusNote(null);
    setAiSuggestion(null);
    setAiLabel("Enhanced Writing");
    improveMutation.mutate(
      { text: source },
      {
        onSuccess: (res) => {
          setAiSuggestion(res.suggestion);
          setStatusNote("Enhancement complete.");
        },
        onError: (err) => {
          setAiError(getErrorMessage(err));
        },
      }
    );
  };

  const handleAcceptSuggestion = () => {
    if (!aiSuggestion) return;
    setEditedText(aiSuggestion);
    setAiSuggestion(null);
    setStatusNote("Suggestion applied to transcript below.");
  };

  return (
    <aside
      aria-label="Voice transcript review"
      className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            Local Voice Dictation
          </p>
          <h3 className="font-serif text-lg font-semibold text-ink">
            Review & Upgrade Transcript
          </h3>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Voice stays on this device — only printed text is sent to AI when you choose.
          </p>
        </div>

        <button
          type="button"
          onClick={onDiscard}
          aria-label="Close transcript review"
          title="Close"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-sm font-semibold text-ink-muted transition-all hover:border-accent/60 hover:text-ink active:scale-90"
        >
          ✕
        </button>
      </div>

      {/* Action Buttons: Fix Grammar & Enhance */}
      {aiEnabled ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={anyAiPending || !editedText.trim()}
            onClick={handleRunGrammar}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink transition-all hover:border-accent hover:bg-accent/10 hover:text-accent active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {grammarMutation.isPending ? (
              <>
                <Spinner size="sm" label="Checking grammar" />
                <span>Fixing grammar...</span>
              </>
            ) : (
              <span>Fix grammar</span>
            )}
          </button>

          <button
            type="button"
            disabled={anyAiPending || !editedText.trim()}
            onClick={handleRunEnhance}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink transition-all hover:border-accent hover:bg-accent/10 hover:text-accent active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {improveMutation.isPending ? (
              <>
                <Spinner size="sm" label="Enhancing writing" />
                <span>Enhancing...</span>
              </>
            ) : (
              <span>Enhance writing</span>
            )}
          </button>

          {statusNote ? (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {statusNote}
            </span>
          ) : null}
        </div>
      ) : null}

      {anyAiPending ? (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-accent/25 bg-accent/5 p-3">
          <Spinner size="sm" label="Processing AI request..." />
          <span className="text-xs font-medium text-ink">
            {grammarMutation.isPending
              ? "Checking grammar and punctuation..."
              : improveMutation.isPending
              ? "Enhancing clarity and flow..."
              : "Upgrading grammar and punctuation..."}
          </span>
        </div>
      ) : null}

      {aiError ? (
        <div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          AI request failed ({aiError}). You can edit the transcript manually below.
        </div>
      ) : null}

      {aiSuggestion !== null ? (
        <div className="mt-4 space-y-3 rounded-xl border border-accent/40 bg-bg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              {aiLabel}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                className="active:scale-95"
                onClick={handleAcceptSuggestion}
              >
                Accept suggestion
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="active:scale-95"
                onClick={() => setAiSuggestion(null)}
              >
                Keep original
              </Button>
            </div>
          </div>
          <p className="whitespace-pre-wrap font-serif text-sm leading-relaxed text-ink">
            {aiSuggestion}
          </p>
        </div>
      ) : null}

      <div className="mt-4">
        <label
          htmlFor="dictation-transcript-edit"
          className="block text-xs font-medium text-ink-muted"
        >
          {alreadyStreamed
            ? "Entire printed transcript (verify or edit below)"
            : "Editable transcript (review before inserting)"}
        </label>
        <textarea
          id="dictation-transcript-edit"
          rows={5}
          value={editedText}
          onChange={(e) => setEditedText(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-border bg-bg p-3 font-serif text-sm leading-relaxed text-ink"
        />
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="active:scale-95"
          onClick={onDiscard}
        >
          {alreadyStreamed ? "Close" : "Discard"}
        </Button>
        <Button
          size="sm"
          className="active:scale-95"
          disabled={!editedText.trim()}
          onClick={() => onInsert(editedText.trim())}
        >
          {alreadyStreamed
            ? editedText.trim() !== rawTranscript.trim()
              ? "Apply Upgraded Text"
              : "Verify & Keep"
            : "Insert into chapter"}
        </Button>
      </div>
    </aside>
  );
}
