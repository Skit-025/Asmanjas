import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { apiClient } from "../api/client";
import { getSpotifyPlaybackTokenApi, saveMusicHistoryApi } from "../api/music";
import { useAuth } from "./AuthContext";

export interface PlayableTrack {
  id: string;
  sourceType: "admin" | "user" | "spotify";
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  streamUrl: string;
  coverUrl?: string;
  spotifyUri?: string;
  externalUrl?: string;
}

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  getCurrentState: () => Promise<{ paused: boolean; position: number; duration: number } | null>;
}

interface SpotifyEmbedController {
  loadUri: (uri: string) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  addListener: (event: string, cb: (e: { data?: { isPaused?: boolean; position?: number; duration?: number } }) => void) => void;
}

interface SpotifyIFrameAPI {
  createController: (
    element: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (opts: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
    onSpotifyIframeApiReady?: (IFrameAPI: SpotifyIFrameAPI) => void;
  }
}

export type RepeatMode = "off" | "one" | "all";

interface MusicPlayerContextValue {
  currentTrack: PlayableTrack | null;
  queue: PlayableTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  miniPlayerHidden: boolean;
  playTrack: (
    track: PlayableTrack,
    newQueue?: PlayableTrack[],
    startPositionSeconds?: number
  ) => void;
  togglePlay: () => void;
  pause: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setMiniPlayerHidden: (hidden: boolean) => void;
  clearError: () => void;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function dedupePlayableTracks(tracks: PlayableTrack[]): PlayableTrack[] {
  const seenIds = new Set<string>();
  const out: PlayableTrack[] = [];
  for (const t of tracks) {
    const idKey = `${t.sourceType}:${t.id}`;
    if (seenIds.has(idKey)) continue;
    seenIds.add(idKey);
    out.push(t);
  }
  return out;
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [queue, setQueue] = useState<PlayableTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [miniPlayerHidden, setMiniPlayerHidden] = useState(false);

  const pendingSeekRef = useRef<number | null>(null);
  const lastSavedAtRef = useRef<number>(0);
  const playedIndicesRef = useRef<Set<number>>(new Set());
  const historyIndicesRef = useRef<number[]>([]);
  const spotifyPlayerRef = useRef<SpotifyPlayerInstance | null>(null);
  const spotifyDeviceIdRef = useRef<string | null>(null);
  const spotifyActiveRef = useRef<boolean>(false);
  const spotifySdkFailedRef = useRef<boolean>(false);
  const spotifyEmbedHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyEmbedCtrlRef = useRef<SpotifyEmbedController | null>(null);
  const spotifyIFrameApiRef = useRef<SpotifyIFrameAPI | null>(null);
  const spotifyEmbedActiveRef = useRef<boolean>(false);
  const spotifyEmbedEndedLockRef = useRef<boolean>(false);
  const pendingEmbedPlayRef = useRef<boolean>(false);
  const playRequestIdRef = useRef<number>(0);

  const stopAllPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (spotifyPlayerRef.current) {
      spotifyActiveRef.current = false;
      void spotifyPlayerRef.current.pause().catch(() => {});
    }
    if (spotifyEmbedCtrlRef.current) {
      spotifyEmbedActiveRef.current = false;
      pendingEmbedPlayRef.current = false;
      try {
        spotifyEmbedCtrlRef.current.pause();
      } catch {
        // Ignore embed pause error
      }
    }
    spotifyActiveRef.current = false;
    spotifyEmbedActiveRef.current = false;
  }, []);

  // Pre-load Spotify Embed IFrame API while authenticated so first Play click is instant (preserves user gesture)
  useEffect(() => {
    if (!isAuthenticated || spotifyIFrameApiRef.current) return;
    window.onSpotifyIframeApiReady = (IFrameAPI) => {
      spotifyIFrameApiRef.current = IFrameAPI;
    };
    if (!document.getElementById("spotify-iframe-api-script")) {
      const s = document.createElement("script");
      s.id = "spotify-iframe-api-script";
      s.src = "https://open.spotify.com/embed/iframe-api/v1";
      s.async = true;
      document.body.appendChild(s);
    }
  }, [isAuthenticated]);

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const persistProgress = useCallback(
    (track: PlayableTrack | null, pos: number) => {
      if (!isAuthenticated || !track || track.sourceType === "spotify") return;
      void saveMusicHistoryApi(track.id, track.sourceType, pos).catch(() => {
        // Non-blocking history save
      });
    },
    [isAuthenticated]
  );

