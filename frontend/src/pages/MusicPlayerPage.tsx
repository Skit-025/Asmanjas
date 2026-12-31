import { useQueryClient } from "@tanstack/react-query";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import {
  getCuratedUnlockToken,
  getErrorMessage,
  setCuratedUnlockToken,
} from "../api/client";
import {
  type AdminMusicTrackOut,
  CURATED_COLLECTIONS,
  CURATED_GENRES,
  type ExternalPlaylistOut,
  listAdminChoiceApi,
  type MusicSortOption,
  type SpotifyTrackOut,
  STANDALONE_GENRE_PLAYLISTS,
  unlockAdminChoiceApi,
  type UserMusicTrackOut,
  useAddAdminTrackToLibraryMutation,
  useAddTrackToMusicPlaylistMutation,
  useCreateMusicPlaylistMutation,
  useDeleteMusicPlaylistMutation,
  useDeletePersonalTrackMutation,
  useExternalMusicProvidersQuery,
  useInfiniteAdminChoiceQuery,
  useInfinitePersonalMusicLibraryQuery,
  useMusicHistoryQuery,
  useMusicPlaylistsQuery,
  useRemoveTrackFromMusicPlaylistMutation,
  useSpotifyPlaylistsQuery,
  useSpotifyPlaylistTracksQuery,
  useUpdateMusicPlaylistMutation,
  useUpdatePersonalTrackMutation,
} from "../api/music";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { EmptyState } from "../components/common/EmptyState";
import { Modal } from "../components/common/Modal";
import { Spinner } from "../components/common/Spinner";
import { useAuth } from "../context/AuthContext";
import { ExternalMusicConnections } from "../components/music/ExternalMusicConnections";
import { MusicUploadDialog } from "../components/music/MusicUploadDialog";
import {
  NextTrackIcon,
  PauseTrackIcon,
  PlayTrackIcon,
  PrevTrackIcon,
} from "../components/music/TransportIcons";
import {
  formatDuration,
  type PlayableTrack,
  useMusicPlayer,
} from "../context/MusicPlayerContext";
import { useToast } from "../context/ToastContext";

function toPlayableFromAdmin(t: AdminMusicTrackOut): PlayableTrack {
  return {
    id: t.id,
    sourceType: "admin",
    title: t.title,
    artist: t.artist,
    album: t.album,
    durationSeconds: t.duration_seconds,
    streamUrl: t.stream_url,
    coverUrl: t.cover_url,
  };
}

function dedupeByIdOnly<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function dedupeTracksBySet<
  T extends { id: string; title: string; duration_seconds: number },
>(items: T[]): T[] {
  const seenIds = new Set<string>();
  const seenTracks = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const metaKey = `${item.title.trim().toLowerCase()}::${item.duration_seconds}`;
    if (seenIds.has(item.id) || seenTracks.has(metaKey)) continue;
    seenIds.add(item.id);
    seenTracks.add(metaKey);
    out.push(item);
  }
  return out;
}

function pickRandomTrack(queue: PlayableTrack[]): PlayableTrack {
  return queue[Math.floor(Math.random() * queue.length)];
}

