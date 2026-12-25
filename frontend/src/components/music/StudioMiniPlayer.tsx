import { Link, useLocation } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { formatDuration, useMusicPlayer } from "../../context/MusicPlayerContext";
import {
  NextTrackIcon,
  PauseTrackIcon,
  PlayTrackIcon,
  PrevTrackIcon,
} from "./TransportIcons";

export function StudioMiniPlayer() {
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  const {
    currentTrack,
    isPlaying,
    isLoading,
    error,
    currentTime,
    duration,
    volume,
    miniPlayerHidden,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    setMiniPlayerHidden,
  } = useMusicPlayer();

  if (!isAuthenticated || !currentTrack) {
    return null;
  }

  // On the full Music Player page itself, the full controls are already visible
  if (pathname === "/music") {
    return null;
  }

  if (miniPlayerHidden) {
    return (
      <div className="fixed bottom-4 right-4 z-40">
        <button
          type="button"
          onClick={() => setMiniPlayerHidden(false)}
          title="Show mini music player"
          className="flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink shadow-lg hover:border-accent"
        >
          <span className="inline-block h-2 w-2 rounded-full bg-accent" />
          <span className="max-w-[160px] truncate">{currentTrack.title}</span>
          <span className="text-ink-muted">{isPlaying ? "Playing" : "Paused"}</span>
        </button>
      </div>
    );
  }

  const maxDur = Math.max(1, duration || currentTrack.durationSeconds || 1);

  return (
    <aside
      aria-label="Studio mini music player"
      className="fixed bottom-3 left-1/2 z-40 w-[calc(100%-1rem)] max-w-4xl -translate-x-1/2 rounded-xl border border-border bg-surface/95 px-3 py-2 shadow-xl backdrop-blur sm:w-[calc(100%-1.5rem)] sm:px-4 sm:py-2.5"
    >
      {error ? (
        <p className="mb-1.5 text-xs text-danger">{error}</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Track artwork + title/artist */}
        <div className="flex min-w-0 items-center gap-3 sm:max-w-[240px]">
          {currentTrack.coverUrl ? (
            <img
              src={currentTrack.coverUrl}
              alt={`${currentTrack.title} artwork`}
              className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-xs font-semibold text-accent">
              ♪
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">
              {currentTrack.title}
            </p>
            <p className="truncate text-[11px] text-ink-muted">
              {currentTrack.artist || "Unknown artist"}
            </p>
          </div>
        </div>

        {/* Transport controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={prev}
            aria-label="Previous track"
            title="Previous track"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted p-2 text-ink hover:bg-border/60"
          >
            <PrevTrackIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            title={isPlaying ? "Pause" : "Play"}
            className="inline-flex items-center justify-center rounded-lg bg-accent p-2 text-white hover:opacity-90"
          >
            {isLoading ? (
              <span className="px-1 text-xs font-semibold">…</span>
            ) : isPlaying ? (
              <PauseTrackIcon className="h-4 w-4" />
            ) : (
              <PlayTrackIcon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next track"
            title="Next track"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted p-2 text-ink hover:bg-border/60"
          >
            <NextTrackIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Progress bar & time */}
        <div className="flex min-w-[120px] flex-1 items-center gap-2">
          <span className="w-10 text-right text-[11px] tabular-nums text-ink-muted">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek playback position"
            min={0}
            max={maxDur}
            step={0.5}
            value={Math.min(currentTime, maxDur)}
            onChange={(e) => seek(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="w-10 text-[11px] tabular-nums text-ink-muted">
            {formatDuration(maxDur)}
          </span>
        </div>

        {/* Volume & actions */}
        <div className="flex items-center gap-2">
          <label className="hidden items-center gap-1.5 sm:flex">
            <span className="text-[11px] text-ink-muted">Vol</span>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="h-1.5 w-16 cursor-pointer accent-[var(--color-accent)]"
            />
          </label>
          <Link
            to="/music"
            className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent"
          >
            Player
          </Link>
          <button
            type="button"
            onClick={() => setMiniPlayerHidden(true)}
            aria-label="Hide mini-player"
            title="Hide mini-player (keeps playing)"
            className="rounded-lg px-2 py-1 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            ✕
          </button>
        </div>
      </div>
    </aside>
  );
}