  const ensureSpotifyPlayer = useCallback(async (): Promise<{
    player: SpotifyPlayerInstance;
    deviceId: string;
  } | null> => {
    if (spotifySdkFailedRef.current) return null;
    if (spotifyPlayerRef.current && spotifyDeviceIdRef.current) {
      return {
        player: spotifyPlayerRef.current,
        deviceId: spotifyDeviceIdRef.current,
      };
    }

    // Load Spotify Web Playback SDK script once
    if (!window.Spotify) {
      await new Promise<void>((resolve, reject) => {
        const existing = document.getElementById("spotify-sdk-script");
        window.onSpotifyWebPlaybackSDKReady = () => resolve();
        if (!existing) {
          const script = document.createElement("script");
          script.id = "spotify-sdk-script";
          script.src = "https://sdk.scdn.co/spotify-player.js";
          script.async = true;
          script.onerror = () => reject(new Error("Failed to load Spotify SDK"));
          document.body.appendChild(script);
        }
        window.setTimeout(() => {
          if (!window.Spotify) reject(new Error("Spotify SDK timed out"));
        }, 8000);
      }).catch(() => {
        spotifySdkFailedRef.current = true;
      });
    }

    if (!window.Spotify || spotifySdkFailedRef.current) return null;

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val: { player: SpotifyPlayerInstance; deviceId: string } | null) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const player = new window.Spotify!.Player({
        name: "Asmanjas Music Player",
        getOAuthToken: (cb) => {
          void getSpotifyPlaybackTokenApi()
            .then((t) => cb(t))
            .catch(() => cb(""));
        },
        volume,
      });

      player.addListener("ready", (payload: unknown) => {
        const devId = (payload as { device_id?: string })?.device_id;
        if (devId) {
          spotifyPlayerRef.current = player;
          spotifyDeviceIdRef.current = devId;
          finish({ player, deviceId: devId });
        }
      });

      player.addListener("account_error", () => {
        spotifySdkFailedRef.current = true;
        finish(null);
      });
      player.addListener("authentication_error", () => {
        spotifySdkFailedRef.current = true;
        finish(null);
      });
      player.addListener("initialization_error", () => {
        spotifySdkFailedRef.current = true;
        finish(null);
      });

      player.addListener("player_state_changed", (stateRaw: unknown) => {
        const st = stateRaw as {
          paused?: boolean;
          position?: number;
          duration?: number;
        } | null;
        if (!st || !spotifyActiveRef.current) return;
        setIsPlaying(!st.paused);
        if (typeof st.position === "number") {
          setCurrentTime(Math.floor(st.position / 1000));
        }
        if (typeof st.duration === "number" && st.duration > 0) {
          setDuration(Math.floor(st.duration / 1000));
        }
      });

      void player.connect().then((ok) => {
        if (!ok) {
          spotifySdkFailedRef.current = true;
          finish(null);
        }
      });

      window.setTimeout(() => finish(null), 7000);
    });
  }, [volume]);

  const ensureSpotifyEmbed = useCallback(
    async (uri: string): Promise<SpotifyEmbedController | null> => {
      if (spotifyEmbedCtrlRef.current) {
        spotifyEmbedEndedLockRef.current = false;
        pendingEmbedPlayRef.current = true;
        spotifyEmbedCtrlRef.current.loadUri(uri);
        // Call play() both after a short tick and on `ready` for maximum reliability
        window.setTimeout(() => {
          if (spotifyEmbedActiveRef.current && pendingEmbedPlayRef.current) {
            spotifyEmbedCtrlRef.current?.play();
          }
        }, 180);
        return spotifyEmbedCtrlRef.current;
      }
      const host = spotifyEmbedHostRef.current;
      if (!host) return null;

      let api = spotifyIFrameApiRef.current;
      if (!api) {
        api = await new Promise<SpotifyIFrameAPI | null>((resolve) => {
          let done = false;
          const finish = (v: SpotifyIFrameAPI | null) => {
            if (!done) {
              done = true;
              resolve(v);
            }
          };
          const prevReady = window.onSpotifyIframeApiReady;
          window.onSpotifyIframeApiReady = (IFrameAPI) => {
            spotifyIFrameApiRef.current = IFrameAPI;
            prevReady?.(IFrameAPI);
            finish(IFrameAPI);
          };
          if (!document.getElementById("spotify-iframe-api-script")) {
            const s = document.createElement("script");
            s.id = "spotify-iframe-api-script";
            s.src = "https://open.spotify.com/embed/iframe-api/v1";
            s.async = true;
            s.onerror = () => finish(null);
            document.body.appendChild(s);
          }
          window.setTimeout(() => finish(spotifyIFrameApiRef.current), 6000);
        });
      }
      if (!api) return null;

      return new Promise((resolve) => {
        let done = false;
        pendingEmbedPlayRef.current = true;
        // Spotify IFrameAPI replaces the target element with an <iframe>, so mount into a fresh child div
        host.innerHTML = "";
        const mountEl = document.createElement("div");
        host.appendChild(mountEl);
        api!.createController(mountEl, { uri, width: 300, height: 80 }, (ctrl) => {
          spotifyEmbedCtrlRef.current = ctrl;
          ctrl.addListener("ready", () => {
            if (spotifyEmbedActiveRef.current && pendingEmbedPlayRef.current) {
              pendingEmbedPlayRef.current = false;
              ctrl.play();
            }
          });
          ctrl.addListener("playback_update", (ev) => {
            if (!spotifyEmbedActiveRef.current || !ev?.data) return;
            const { isPaused, position, duration: dur } = ev.data;
            if (typeof isPaused === "boolean") {
              setIsPlaying(!isPaused);
              if (!isPaused) {
                pendingEmbedPlayRef.current = false;
              }
            }
            if (typeof position === "number") {
              setCurrentTime(Math.floor(position / 1000));
            }
            if (typeof dur === "number" && dur > 0) {
              setDuration(Math.floor(dur / 1000));
              if (
                typeof position === "number" &&
                dur - position <= 500 &&
                !isPaused &&
                !spotifyEmbedEndedLockRef.current
              ) {
                spotifyEmbedEndedLockRef.current = true;
                window.setTimeout(() => {
                  if (spotifyEmbedActiveRef.current) {
                    const nextBtn = document.querySelector<HTMLButtonElement>(
                      '[aria-label="Next track"]'
                    );
                    nextBtn?.click();
                  }
                }, 400);
              }
            }
          });
          ctrl.play();
          if (!done) {
            done = true;
            resolve(ctrl);
          }
        });
        window.setTimeout(() => {
          if (!done) {
            done = true;
            resolve(null);
          }
        }, 7000);
      });
    },
    []
  );

  const playIndex = useCallback(
    (idx: number, targetQueue: PlayableTrack[], startPos = 0) => {
      if (!isAuthenticated) return;
      if (idx < 0 || idx >= targetQueue.length) return;
      const track = targetQueue[idx];
      const audio = audioRef.current;
      if (!audio) return;

      setError(null);
      setIsLoading(true);
      setCurrentIndex(idx);
      setMiniPlayerHidden(false);
      playedIndicesRef.current.add(idx);
      pendingSeekRef.current = startPos > 0 ? startPos : null;

      const reqId = ++playRequestIdRef.current;
      stopAllPlayback();

      if (track.sourceType === "spotify" && track.spotifyUri) {
        void (async () => {
          // 1. If Spotify already provided a direct preview_url, play natively
          if (track.streamUrl) {
            if (playRequestIdRef.current !== reqId) return;
            audio.loop = repeat === "one";
            audio.src = track.streamUrl;
            audio.volume = volume;
            try {
              await audio.play();
              if (playRequestIdRef.current !== reqId) {
                audio.pause();
                return;
              }
              setIsPlaying(true);
              setIsLoading(false);
              return;
            } catch {
              // Continue to other methods
            }
          }

          // 2. Try Spotify Web Playback SDK (Premium accounts only) if not already known to fail
          if (!spotifySdkFailedRef.current) {
            const sdk = await ensureSpotifyPlayer();
            if (playRequestIdRef.current !== reqId) return;
            if (sdk) {
              try {
                const token = await getSpotifyPlaybackTokenApi();
                if (playRequestIdRef.current !== reqId) return;
                const resp = await fetch(
                  `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(sdk.deviceId)}`,
                  {
                    method: "PUT",
                    headers: {
                      Authorization: `Bearer ${token}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      uris: [track.spotifyUri],
                      position_ms: Math.max(0, Math.round(startPos * 1000)),
                    }),
                  }
                );
                if (playRequestIdRef.current !== reqId) {
                  void sdk.player.pause().catch(() => {});
                  return;
                }
                if (resp.ok || resp.status === 204) {
                  spotifyActiveRef.current = true;
                  setDuration(track.durationSeconds || 0);
                  setIsPlaying(true);
                  setIsLoading(false);
                  return;
                }
                if (resp.status === 403 || resp.status === 404) {
                  spotifySdkFailedRef.current = true;
                  sdk.player.disconnect();
                  spotifyPlayerRef.current = null;
                  spotifyDeviceIdRef.current = null;
                }
              } catch {
                spotifySdkFailedRef.current = true;
              }
            }
          }

          if (playRequestIdRef.current !== reqId) return;

          // 3. Native <audio> playback via iTunes Search preview (works on Free Spotify with full Playbar control & zero 403s)
          try {
            const cleanTitle = track.title.replace(/\(.*?\)|\[.*?\]/g, "").trim();
            const primaryArtist = track.artist.split(",")[0]?.trim() || "";
            const q = encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim());
            const itunesResp = await fetch(
              `https://itunes.apple.com/search?term=${q}&entity=song&limit=1`
            );
            if (playRequestIdRef.current !== reqId) return;
            if (itunesResp.ok) {
              const itunesData = (await itunesResp.json()) as {
                results?: Array<{ previewUrl?: string }>;
              };
              const previewUrl = itunesData.results?.[0]?.previewUrl;
              if (previewUrl) {
                if (playRequestIdRef.current !== reqId) return;
                audio.loop = repeat === "one";
                audio.src = previewUrl;
                audio.volume = volume;
                await audio.play();
                if (playRequestIdRef.current !== reqId) {
                  audio.pause();
                  return;
                }
                setIsPlaying(true);
                setIsLoading(false);
                return;
              }
            }
          } catch {
            // Fall through to Spotify Embed
          }

          if (playRequestIdRef.current !== reqId) return;

          // 4. Last resort: Spotify Embed IFrame API
          spotifyEmbedActiveRef.current = true;
          const ctrl = await ensureSpotifyEmbed(track.spotifyUri!);
          if (playRequestIdRef.current !== reqId) {
            ctrl?.pause();
            spotifyEmbedActiveRef.current = false;
            return;
          }
          if (ctrl) {
            setDuration(track.durationSeconds || 0);
            setIsPlaying(true);
            setIsLoading(false);
            return;
          }

          spotifyEmbedActiveRef.current = false;
          setIsPlaying(false);
          setIsLoading(false);
          setError("Could not start playback for this track.");
        })();
        return;
      }

      // Local Asmanjas track playback
      audio.loop = repeat === "one";
      audio.src = track.streamUrl;
      audio.volume = volume;
      audio
        .play()
        .then(() => {
          if (playRequestIdRef.current !== reqId) {
            audio.pause();
            return;
          }
          setIsPlaying(true);
          setIsLoading(false);
          persistProgress(track, startPos);
        })
        .catch(async () => {
          if (playRequestIdRef.current !== reqId) return;
          if (track.sourceType === "admin" || track.sourceType === "user") {
            try {
              const { data } = await apiClient.get<{ stream_url: string }>(
                `/music/stream-url/${track.sourceType}/${track.id}`
              );
              if (data?.stream_url && playRequestIdRef.current === reqId) {
                const refreshed = { ...track, streamUrl: data.stream_url };
                setQueue((prev) =>
                  prev.map((t) =>
                    t.id === track.id && t.sourceType === track.sourceType
                      ? refreshed
                      : t
                  )
                );
                audio.src = data.stream_url;
                await audio.play();
                if (playRequestIdRef.current !== reqId) {
                  audio.pause();
                  return;
                }
                setIsPlaying(true);
                setIsLoading(false);
                setError(null);
                persistProgress(refreshed, startPos);
                return;
              }
            } catch {
              // Fall through to error message
            }
          }
          if (playRequestIdRef.current !== reqId) return;
          setIsPlaying(false);
          setIsLoading(false);
          setError("Could not play this audio track.");
        });
    },
    [isAuthenticated, volume, repeat, persistProgress, ensureSpotifyPlayer, ensureSpotifyEmbed, stopAllPlayback]
  );

  const playTrack = useCallback(
    (
      track: PlayableTrack,
      newQueue?: PlayableTrack[],
      startPositionSeconds = 0
    ) => {
      const rawQueue =
        newQueue && newQueue.length > 0
          ? newQueue
          : queue.some((t) => t.id === track.id && t.sourceType === track.sourceType)
          ? queue
          : [track, ...queue];
      const nextQueue = dedupePlayableTracks(rawQueue);
      const idx = nextQueue.findIndex(
        (t) => t.id === track.id && t.sourceType === track.sourceType
      );
      const startIdx = idx >= 0 ? idx : 0;
      playedIndicesRef.current = new Set([startIdx]);
      historyIndicesRef.current = [];
      setQueue(nextQueue);
      playIndex(startIdx, nextQueue, startPositionSeconds);
    },
    [queue, playIndex]
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!currentTrack) return;
    if (spotifyEmbedActiveRef.current && spotifyEmbedCtrlRef.current) {
      spotifyEmbedCtrlRef.current.togglePlay();
      setIsPlaying((p) => !p);
      return;
    }
    if (spotifyActiveRef.current && spotifyPlayerRef.current) {
      if (isPlaying) {
        void spotifyPlayerRef.current.pause().then(() => setIsPlaying(false));
      } else {
        setError(null);
        void spotifyPlayerRef.current.resume().then(() => setIsPlaying(true));
      }
      return;
    }
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      persistProgress(currentTrack, audio.currentTime);
    } else {
      setError(null);
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(async () => {
          if (
            currentTrack.sourceType === "admin" ||
            currentTrack.sourceType === "user"
          ) {
            try {
              const { data } = await apiClient.get<{ stream_url: string }>(
                `/music/stream-url/${currentTrack.sourceType}/${currentTrack.id}`
              );
              if (data?.stream_url) {
                const resumeAt = audio.currentTime || 0;
                audio.src = data.stream_url;
                audio.currentTime = resumeAt;
                setQueue((prev) =>
                  prev.map((t) =>
                    t.id === currentTrack.id &&
                    t.sourceType === currentTrack.sourceType
                      ? { ...t, streamUrl: data.stream_url }
                      : t
                  )
                );
                await audio.play();
                setIsPlaying(true);
                setError(null);
                return;
              }
            } catch {
              // Fall through to error message
            }
          }
          setError("Unable to resume playback.");
        });
    }
  }, [currentTrack, isPlaying, persistProgress]);

  const pause = useCallback(() => {
    ++playRequestIdRef.current;
    const audio = audioRef.current;
    const lastPos = audio?.currentTime ?? 0;
    stopAllPlayback();
    setIsPlaying(false);
    setIsLoading(false);
    if (currentTrack) {
      persistProgress(currentTrack, lastPos);
    }
  }, [currentTrack, persistProgress, stopAllPlayback]);

  const next = useCallback(() => {
    if (queue.length === 0) return;

    if (shuffle) {
      const unplayed = queue
        .map((_, i) => i)
        .filter((i) => !playedIndicesRef.current.has(i));

      if (unplayed.length > 0) {
        const randIdx = unplayed[Math.floor(Math.random() * unplayed.length)];
        if (currentIndex >= 0) {
          historyIndicesRef.current.push(currentIndex);
        }
        playIndex(randIdx, queue);
        return;
      }
      if (repeat === "all") {
        playedIndicesRef.current = new Set();
        const candidates =
          queue.length > 1
            ? queue.map((_, i) => i).filter((i) => i !== currentIndex)
            : [0];
        const randIdx =
          candidates[Math.floor(Math.random() * candidates.length)];
        if (currentIndex >= 0) {
          historyIndicesRef.current.push(currentIndex);
        }
        playIndex(randIdx, queue);
      } else {
        setIsPlaying(false);
      }
      return;
    }

    const nextIdx = (currentIndex + 1) % queue.length;
    if (!playedIndicesRef.current.has(nextIdx)) {
      if (currentIndex >= 0) {
        historyIndicesRef.current.push(currentIndex);
      }
      playIndex(nextIdx, queue);
    } else {
      const remaining = queue.findIndex(
        (_, i) => !playedIndicesRef.current.has(i)
      );
      if (remaining !== -1) {
        if (currentIndex >= 0) {
          historyIndicesRef.current.push(currentIndex);
        }
        playIndex(remaining, queue);
      } else if (repeat === "all") {
        playedIndicesRef.current = new Set();
        if (currentIndex >= 0) {
          historyIndicesRef.current.push(currentIndex);
        }
        playIndex(0, queue);
      } else {
        setIsPlaying(false);
      }
    }
  }, [queue, currentIndex, shuffle, repeat, playIndex]);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0) return;
    if (shuffle && historyIndicesRef.current.length > 0) {
      const lastIdx = historyIndicesRef.current.pop();
      if (lastIdx !== undefined && lastIdx >= 0 && lastIdx < queue.length) {
        playIndex(lastIdx, queue);
        return;
      }
    }
    const prevIdx = currentIndex - 1;
    if (prevIdx >= 0) {
      playIndex(prevIdx, queue);
    } else if (repeat === "all") {
      playIndex(queue.length - 1, queue);
    }
  }, [queue, currentIndex, shuffle, repeat, playIndex]);

  const seek = useCallback((seconds: number) => {
    if (spotifyEmbedActiveRef.current && spotifyEmbedCtrlRef.current) {
      const clamped = Math.max(0, seconds);
      spotifyEmbedCtrlRef.current.seek(Math.floor(clamped));
      setCurrentTime(clamped);
      return;
    }
    if (spotifyActiveRef.current && spotifyPlayerRef.current) {
      const clamped = Math.max(0, seconds);
      void spotifyPlayerRef.current.seek(Math.round(clamped * 1000));
      setCurrentTime(clamped);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration || seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    if (spotifyPlayerRef.current) {
      void spotifyPlayerRef.current.setVolume(clamped);
    }
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((s) => {
      const nextShuffle = !s;
      if (nextShuffle && currentIndex >= 0) {
        playedIndicesRef.current.add(currentIndex);
      }
      return nextShuffle;
    });
  }, [currentIndex]);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => {
      const nextMode: RepeatMode = r === "off" ? "all" : r === "all" ? "one" : "off";
      if (audioRef.current) {
        audioRef.current.loop = nextMode === "one";
      }
      return nextMode;
    });
  }, []);

  const clearError = useCallback(() => setError(null), []);

  // Stop playback and clear music state immediately when signed out
  useEffect(() => {
    if (!isAuthenticated) {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      playedIndicesRef.current.clear();
      pendingSeekRef.current = null;
      setIsPlaying(false);
      setIsLoading(false);
      setError(null);
      setCurrentTime(0);
      setDuration(0);
      setQueue([]);
      setCurrentIndex(-1);
      setMiniPlayerHidden(false);
    }
  }, [isAuthenticated]);

  // Wire single shared HTMLAudioElement events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      setIsLoading(false);
      if (pendingSeekRef.current !== null) {
        audio.currentTime = pendingSeekRef.current;
        pendingSeekRef.current = null;
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      const now = Date.now();
      if (currentTrack && now - lastSavedAtRef.current >= 10000) {
        lastSavedAtRef.current = now;
        persistProgress(currentTrack, audio.currentTime);
      }
    };

    const onEnded = () => {
      if (repeat === "one") {
        audio.currentTime = 0;
        void audio.play();
        return;
      }
      next();
    };

    const onAudioError = () => {
      setIsPlaying(false);
      setIsLoading(false);
      setError("Audio track could not be loaded or is unavailable.");
    };

    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onAudioError);

    return () => {
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onAudioError);
    };
  }, [currentTrack, next, repeat, persistProgress]);

  return (
    <MusicPlayerContext.Provider
      value={{
        currentTrack,
        queue,
        currentIndex,
        isPlaying,
        isLoading,
        error,
        currentTime,
        duration: duration || currentTrack?.durationSeconds || 0,
        volume,
        shuffle,
        repeat,
        miniPlayerHidden,
        playTrack,
        togglePlay,
        pause,
        next,
        prev,
        seek,
        setVolume,
        toggleShuffle,
        cycleRepeat,
        setMiniPlayerHidden,
        clearError,
      }}
    >
      <audio ref={audioRef} preload="metadata" className="hidden" />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-2 right-2 z-[1] h-[80px] w-[300px] overflow-hidden opacity-[0.01]"
      >
        <div ref={spotifyEmbedHostRef} />
      </div>
      {children}
    </MusicPlayerContext.Provider>
  );
}

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) {
    throw new Error("useMusicPlayer must be used within MusicPlayerProvider");
  }
  return ctx;
}