export function MusicPlayerPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdminUser = user?.role === "admin";
  const [curatedUnlocked, setCuratedUnlocked] = useState<boolean>(
    () => user?.role === "admin" || Boolean(getCuratedUnlockToken())
  );
  const [unlockPassInput, setUnlockPassInput] = useState("");
  const [unlockingCurated, setUnlockingCurated] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isLoading,
    error: playerError,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    playTrack,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    clearError,
  } = useMusicPlayer();

  const [activeTab, setActiveTab] = useState<"admin" | "library">("admin");
  const [showUnlockPass, setShowUnlockPass] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  // Admin's Choice filters ("" = All Curated Playlists)
  const [adminQ, setAdminQ] = useState("");
  const [adminCollection, setAdminCollection] = useState<string>("");
  const [adminGenre, setAdminGenre] = useState("");
  const [adminSort, setAdminSort] = useState<MusicSortOption>("recent");
  const [playingPlaylist, setPlayingPlaylist] = useState(false);

  // My Library filters
  const [libQ, setLibQ] = useState("");
  const [libSort, setLibSort] = useState<MusicSortOption>("recent");

  // Playlist management
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [renamingPlaylist, setRenamingPlaylist] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [addingToPlaylistTrack, setAddingToPlaylistTrack] = useState<{
    id: string;
    sourceType: "admin" | "user";
    title: string;
  } | null>(null);

  // Track edit & delete
  const [editingTrack, setEditingTrack] = useState<UserMusicTrackOut | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [editAlbum, setEditAlbum] = useState("");
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [deletingTrack, setDeletingTrack] = useState<UserMusicTrackOut | null>(null);

  // Handle OAuth callback query params (guard against StrictMode double-invoke)
  const handledOAuthRef = useRef<string | null>(null);
  useEffect(() => {
    const provider = searchParams.get("provider");
    const status = searchParams.get("status");
    const message = searchParams.get("message");
    if (provider && status) {
      const key = `${provider}:${status}:${message ?? ""}`;
      if (handledOAuthRef.current === key) {
        return;
      }
      handledOAuthRef.current = key;
      if (status === "connected") {
        void queryClient.invalidateQueries({ queryKey: ["music", "providers"] });
        void queryClient.invalidateQueries({
          queryKey: ["music", "spotify-playlists"],
        });
        showToast(`${provider} connected successfully.`, "success");
        setActiveTab("library");
      } else if (status === "error") {
        showToast(message || `Could not connect ${provider}.`, "error");
      }
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, showToast, queryClient]);

  useEffect(() => {
    if (isAdminUser) {
      setCuratedUnlocked(true);
    } else if (!getCuratedUnlockToken()) {
      setCuratedUnlocked(false);
    }
  }, [isAdminUser]);

  const handleUnlockCurated = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlockingCurated(true);
    try {
      const res = await unlockAdminChoiceApi(unlockPassInput);
      if (res.unlock_token) {
        setCuratedUnlockToken(res.unlock_token);
      }
      setCuratedUnlocked(true);
      setUnlockPassInput("");
      showToast("Admin's Choice unlocked!", "success");
    } catch (err) {
      setUnlockError(getErrorMessage(err));
    } finally {
      setUnlockingCurated(false);
    }
  };

  const adminChoiceQuery = useInfiniteAdminChoiceQuery(
    {
      q: adminQ,
      collection: adminCollection,
      genre: adminGenre,
      sort: adminSort,
      pageSize: 100,
    },
    curatedUnlocked
  );
  const libraryQuery = useInfinitePersonalMusicLibraryQuery({
    q: libQ,
    sort: libSort,
    pageSize: 100,
  });

  const adminSentinelRef = useRef<HTMLDivElement | null>(null);
  const libSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = adminSentinelRef.current;
    if (!el || activeTab !== "admin") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          adminChoiceQuery.hasNextPage &&
          !adminChoiceQuery.isFetchingNextPage
        ) {
          void adminChoiceQuery.fetchNextPage();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    activeTab,
    adminChoiceQuery.hasNextPage,
    adminChoiceQuery.isFetchingNextPage,
    adminChoiceQuery.fetchNextPage,
  ]);

  useEffect(() => {
    const el = libSentinelRef.current;
    if (!el || activeTab !== "library") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          libraryQuery.hasNextPage &&
          !libraryQuery.isFetchingNextPage
        ) {
          void libraryQuery.fetchNextPage();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    activeTab,
    libraryQuery.hasNextPage,
    libraryQuery.isFetchingNextPage,
    libraryQuery.fetchNextPage,
  ]);
  const playlistsQuery = useMusicPlaylistsQuery();
  const historyQuery = useMusicHistoryQuery();
  const providersQuery = useExternalMusicProvidersQuery(true);
  const spotifyProvider = providersQuery.data?.find(
    (p) => p.provider === "spotify"
  );
  const spotifyConnected = spotifyProvider?.connection_status === "connected";
  const spotifyPlaylistsQuery = useSpotifyPlaylistsQuery(
    Boolean(spotifyConnected)
  );
  const [selectedSpotifyPlaylist, setSelectedSpotifyPlaylist] =
    useState<ExternalPlaylistOut | null>(null);
  const spotifyTracksQuery = useSpotifyPlaylistTracksQuery(
    spotifyConnected ? selectedSpotifyPlaylist?.id ?? null : null
  );

  const toPlayableFromSpotify = (tr: SpotifyTrackOut): PlayableTrack => ({
    id: tr.id,
    sourceType: "spotify",
    title: tr.title,
    artist: tr.artist,
    album: tr.album,
    durationSeconds: tr.duration_seconds,
    streamUrl: tr.preview_url || "",
    coverUrl: tr.cover_url || undefined,
    spotifyUri: tr.uri,
    externalUrl: tr.external_url || undefined,
  });

  const addAdminToLib = useAddAdminTrackToLibraryMutation();
  const updateTrack = useUpdatePersonalTrackMutation();
  const deleteTrack = useDeletePersonalTrackMutation();
  const createPlaylist = useCreateMusicPlaylistMutation();
  const updatePlaylist = useUpdateMusicPlaylistMutation();
  const deletePlaylist = useDeleteMusicPlaylistMutation();
  const addToPlaylist = useAddTrackToMusicPlaylistMutation();
  const removeFromPlaylist = useRemoveTrackFromMusicPlaylistMutation();

  const isAllCurated = !adminCollection && !adminGenre;
  const adminFirstPage = adminChoiceQuery.data?.pages[0];
  const adminTotal = adminFirstPage?.total ?? 0;
  const rawAdminItems = adminChoiceQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const adminItems = isAllCurated
    ? dedupeTracksBySet(rawAdminItems)
    : dedupeByIdOnly(rawAdminItems);
  const adminQueue = adminItems.map(toPlayableFromAdmin);

  const handlePlayFilteredPlaylist = async () => {
    if (adminQueue.length === 0) return;
    if (!adminChoiceQuery.hasNextPage || rawAdminItems.length >= adminTotal) {
      playTrack(pickRandomTrack(adminQueue), adminQueue);
      return;
    }
    setPlayingPlaylist(true);
    try {
      const loadedPages = adminChoiceQuery.data?.pages.length ?? 0;
      const totalPages = Math.ceil(adminTotal / 100);
      const remainingPageNums: number[] = [];
      for (let p = loadedPages + 1; p <= totalPages; p += 1) {
        remainingPageNums.push(p);
      }
      const remainingResponses = await Promise.all(
        remainingPageNums.map((p) =>
          listAdminChoiceApi({
            q: adminQ,
            collection: adminCollection,
            genre: adminGenre,
            sort: adminSort,
            page: p,
            pageSize: 100,
          })
        )
      );
      const allTracks: AdminMusicTrackOut[] = [
        ...rawAdminItems,
        ...remainingResponses.flatMap((r) => r.items),
      ];
      const fullQueue = (
        isAllCurated ? dedupeTracksBySet(allTracks) : dedupeByIdOnly(allTracks)
      ).map(toPlayableFromAdmin);
      if (fullQueue.length > 0) {
        playTrack(pickRandomTrack(fullQueue), fullQueue);
      }
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setPlayingPlaylist(false);
    }
  };

  const libFirstPage = libraryQuery.data?.pages[0];
  const libItems = dedupeByIdOnly(
    libraryQuery.data?.pages.flatMap((p) => p.items) ?? []
  );
  const libQueue: PlayableTrack[] = libItems.map((t) => ({
    id: t.id,
    sourceType: t.source_type,
    title: t.title,
    artist: t.artist,
    album: t.album,
    durationSeconds: t.duration_seconds,
    streamUrl: t.stream_url,
    coverUrl: t.cover_url,
  }));

  const handleSaveTrackEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    const form = new FormData();
    form.append("title", editTitle.trim());
    form.append("artist", editArtist.trim());
    form.append("album", editAlbum.trim());
    if (editCoverFile) {
      form.append("cover", editCoverFile);
    }
    updateTrack.mutate(
      { trackId: editingTrack.id, formData: form },
      {
        onSuccess: () => {
          showToast("Track metadata updated.", "success");
          setEditingTrack(null);
          setEditCoverFile(null);
        },
        onError: (err) => showToast(getErrorMessage(err), "error"),
      }
    );
  };

  const handleCreatePlaylist = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    createPlaylist.mutate(
      { name: trimmed },
      {
        onSuccess: () => {
          setNewPlaylistName("");
          showToast("Playlist created.", "success");
        },
        onError: (err) => showToast(getErrorMessage(err), "error"),
      }
    );
  };

  const maxDur = Math.max(1, duration || currentTrack?.durationSeconds || 1);
  const usedMb = (
    (libFirstPage?.quota_used_bytes ?? 0) /
    (1024 * 1024)
  ).toFixed(1);
  const limitMb = Math.round(
    (libFirstPage?.quota_limit_bytes ?? 500 * 1024 * 1024) / (1024 * 1024)
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            ← Back to Studio
          </button>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Studio Music Player
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Listen to Admin&apos;s Choice ambient selections or upload and organize your private writing soundtrack.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="secondary" onClick={() => setQueueOpen(true)}>
            Queue ({queue.length})
          </Button>
          <Button onClick={() => setConnectOpen(true)}>Connect</Button>
        </div>
      </div>

      {/* Main Playback Console */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        {playerError ? (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            <span>{playerError}</span>
            <button type="button" onClick={clearError} className="underline">
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {currentTrack?.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-lg font-semibold text-accent">
                ♪
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-serif text-base font-semibold text-ink">
                {currentTrack ? currentTrack.title : "Select a track to start listening"}
              </p>
              <p className="truncate text-xs text-ink-muted">
                {currentTrack
                  ? `${currentTrack.artist || "Unknown artist"} · ${
                      currentTrack.sourceType === "admin"
                        ? "Admin's Choice"
                        : "My Library"
                    }`
                  : "Playback continues seamlessly when you return to the Studio."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-pressed={shuffle}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                shuffle
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border bg-surface-muted text-ink-muted hover:text-ink"
              }`}
            >
              Shuffle
            </button>
            <button
              type="button"
              onClick={prev}
              disabled={!currentTrack}
              aria-label="Previous track"
              title="Previous track"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted p-2 text-ink hover:bg-border/60 disabled:opacity-45"
            >
              <PrevTrackIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={!currentTrack}
              aria-label={isPlaying ? "Pause" : "Play"}
              title={isPlaying ? "Pause" : "Play"}
              className="inline-flex items-center justify-center rounded-lg bg-accent p-2 text-white hover:opacity-90 disabled:opacity-45"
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
              disabled={!currentTrack}
              aria-label="Next track"
              title="Next track"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted p-2 text-ink hover:bg-border/60 disabled:opacity-45"
            >
              <NextTrackIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                repeat !== "off"
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border bg-surface-muted text-ink-muted hover:text-ink"
              }`}
            >
              Repeat: {repeat}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="w-11 text-right text-xs tabular-nums text-ink-muted">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek track"
            min={0}
            max={maxDur}
            step={0.5}
            disabled={!currentTrack}
            value={Math.min(currentTime, maxDur)}
            onChange={(e) => seek(Number(e.target.value))}
            className="h-1.5 min-w-[160px] flex-1 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="w-11 text-xs tabular-nums text-ink-muted">
            {formatDuration(maxDur)}
          </span>
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <span>Volume</span>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="h-1.5 w-20 cursor-pointer accent-[var(--color-accent)]"
            />
          </label>
        </div>
      </section>

      {/* Primary Section Tabs */}
      <div className="flex items-center gap-2 border-b border-border">
        <button
          type="button"
          onClick={() => setActiveTab("admin")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "admin"
              ? "border-accent text-accent"
              : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          Admin&apos;s Choice ({adminFirstPage?.total ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("library")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "library"
              ? "border-accent text-accent"
              : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          My Library ({libFirstPage?.total ?? 0})
        </button>
      </div>

      {/* SECTION A: Admin's Choice & Curated Playlists */}
      {activeTab === "admin" ? (
        !curatedUnlocked ? (
          <section className="mx-auto max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
            <h2 className="font-serif text-xl font-semibold text-ink">
              Unlock Admin&apos;s Choice
            </h2>
            <p className="mt-1.5 text-xs text-ink-muted">
              Enter the passphrase to unlock all curated playlists for this
              session.
            </p>
            <form onSubmit={handleUnlockCurated} className="mt-4 space-y-3">
              <div className="relative">
                <input
                  type={showUnlockPass ? "text" : "password"}
                  value={unlockPassInput}
                  onChange={(e) => setUnlockPassInput(e.target.value)}
                  placeholder="Enter passphrase..."
                  required
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 pr-10 text-sm text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPass((v) => !v)}
                  aria-label={showUnlockPass ? "Hide passphrase" : "Show passphrase"}
                  title={showUnlockPass ? "Hide passphrase" : "Show passphrase"}
                  className="absolute inset-y-0 right-2 flex items-center text-ink-muted hover:text-ink"
                >
                  {showUnlockPass ? (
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
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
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
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
              {unlockError ? (
                <p className="text-xs text-danger">{unlockError}</p>
              ) : null}
              <Button
                type="submit"
                loading={unlockingCurated}
                className="w-full"
              >
                Unlock Curated Playlists
              </Button>
            </form>
          </section>
        ) : (
        <section className="space-y-4">
          {/* All Curated + 4 Curated Collections + 3 Parallel Genre Playlists */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setAdminCollection("")}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                adminCollection === ""
                  ? "border-accent bg-accent/10 shadow-sm"
                  : "border-border bg-surface hover:border-accent/60"
              }`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                All Collections
              </p>
              <p className="mt-1 truncate font-serif text-sm font-semibold text-ink">
                All Curated
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                Play across all playlists
              </p>
            </button>
            {[...CURATED_COLLECTIONS].map((col) => {
              const active = adminCollection === col;
              return (
                <button
                  key={col}
                  type="button"
                  onClick={() => setAdminCollection(col)}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent/10 shadow-sm"
                      : "border-border bg-surface hover:border-accent/60"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                    Curated Playlist
                  </p>
                  <p className="mt-1 truncate font-serif text-sm font-semibold text-ink">
                    {col}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                    Romantic · Feel good · Vibing
                  </p>
                </button>
              );
            })}
            {STANDALONE_GENRE_PLAYLISTS.map((sg) => {
              const active = adminCollection === sg;
              return (
                <button
                  key={sg}
                  type="button"
                  onClick={() => {
                    setAdminCollection(sg);
                    setAdminGenre("");
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent/10 shadow-sm"
                      : "border-border bg-surface hover:border-accent/60"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                    Genre Playlist
                  </p>
                  <p className="mt-1 truncate font-serif text-sm font-semibold text-ink">
                    {sg}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                    Dedicated {sg} collection
                  </p>
                </button>
              );
            })}
          </div>

          {/* 3 Genre Sub-Playlists + Play Playlist */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {!(STANDALONE_GENRE_PLAYLISTS as readonly string[]).includes(
                adminCollection
              ) ? (
                <>
                  <span className="text-xs font-medium text-ink-muted">
                    Genre:
                  </span>
                  {["", ...CURATED_GENRES].map((g) => {
                    const active = adminGenre === g;
                    return (
                      <button
                        key={g || "all"}
                        type="button"
                        onClick={() => setAdminGenre(g)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? "bg-accent text-white"
                            : "border border-border bg-surface-muted text-ink-muted hover:text-ink"
                        }`}
                      >
                        {g || "All Genres"}
                      </button>
                    );
                  })}
                </>
              ) : (
                <span className="text-xs font-medium text-ink-muted">
                  Showing all <strong className="text-ink">{adminCollection}</strong> tracks
                </span>
              )}
            </div>
            {adminQueue.length > 0 ? (
              <Button
                size="sm"
                loading={playingPlaylist}
                onClick={() => void handlePlayFilteredPlaylist()}
              >
                Play Playlist (
                {adminChoiceQuery.hasNextPage ? adminTotal : adminQueue.length})
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-[1fr_180px_170px]">
            <input
              type="search"
              value={adminQ}
              onChange={(e) => setAdminQ(e.target.value)}
              placeholder={`Search inside ${adminCollection || "all curated playlists"}...`}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
            <select
              value={adminGenre}
              onChange={(e) => setAdminGenre(e.target.value)}
              aria-label="Filter by genre"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="">All genres</option>
              {(adminFirstPage?.genres ?? [...CURATED_GENRES]).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <select
              value={adminSort}
              onChange={(e) => setAdminSort(e.target.value as MusicSortOption)}
              aria-label="Sort Admin's Choice"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="recent">Recently added</option>
              <option value="title">Title (A–Z)</option>
              <option value="artist">Artist (A–Z)</option>
              <option value="duration">Duration</option>
            </select>
          </div>

          {adminChoiceQuery.isLoading ? (
            <div className="flex justify-center py-12">
              <Spinner label="Loading Admin's Choice catalogue..." />
            </div>
          ) : adminItems.length === 0 ? (
            <EmptyState
              title="No Admin's Choice tracks yet"
              description="Administrators have not published any tracks matching your filters yet."
            />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {adminItems.map((track) => {
                const isCurrent =
                  currentTrack?.id === track.id &&
                  currentTrack?.sourceType === "admin";
                return (
                  <div
                    key={track.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 shadow-sm transition-colors ${
                      isCurrent
                        ? "border-accent bg-accent/5"
                        : "border-border bg-surface"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {track.cover_url ? (
                        <img
                          src={track.cover_url}
                          alt={track.title}
                          className="h-14 w-14 shrink-0 rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-lg text-accent">
                          ♪
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="inline-block rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-accent">
                          {track.genre || "Focus"}
                        </span>
                        <h3 className="mt-1 truncate font-serif text-base font-semibold text-ink">
                          {track.title}
                        </h3>
                        <p className="truncate text-xs text-ink-muted">
                          {track.artist || "Asmanjas"} ·{" "}
                          {formatDuration(track.duration_seconds)}
                        </p>
                      </div>
                    </div>

                    {track.description ? (
                      <p className="mt-2.5 line-clamp-2 text-xs text-ink-muted">
                        {track.description}
                      </p>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                      <Button
                        size="sm"
                        onClick={() => {
                          if (isCurrent) togglePlay();
                          else playTrack(toPlayableFromAdmin(track), adminQueue);
                        }}
                      >
                        {isCurrent && isPlaying ? "Pause" : "Play"}
                      </Button>

                      {track.allow_library_add ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            addAdminToLib.mutate(track.id, {
                              onSuccess: () =>
                                showToast(
                                  `"${track.title}" added to My Library.`,
                                  "success"
                                ),
                              onError: (err) =>
                                showToast(getErrorMessage(err), "error"),
                            })
                          }
                        >
                          + Library
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setAddingToPlaylistTrack({
                            id: track.id,
                            sourceType: "admin",
                            title: track.title,
                          })
                        }
                      >
                        + Playlist
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div ref={adminSentinelRef} className="flex justify-center py-4">
              {adminChoiceQuery.isFetchingNextPage ? (
                <Spinner label="Loading next 100 songs..." />
              ) : adminChoiceQuery.hasNextPage ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void adminChoiceQuery.fetchNextPage()}
                >
                  Load more songs
                </Button>
              ) : null}
            </div>
          </>
          )}
        </section>
        )
      ) : (
        /* SECTION B: My Library + Playlists + History */
        <section className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Personal Music Library
                </p>
                <p className="text-xs text-ink-muted">
                  Private to your account · {usedMb} MB of {limitMb} MB used
                </p>
              </div>
              <Button onClick={() => setUploadOpen(true)}>
                + Upload Music
              </Button>
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-[1fr_180px]">
              <input
                type="search"
                value={libQ}
                onChange={(e) => setLibQ(e.target.value)}
                placeholder="Search My Library by title, artist, or album..."
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
              <select
                value={libSort}
                onChange={(e) => setLibSort(e.target.value as MusicSortOption)}
                aria-label="Sort My Library"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              >
                <option value="recent">Recently added</option>
                <option value="title">Title (A–Z)</option>
                <option value="artist">Artist (A–Z)</option>
                <option value="duration">Duration</option>
              </select>
            </div>

            {libraryQuery.isLoading ? (
              <div className="flex justify-center py-10">
                <Spinner label="Loading your music library..." />
              </div>
            ) : libItems.length === 0 ? (
              <EmptyState
                title="Your personal music library is empty"
                description="Upload MP3, WAV, M4A, OGG, or FLAC files from your device or add tracks from Admin's Choice."
                action={
                  <Button onClick={() => setUploadOpen(true)}>
                    Upload Music
                  </Button>
                }
              />
            ) : (
              <>
                <div className="space-y-2.5">
                {libItems.map((track) => {
                  const isCurrent =
                    currentTrack?.id === track.id &&
                    currentTrack?.sourceType === track.source_type;
                  const playable: PlayableTrack = {
                    id: track.id,
                    sourceType: track.source_type,
                    title: track.title,
                    artist: track.artist,
                    album: track.album,
                    durationSeconds: track.duration_seconds,
                    streamUrl: track.stream_url,
                    coverUrl: track.cover_url,
                  };
                  return (
                    <div
                      key={`${track.source_type}:${track.id}`}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 shadow-sm ${
                        isCurrent
                          ? "border-accent bg-accent/5"
                          : "border-border bg-surface"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {track.cover_url ? (
                          <img
                            src={track.cover_url}
                            alt={track.title}
                            className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-sm text-accent">
                            ♪
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-serif text-sm font-semibold text-ink">
                            {track.title}
                          </p>
                          <p className="truncate text-xs text-ink-muted">
                            {track.artist || "Unknown artist"}
                            {track.album ? ` · ${track.album}` : ""} ·{" "}
                            {formatDuration(track.duration_seconds)} ·{" "}
                            {track.file_format.toUpperCase()}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            if (isCurrent) togglePlay();
                            else playTrack(playable, libQueue);
                          }}
                        >
                          {isCurrent && isPlaying ? "Pause" : "Play"}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setAddingToPlaylistTrack({
                              id: track.id,
                              sourceType: track.source_type,
                              title: track.title,
                            })
                          }
                        >
                          + Playlist
                        </Button>
                        {track.source_type === "user" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingTrack(track);
                              setEditTitle(track.title);
                              setEditArtist(track.artist);
                              setEditAlbum(track.album);
                              setEditCoverFile(null);
                            }}
                          >
                            Edit
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setDeletingTrack(track)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
                </div>
                <div ref={libSentinelRef} className="flex justify-center py-4">
                  {libraryQuery.isFetchingNextPage ? (
                    <Spinner label="Loading next 100 songs..." />
                  ) : libraryQuery.hasNextPage ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void libraryQuery.fetchNextPage()}
                    >
                      Load more songs
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </div>

          {/* Right Sidebar: Playlists & Recently Played */}
          <aside className="space-y-5">
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Spotify Playlists
                </h2>
                {spotifyConnected ? (
                  <button
                    type="button"
                    onClick={() => setConnectOpen(true)}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Manage
                  </button>
                ) : null}
              </div>
              {!spotifyConnected ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-ink-muted">
                    Connect Spotify to load your playlists into My Library.
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setConnectOpen(true)}
                  >
                    Connect Spotify
                  </Button>
                </div>
              ) : spotifyPlaylistsQuery.isLoading ? (
                <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                  <Spinner label="Loading Spotify playlists..." />
                </div>
              ) : spotifyPlaylistsQuery.isError ? (
                <p className="mt-2 text-xs text-danger">
                  {getErrorMessage(spotifyPlaylistsQuery.error)}
                </p>
              ) : (spotifyPlaylistsQuery.data ?? []).length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  No Spotify playlists found for{" "}
                  {spotifyProvider?.account_display_name || "your account"}.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <ul className="max-h-56 space-y-2 overflow-y-auto">
                    {(spotifyPlaylistsQuery.data ?? []).map((pl) => {
                      const isSel = selectedSpotifyPlaylist?.id === pl.id;
                      return (
                        <li
                          key={pl.id}
                          className={`flex items-center justify-between gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                            isSel
                              ? "border-accent bg-accent/10"
                              : "border-border bg-bg hover:border-accent/50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedSpotifyPlaylist(isSel ? null : pl)
                            }
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            {pl.image_url ? (
                              <img
                                src={pl.image_url}
                                alt={pl.name}
                                className="h-9 w-9 shrink-0 rounded object-cover"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-border bg-surface-muted text-xs text-accent">
                                ♪
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-ink">
                                {pl.name}
                              </p>
                              <p className="text-[11px] text-ink-muted">
                                {pl.track_count}{" "}
                                {pl.track_count === 1 ? "track" : "tracks"} ·{" "}
                                <span className="text-accent">
                                  {isSel ? "Hide songs" : "View songs"}
                                </span>
                              </p>
                            </div>
                          </button>
                          {pl.external_url ? (
                            <a
                              href={pl.external_url}
                              target="_blank"
                              rel="noreferrer"
                              className="shrink-0 font-medium text-ink-muted hover:text-accent hover:underline"
                              title="Open in Spotify"
                            >
                              ↗
                            </a>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>

                  {selectedSpotifyPlaylist ? (
                    <div className="rounded-xl border border-accent/30 bg-bg p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-serif text-sm font-semibold text-ink">
                            {selectedSpotifyPlaylist.name}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Click any song to play in Asmanjas Player
                          </p>
                        </div>
                        {(spotifyTracksQuery.data?.length ?? 0) > 0 ? (
                          <Button
                            size="sm"
                            onClick={() => {
                              const q = (spotifyTracksQuery.data ?? []).map(
                                toPlayableFromSpotify
                              );
                              if (q.length > 0) {
                                playTrack(q[0], q);
                              }
                            }}
                          >
                            ▶ Play All
                          </Button>
                        ) : null}
                      </div>

                      {spotifyTracksQuery.isLoading ? (
                        <div className="flex justify-center py-4">
                          <Spinner label="Loading playlist songs..." />
                        </div>
                      ) : spotifyTracksQuery.isError ? (
                        <p className="text-xs text-danger">
                          {getErrorMessage(spotifyTracksQuery.error)}
                        </p>
                      ) : (spotifyTracksQuery.data ?? []).length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          No playable songs found in this playlist.
                        </p>
                      ) : (
                        <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                          {(spotifyTracksQuery.data ?? []).map((tr, idx) => {
                            const active =
                              currentTrack?.sourceType === "spotify" &&
                              currentTrack.id === tr.id;
                            const allPlayable = (
                              spotifyTracksQuery.data ?? []
                            ).map(toPlayableFromSpotify);
                            return (
                              <li
                                key={`${tr.id}-${idx}`}
                                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                                  active
                                    ? "border-accent bg-accent/10"
                                    : "border-border bg-surface hover:border-accent/50"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  {tr.cover_url ? (
                                    <img
                                      src={tr.cover_url}
                                      alt={tr.title}
                                      className="h-8 w-8 shrink-0 rounded object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-muted text-accent">
                                      ♪
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate font-medium text-ink">
                                      {tr.title}
                                    </p>
                                    <p className="truncate text-[11px] text-ink-muted">
                                      {tr.artist}
                                      {tr.duration_seconds > 0
                                        ? ` · ${formatDuration(tr.duration_seconds)}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant={active && isPlaying ? "secondary" : "primary"}
                                  onClick={() => {
                                    if (active) {
                                      togglePlay();
                                    } else {
                                      playTrack(allPlayable[idx], allPlayable);
                                    }
                                  }}
                                >
                                  {active && isPlaying ? "Pause" : "▶ Play"}
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <h2 className="font-serif text-lg font-semibold text-ink">
                Playlists
              </h2>
              <form
                onSubmit={handleCreatePlaylist}
                className="mt-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="New playlist name..."
                  maxLength={120}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                />
                <Button
                  type="submit"
                  size="sm"
                  loading={createPlaylist.isPending}
                >
                  Create
                </Button>
              </form>

              <div className="mt-4 space-y-3">
                {(playlistsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No playlists yet. Create one to organize your writing sessions.
                  </p>
                ) : (
                  (playlistsQuery.data ?? []).map((pl) => {
                    const plQueue: PlayableTrack[] = pl.tracks.map((t) => ({
                      id: t.id,
                      sourceType: t.source_type,
                      title: t.title,
                      artist: t.artist,
                      album: t.album,
                      durationSeconds: t.duration_seconds,
                      streamUrl: t.stream_url,
                      coverUrl: t.cover_url,
                    }));
                    return (
                      <div
                        key={pl.id}
                        className="rounded-lg border border-border bg-bg p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                              {pl.name}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {pl.tracks.length}{" "}
                              {pl.tracks.length === 1 ? "track" : "tracks"}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {plQueue.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  playTrack(pickRandomTrack(plQueue), plQueue)
                                }
                                className="rounded bg-accent px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Play
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setRenamingPlaylist({ id: pl.id, name: pl.name })
                              }
                              className="text-[11px] text-accent hover:underline"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                deletePlaylist.mutate(pl.id, {
                                  onSuccess: () =>
                                    showToast("Playlist deleted.", "info"),
                                })
                              }
                              className="text-[11px] text-danger hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {pl.tracks.length > 0 ? (
                          <ul className="mt-2 space-y-1 border-t border-border/60 pt-2">
                            {pl.tracks.map((tr) => (
                              <li
                                key={`${pl.id}:${tr.id}:${tr.position}`}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    const target = plQueue.find(
                                      (x) => x.id === tr.id
                                    );
                                    if (target) playTrack(target, plQueue);
                                  }}
                                  className="min-w-0 truncate text-left text-ink hover:text-accent"
                                >
                                  {tr.title}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeFromPlaylist.mutate({
                                      playlistId: pl.id,
                                      trackId: tr.id,
                                    })
                                  }
                                  aria-label={`Remove ${tr.title}`}
                                  className="text-[11px] text-ink-muted hover:text-danger"
                                >
                                  ✕
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <h2 className="font-serif text-lg font-semibold text-ink">
                Recently Played
              </h2>
              {(historyQuery.data ?? []).length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  Tracks you listen to will appear here with saved resume positions.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {(historyQuery.data ?? []).slice(0, 6).map((h) => (
                    <li
                      key={`${h.track_source}:${h.track_id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">
                          {h.title}
                        </p>
                        <p className="truncate text-[11px] text-ink-muted">
                          Resume at {formatDuration(h.last_position_seconds)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          playTrack(
                            {
                              id: h.track_id,
                              sourceType: h.track_source,
                              title: h.title,
                              artist: h.artist,
                              durationSeconds: h.duration_seconds,
                              streamUrl: h.stream_url,
                              coverUrl: h.cover_url,
                            },
                            undefined,
                            h.last_position_seconds
                          )
                        }
                      >
                        Resume
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </section>
      )}

      {/* Modals */}
      <MusicUploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
      />

      <ExternalMusicConnections
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
      />

      <Modal
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        title="Playback Queue"
        description="Upcoming tracks in your current listening session."
      >
        {queue.length === 0 ? (
          <p className="text-sm text-ink-muted">Queue is currently empty.</p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {queue.map((t, idx) => (
              <li
                key={`${t.sourceType}:${t.id}:${idx}`}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                  idx === currentIndex
                    ? "border-accent bg-accent/10 font-semibold text-accent"
                    : "border-border bg-bg text-ink"
                }`}
              >
                <button
                  type="button"
                  onClick={() => playTrack(t, queue)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {idx + 1}. {t.title} — {t.artist || "Unknown"}
                </button>
                <span className="shrink-0 text-ink-muted">
                  {formatDuration(t.durationSeconds)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Add Track to Playlist Modal */}
      <Modal
        open={Boolean(addingToPlaylistTrack)}
        onClose={() => setAddingToPlaylistTrack(null)}
        title="Add to Playlist"
        description={
          addingToPlaylistTrack
            ? `Choose a playlist for "${addingToPlaylistTrack.title}".`
            : ""
        }
      >
        {(playlistsQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-ink-muted">
            Create a playlist in My Library first to add tracks.
          </p>
        ) : (
          <div className="space-y-2">
            {(playlistsQuery.data ?? []).map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  if (!addingToPlaylistTrack) return;
                  addToPlaylist.mutate(
                    {
                      playlistId: pl.id,
                      trackId: addingToPlaylistTrack.id,
                      sourceType: addingToPlaylistTrack.sourceType,
                    },
                    {
                      onSuccess: () => {
                        showToast(`Added to "${pl.name}".`, "success");
                        setAddingToPlaylistTrack(null);
                      },
                      onError: (err) => showToast(getErrorMessage(err), "error"),
                    }
                  );
                }}
                className="flex w-full items-center justify-between rounded-lg border border-border bg-bg px-3 py-2.5 text-left text-sm hover:border-accent"
              >
                <span className="font-medium text-ink">{pl.name}</span>
                <span className="text-xs text-ink-muted">
                  {pl.tracks.length} tracks
                </span>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* Rename Playlist Modal */}
      <Modal
        open={Boolean(renamingPlaylist)}
        onClose={() => setRenamingPlaylist(null)}
        title="Rename Playlist"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!renamingPlaylist) return;
            updatePlaylist.mutate(
              {
                playlistId: renamingPlaylist.id,
                payload: { name: renamingPlaylist.name },
              },
              {
                onSuccess: () => {
                  showToast("Playlist renamed.", "success");
                  setRenamingPlaylist(null);
                },
                onError: (err) => showToast(getErrorMessage(err), "error"),
              }
            );
          }}
          className="space-y-4"
        >
          <input
            type="text"
            value={renamingPlaylist?.name ?? ""}
            onChange={(e) =>
              setRenamingPlaylist((prev) =>
                prev ? { ...prev, name: e.target.value } : null
              )
            }
            maxLength={120}
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRenamingPlaylist(null)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={updatePlaylist.isPending}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Personal Track Modal */}
      <Modal
        open={Boolean(editingTrack)}
        onClose={() => setEditingTrack(null)}
        title="Edit Track Metadata"
      >
        <form onSubmit={handleSaveTrackEdit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink">Title</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={160}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink">Artist</label>
            <input
              type="text"
              value={editArtist}
              onChange={(e) => setEditArtist(e.target.value)}
              maxLength={120}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink">Album</label>
            <input
              type="text"
              value={editAlbum}
              onChange={(e) => setEditAlbum(e.target.value)}
              maxLength={160}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink">
              Replace Cover Art (optional)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setEditCoverFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-ink"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditingTrack(null)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={updateTrack.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingTrack)}
        onClose={() => setDeletingTrack(null)}
        onConfirm={() => {
          if (!deletingTrack) return;
          deleteTrack.mutate(deletingTrack.id, {
            onSuccess: () => {
              showToast("Track deleted from My Library.", "info");
              setDeletingTrack(null);
            },
            onError: (err) => showToast(getErrorMessage(err), "error"),
          });
        }}
        title="Delete track"
        message={
          deletingTrack
            ? `Permanently remove "${deletingTrack.title}" from your personal library?`
            : ""
        }
        confirmLabel="Delete"
        danger
        loading={deleteTrack.isPending}
      />
    </div>
  );
}
