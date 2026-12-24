import type { DictationStatus } from "../../hooks/useDictation";
import { Button } from "../common/Button";

export interface DictationButtonProps {
  status: DictationStatus;
  modelProgress: number;
  elapsedSeconds: number;
  disabled: boolean;
  onStart: () => void;
  onStop: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function DictationButton({
  status,
  modelProgress,
  elapsedSeconds,
  disabled,
  onStart,
  onStop,
}: DictationButtonProps) {
  if (status === "loading_model") {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs text-ink">
        <span>Loading speech model ({modelProgress}%)</span>
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-border">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${Math.min(100, Math.max(0, modelProgress))}%` }}
          />
        </div>
      </div>
    );
  }

  if (status === "listening") {
    return (
      <Button
        size="sm"
        variant="danger"
        onClick={onStop}
        aria-label="Stop voice dictation"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 animate-pulse rounded-full bg-white"
        />
        Stop ({formatTime(elapsedSeconds)})
      </Button>
    );
  }

  if (status === "processing") {
    return (
      <Button size="sm" variant="secondary" loading disabled>
        Finalizing transcript...
      </Button>
    );
  }

  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={disabled}
      title={
        disabled
          ? "Dictation is disabled while the book is locked"
          : "Dictate locally on this device"
      }
      onClick={onStart}
    >
      🎙 Dictate
    </Button>
  );
}
