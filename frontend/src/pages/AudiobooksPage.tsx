import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  type AudiobookDetailOut,
  type AudiobookRecommendationOut,
  createAudiobookCloneSessionApi,
  fetchAudiobookPageAudioApi,
  getAudiobookBgMusicUrl,
  getAudiobookByBookApi,
  getAudiobookRecommendationsApi,
  getCloneProgressApi,
  getVoiceChoiceOwnerLabel,
  getVoiceLabel,
  rateAudiobookApi,
  REVERB_VOICE_OPTIONS,
  SPEECHIFY_HINDI_VOICE_OPTIONS,
} from "../api/audiobooks";
import { apiClient, getErrorMessage } from "../api/client";
import { useLibraryBookDetailQuery } from "../api/library";
import { VoiceSelectorPanel } from "../components/audiobooks/VoiceSelectorPanel";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { PageThemeDecor } from "../components/common/PageThemeDecor";
import { Spinner } from "../components/common/Spinner";
import { BookmarkMenuButton } from "../components/library/BookmarkMenuButton";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  type BookPageTheme,
  resolvePageThemeForPage,
} from "../data/pageThemes";
import type { TiptapJson } from "../hooks/useAutosave";
import { playPageFlipSound } from "../utils/pageFlipSound";
import {
  type BookPage,
  paginateChapterContent,
  WORDS_PER_BOOK_PAGE,
} from "../utils/paginateChapter";

interface AudiobookItem {
  id: string;
  book_id: string;
  owner_id?: string;
  title: string;
  author_name: string;
  voice_id: string;
  voice_choice_by?: string;
  language: string;
  status: string;
  total_duration_seconds: number;
  average_rating?: number | null;
  rating_count?: number;
  my_rating?: number | null;
  my_sentiment?: string | null;
  cover_url?: string;
  genre?: string;
  description?: string;
  tags?: string[];
  pregen_progress?: number;
  pregen_done?: number;
  pregen_total?: number;
}

const HINDI_VOICE_IDS = new Set(SPEECHIFY_HINDI_VOICE_OPTIONS.map((v) => v.id));

function isHindiAudiobook(ab: {
  voice_id?: string | null;
  language?: string | null;
}): boolean {
  if (ab.voice_id && HINDI_VOICE_IDS.has(ab.voice_id)) return true;
  return (ab.language || "").toLowerCase().startsWith("hi");
}

function getPagePlainText(page: BookPage | undefined): string {
  if (!page) return "";
  return page.blocks
    .map((b) => b.text.trim())
    .filter(Boolean)
    .join("\n\n");
}

function getPageWordCumulativeOffsets(page: BookPage | undefined): number[] {
  if (!page) return [];
  const weights: number[] = [];
  for (const block of page.blocks) {
    const tokens = block.text.split(/(\s+)/);
    for (const tok of tokens) {
      if (!tok || /^\s+$/.test(tok)) continue;
      const letters = tok.replace(/[^a-zA-Z0-9]/g, "").length;
      const pause = /[.!?]["')\]]*$/.test(tok)
        ? 4.5
        : /[,;:]["')\]]*$/.test(tok)
        ? 2.2
        : 0;
      weights.push(Math.max(2, letters) + 1.5 + pause);
    }
  }
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const offsets: number[] = [];
  let acc = 0;
  for (const w of weights) {
    acc += w;
    offsets.push(acc / total);
  }
  return offsets;
}

function renderHighlightedText(
  text: string,
  startWordIdx: number,
  activeWordIndex: number
): { nodes: React.ReactNode[]; nextWordIdx: number } {
  const tokens = text.split(/(\s+)/);
  let wordIdx = startWordIdx;
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (!tok) continue;
    if (/^\s+$/.test(tok)) {
      nodes.push(tok);
    } else {
      const isCurrent = activeWordIndex >= 0 && wordIdx === activeWordIndex;
      const isSpoken = activeWordIndex >= 0 && wordIdx < activeWordIndex;
      nodes.push(
        <span
          key={`${wordIdx}-${i}`}
          data-active-word={isCurrent ? "true" : undefined}
          className={
            isCurrent
              ? "rounded-[3px] bg-accent px-0.5 -mx-0.5 text-white transition-colors duration-150 ease-out"
              : isSpoken
              ? "text-current transition-colors duration-200"
              : "text-current opacity-85 transition-colors duration-200"
          }
        >
          {tok}
        </span>
      );
      wordIdx += 1;
    }
  }

  return { nodes, nextWordIdx: wordIdx };
}

function AudiobookPageSheet({
  page,
  side,
  bookTitle,
  chapterTitle,
  chapterNumber,
  totalChapterPages,
  isActiveNarrationPage,
  activeWordIndex,
  onClickPage,
  pageTheme = null,
  isFullscreen = false,
}: {
  page: BookPage | null;
  side: "left" | "right" | "single";
  bookTitle: string;
  chapterTitle: string;
  chapterNumber: number;
  totalChapterPages: number;
  isActiveNarrationPage: boolean;
  activeWordIndex: number;
  onClickPage?: () => void;
  pageTheme?: BookPageTheme | null;
  isFullscreen?: boolean;
}) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  let runningWordIdx = 0;

  useEffect(() => {
    if (!isActiveNarrationPage || activeWordIndex < 0) return;
    const container = bodyRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[data-active-word="true"]');
    if (!activeEl) return;
    activeEl.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });
  }, [isActiveNarrationPage, activeWordIndex]);

  return (
    <div
      onClick={onClickPage}
      role={onClickPage ? "button" : undefined}
      tabIndex={onClickPage ? 0 : undefined}
      onKeyDown={
        onClickPage
          ? (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onClickPage();
              }
            }
          : undefined
      }
      style={
        pageTheme
          ? {
              background: pageTheme.bgStyle,
              color: pageTheme.textColor,
              borderColor: pageTheme.borderColor,
            }
          : undefined
      }
      className={`relative flex flex-col justify-between overflow-hidden bg-surface px-5 py-6 text-ink transition-shadow sm:px-9 sm:py-7 ${
        isFullscreen
          ? "h-[calc(100vh-175px)]"
          : "h-full min-h-[480px] max-h-[72vh]"
      } ${
        onClickPage ? "cursor-pointer" : ""
      } ${
        isActiveNarrationPage
          ? "ring-1 ring-inset ring-accent/40"
          : ""
      } ${
        side === "left"
          ? "rounded-l-2xl border-r border-border/80 shadow-[inset_-12px_0_24px_-16px_rgba(0,0,0,0.12)]"
          : side === "right"
          ? "rounded-r-2xl shadow-[inset_12px_0_24px_-16px_rgba(0,0,0,0.12)]"
          : "rounded-2xl border border-border"
      }`}
    >
      {pageTheme ? <PageThemeDecor theme={pageTheme} /> : null}
      {/* Running Header */}
      <div
        className="relative z-10 flex items-center justify-between border-b border-border/50 pb-2 text-[11px] uppercase tracking-wider text-ink-muted"
        style={
          pageTheme
            ? { borderColor: pageTheme.borderColor, color: pageTheme.mutedColor }
            : undefined
        }
      >
        <span className="truncate max-w-[65%]">
          {side === "left" ? bookTitle : chapterTitle}
        </span>
        <span className="flex items-center gap-2">
          {isActiveNarrationPage ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-accent">
              Reading aloud
            </span>
          ) : null}
          <span>{page ? `Ch. ${chapterNumber}` : ""}</span>
        </span>
      </div>

      {/* Page Body */}
      <div
        ref={bodyRef}
        className="relative z-10 my-4 flex-1 overflow-y-auto pr-1 scroll-smooth"
      >
        {page ? (
          <div className="space-y-4">
            {page.isChapterStart ? (
              <div
                className="border-b border-border/60 pb-3 text-center"
                style={
                  pageTheme ? { borderColor: pageTheme.borderColor } : undefined
                }
              >
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-muted"
                  style={
                    pageTheme ? { color: pageTheme.mutedColor } : undefined
                  }
                >
                  Chapter {chapterNumber}
                </p>
                <h2 className="mt-1 font-serif text-xl font-bold sm:text-2xl">
                  {chapterTitle}
                </h2>
              </div>
            ) : null}

            <div className="space-y-3 font-serif text-[15px] leading-[1.78] sm:text-[16px]">
              {page.blocks.map((block, idx) => {
                if (isActiveNarrationPage) {
                  const res = renderHighlightedText(
                    block.text,
                    runningWordIdx,
                    activeWordIndex
                  );
                  runningWordIdx = res.nextWordIdx;

                  if (block.kind === "heading") {
                    return (
                      <h3
                        key={idx}
                        className="pt-1 font-serif text-lg font-semibold sm:text-xl"
                      >
                        {res.nodes}
                      </h3>
                    );
                  }
                  if (block.kind === "blockquote") {
                    return (
                      <blockquote
                        key={idx}
                        className="border-l-2 border-accent pl-4 italic text-ink-muted"
                        style={
                          pageTheme ? { color: pageTheme.mutedColor } : undefined
                        }
                      >
                        {res.nodes}
                      </blockquote>
                    );
                  }
                  return (
                    <p key={idx} className="indent-4 first:indent-0">
                      {res.nodes}
                    </p>
                  );
                }

                if (block.kind === "heading") {
                  return (
                    <h3
                      key={idx}
                      className="pt-1 font-serif text-lg font-semibold sm:text-xl"
                    >
                      {block.text}
                    </h3>
                  );
                }
                if (block.kind === "blockquote") {
                  return (
                    <blockquote
                      key={idx}
                      className="border-l-2 border-accent pl-4 italic text-ink-muted"
                      style={
                        pageTheme ? { color: pageTheme.mutedColor } : undefined
                      }
                    >
                      {block.text}
                    </blockquote>
                  );
                }
                return (
                  <p key={idx} className="indent-4 first:indent-0">
                    {block.text}
                  </p>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-center text-ink-muted/70">
            <p className="font-serif text-sm italic">
              End of Chapter {chapterNumber}
            </p>
          </div>
        )}
      </div>

      {/* Running Footer */}
      <div
        className="relative z-10 flex items-center justify-between border-t border-border/50 pt-2 text-[11px] text-ink-muted"
        style={
          pageTheme
            ? { borderColor: pageTheme.borderColor, color: pageTheme.mutedColor }
            : undefined
        }
      >
        <span>{side === "left" && page ? `Page ${page.pageNumber}` : ""}</span>
        <span className="text-[10px] opacity-75">
          {page ? `${page.pageNumber} / ${totalChapterPages}` : ""}
        </span>
        <span>{side === "right" && page ? `Page ${page.pageNumber}` : ""}</span>
      </div>
    </div>
  );
}

export function AudiobooksPage() {
  const { audiobookId: routeAudiobookId } = useParams<{ audiobookId?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedBookId = searchParams.get("bookId");
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [books, setBooks] = useState<AudiobookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<AudiobookDetailOut | null>(null);
  const [quickBook, setQuickBook] = useState<AudiobookDetailOut | null>(null);
  const [quickLoadingId, setQuickLoadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [genreFilter, setGenreFilter] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const audiobookRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && audiobookRootRef.current) {
        await audiobookRootRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen API errors in unsupported environments
    }
  }, []);

  // Reading & Narration Position
  const [chapterNum, setChapterNum] = useState(1);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [mobilePageIndex, setMobilePageIndex] = useState(0);
  const [activeAudioPageIdx, setActiveAudioPageIdx] = useState(0);
  const [flipDir, setFlipDir] = useState<"next" | "prev" | null>(null);

  // Audio Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioProgress, setAudioProgress] = useState(0); // 0..1

  // Voice Controls
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<string>("");
  const [cloneMode, setCloneMode] = useState(false);
  const [refAudio, setRefAudio] = useState<File | Blob | null>(null);
  const [refText, setRefText] = useState("");
  const [cloning, setCloning] = useState(false);
  const [cloneProgress, setCloneProgress] = useState<{
    percent: number;
    stage: string;
  } | null>(null);
  const progressPollRef = useRef<number | null>(null);
  const [cloneSession, setCloneSession] = useState<{
    sessionId: string;
    expiresAt: string;
    chapterNumber: number;
  } | null>(null);

  // Ratings & AI Recommendations
  const [ratingBusy, setRatingBusy] = useState(false);
  const [feedbackSentiment, setFeedbackSentiment] = useState<
    "positive" | "negative" | undefined
  >(undefined);
  const [recommendations, setRecommendations] = useState<
    AudiobookRecommendationOut[]
  >([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [bgMusicMuted, setBgMusicMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const playSeqRef = useRef(0);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const detailCacheRef = useRef<Map<string, AudiobookDetailOut>>(new Map());

  const clearAudioCache = useCallback(() => {
    for (const url of audioCacheRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    audioCacheRef.current.clear();
    inflightRef.current.clear();
  }, []);

  const preloadBookPageZero = useCallback(async (audiobookId: string) => {
    try {
      let detail = detailCacheRef.current.get(audiobookId);
      if (!detail) {
        const { data } = await apiClient.get<AudiobookDetailOut>(
          `/audiobooks/${audiobookId}`
        );
        detail = data;
        detailCacheRef.current.set(audiobookId, detail);
      }
      const firstCh = detail.chapters[0]?.chapter_number ?? 1;
      const cacheKey = `${detail.id}:${firstCh}:0:${detail.voice_id}`;
      if (
        audioCacheRef.current.has(cacheKey) ||
        inflightRef.current.has(cacheKey)
      ) {
        return;
      }
      const chObj = detail.chapters[0];
      const doc: TiptapJson =
        chObj?.content && typeof chObj.content === "object"
          ? (chObj.content as TiptapJson)
          : {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: chObj?.title ?? detail.title }],
                },
              ],
            };
      const chPages = paginateChapterContent(doc, WORDS_PER_BOOK_PAGE);
      const firstText = getPagePlainText(chPages[0]) || detail.title;
      const promise = fetchAudiobookPageAudioApi({
        audiobookId: detail.id,
        chapterNumber: firstCh,
        pageIndex: 0,
        text: firstText,
        voiceId: detail.voice_id,
      })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          audioCacheRef.current.set(cacheKey, url);
          return url;
        })
        .finally(() => {
          inflightRef.current.delete(cacheKey);
        });
      inflightRef.current.set(cacheKey, promise);
      await promise;
    } catch {
      // Ignore background preload errors
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAudioCache();
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
    };
  }, [clearAudioCache]);

  const loadAudiobooks = async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const { data } = await apiClient.get<AudiobookItem[]>("/audiobooks");
      setBooks(data);
      // Warm up Page 0 for ready audiobooks
      for (const item of data.filter((b) => b.status === "ready").slice(0, 3)) {
        void preloadBookPageZero(item.id);
      }
    } catch (err) {
      if (!silent) setError(getErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadAudiobooks();
  }, []);

  useEffect(() => {
    const hasProcessing = books.some((b) => b.status !== "ready");
    if (!hasProcessing) return;
    const timer = window.setInterval(() => {
      void loadAudiobooks(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [books]);

  const loadRecommendations = async (
    audiobookId: string,
    sentiment?: "positive" | "negative"
  ) => {
    setRecsLoading(true);
    try {
      const recs = await getAudiobookRecommendationsApi(audiobookId, sentiment);
      setRecommendations(recs);
    } catch {
      setRecommendations([]);
    } finally {
      setRecsLoading(false);
    }
  };

  const resetPlayerForBook = useCallback(
    (ab: AudiobookDetailOut) => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      detailCacheRef.current.set(ab.id, ab);
      setIsPlaying(false);
      setSynthesizing(false);
      setAudioProgress(0);
      setActive(ab);
      const firstCh = ab.chapters[0]?.chapter_number ?? 1;
      setChapterNum(firstCh);
      setSpreadIndex(0);
      setMobilePageIndex(0);
      setActiveAudioPageIdx(0);
      setSelectedVoice(ab.voice_id);
      let restoredClone: {
        sessionId: string;
        expiresAt: string;
        chapterNumber: number;
      } | null = null;
      try {
        const raw = window.localStorage.getItem(`asmanjas_clone_session_${ab.id}`);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            sessionId?: string;
            expiresAt?: string;
            chapterNumber?: number;
          };
          if (
            parsed.sessionId &&
            parsed.expiresAt &&
            new Date(parsed.expiresAt).getTime() > Date.now()
          ) {
            restoredClone = {
              sessionId: parsed.sessionId,
              expiresAt: parsed.expiresAt,
              chapterNumber: parsed.chapterNumber ?? firstCh,
            };
          } else {
            window.localStorage.removeItem(`asmanjas_clone_session_${ab.id}`);
          }
        }
      } catch {
        // Ignore storage errors
      }
      setCloneMode(Boolean(restoredClone));
      setCloneSession(restoredClone);
      setVoicePanelOpen(false);
      const initSent =
        ab.my_sentiment === "positive" || ab.my_sentiment === "negative"
          ? ab.my_sentiment
          : undefined;
      setFeedbackSentiment(initSent);
      void loadRecommendations(ab.id, initSent);
      void preloadBookPageZero(ab.id);
    },
    [preloadBookPageZero]
  );

  useEffect(() => {
    if (routeAudiobookId) {
      if (!active || active.id !== routeAudiobookId) {
        void openPlayer(routeAudiobookId);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } else if (active && !requestedBookId) {
      setActive(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeAudiobookId]);

  const openPlayer = async (id: string) => {
    if (quickBook && quickBook.id === id) {
      setActive(quickBook);
      setQuickBook(null);
      const initSent =
        quickBook.my_sentiment === "positive" || quickBook.my_sentiment === "negative"
          ? quickBook.my_sentiment
          : undefined;
      setFeedbackSentiment(initSent);
      void loadRecommendations(quickBook.id, initSent);
      return;
    }
    try {
      const cached = detailCacheRef.current.get(id);
      const data =
        cached ??
        (await apiClient.get<AudiobookDetailOut>(`/audiobooks/${id}`)).data;
      detailCacheRef.current.set(id, data);
      setQuickBook(null);
      resetPlayerForBook(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const handleQuickPlay = async (item: AudiobookItem) => {
    const audio = audioRef.current;
    if (quickBook && quickBook.id === item.id) {
      if (isPlaying && audio) {
        audio.pause();
        setIsPlaying(false);
        return;
      }
      if (audio && audio.src && audio.paused && !audio.ended) {
        audio.playbackRate = playbackRate;
        await audio.play();
        setIsPlaying(true);
        return;
      }
    }

    setQuickLoadingId(item.id);
    try {
      let data = detailCacheRef.current.get(item.id);
      if (!data) {
        const res = await apiClient.get<AudiobookDetailOut>(
          `/audiobooks/${item.id}`
        );
        data = res.data;
        detailCacheRef.current.set(item.id, data);
      }

      const firstCh = data.chapters[0]?.chapter_number ?? 1;
      const cacheKey = `${data.id}:${firstCh}:0:${data.voice_id}`;
      let url = audioCacheRef.current.get(cacheKey);

      setActive(null);
      setQuickBook(data);
      setChapterNum(firstCh);
      setSpreadIndex(0);
      setMobilePageIndex(0);
      setActiveAudioPageIdx(0);
      setSelectedVoice(data.voice_id);
      setCloneMode(false);
      setCloneSession(null);
      setAudioProgress(0);

      if (!url) {
        const inflight = inflightRef.current.get(cacheKey);
        if (inflight) {
          url = await inflight;
        } else {
          const chObj = data.chapters[0];
          const doc: TiptapJson =
            chObj?.content && typeof chObj.content === "object"
              ? (chObj.content as TiptapJson)
              : {
                  type: "doc",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: chObj?.title ?? data.title },
                      ],
                    },
                  ],
                };
          const chPages = paginateChapterContent(doc, WORDS_PER_BOOK_PAGE);
          const firstText = getPagePlainText(chPages[0]) || data.title;
          const blob = await fetchAudiobookPageAudioApi({
            audiobookId: data.id,
            chapterNumber: firstCh,
            pageIndex: 0,
            text: firstText,
            voiceId: data.voice_id,
          });
          url = URL.createObjectURL(blob);
          audioCacheRef.current.set(cacheKey, url);
        }
      }

      if (audioRef.current && url) {
        audioRef.current.pause();
        audioRef.current.src = url;
        audioRef.current.currentTime = 0;
        audioRef.current.playbackRate = playbackRate;
        await audioRef.current.play();
        setIsPlaying(true);
      }
    } catch (err) {
      setIsPlaying(false);
      showToast(getErrorMessage(err), "error");
    } finally {
      setQuickLoadingId(null);
    }
  };

  useEffect(() => {
    if (!requestedBookId) return;
    void getAudiobookByBookApi(requestedBookId).then((ab) => {
      if (ab) {
        if (ab.status !== "ready") {
          showToast(
            `This audiobook is still preparing (${Math.round(ab.pregen_progress ?? 0)}%). Playback unlocks once all pages are saved.`,
            "info"
          );
          setSearchParams({});
          return;
        }
        resetPlayerForBook(ab);
      }
    });
  }, [requestedBookId, resetPlayerForBook, setSearchParams, showToast]);

  const playingBook = active ?? quickBook;

  // Paginate all chapters for instant page-turn & chapter-advance
  const chapterPagesMap = useMemo(() => {
    const map = new Map<number, BookPage[]>();
    if (!playingBook) return map;
    for (const ch of playingBook.chapters) {
      const doc: TiptapJson =
        ch.content && typeof ch.content === "object"
          ? (ch.content as TiptapJson)
          : {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: ch.title }],
                },
              ],
            };
      map.set(ch.chapter_number, paginateChapterContent(doc, WORDS_PER_BOOK_PAGE));
    }
    return map;
  }, [playingBook]);

  const currentChapter = useMemo(() => {
    if (!playingBook) return null;
    return (
      playingBook.chapters.find((c) => c.chapter_number === chapterNum) ??
      playingBook.chapters[0] ??
      null
    );
  }, [playingBook, chapterNum]);

  const pages = useMemo(() => {
    return chapterPagesMap.get(chapterNum) ?? [];
  }, [chapterPagesMap, chapterNum]);

  const libraryBookQuery = useLibraryBookDetailQuery(playingBook?.book_id);
  const pageThemes = libraryBookQuery.data?.page_themes ?? [];

  const bookPagesBeforeChapter = useMemo(() => {
    if (!playingBook) return 0;
    let sum = 0;
    for (const ch of playingBook.chapters) {
      if (ch.chapter_number === chapterNum) break;
      sum += (chapterPagesMap.get(ch.chapter_number) ?? []).length;
    }
    return sum;
  }, [playingBook, chapterNum, chapterPagesMap]);

  const totalSpreads = Math.max(1, Math.ceil(pages.length / 2));
  const safeSpreadIndex = Math.min(spreadIndex, totalSpreads - 1);
  const leftPageIdx = safeSpreadIndex * 2;
  const rightPageIdx = safeSpreadIndex * 2 + 1;
  const leftPage = pages[leftPageIdx] ?? null;
  const rightPage = pages[rightPageIdx] ?? null;
  const safeMobileIdx = Math.min(mobilePageIndex, Math.max(0, pages.length - 1));
  const mobilePage = pages[safeMobileIdx] ?? null;

  const activeWordOffsets = useMemo(
    () => getPageWordCumulativeOffsets(pages[activeAudioPageIdx]),
    [pages, activeAudioPageIdx]
  );

  const activeWordIndex = useMemo(() => {
    if (!isPlaying && audioProgress === 0) return -1;
    if (activeWordOffsets.length === 0) return -1;
    // Binary search for the first word whose cumulative end >= audioProgress
    let lo = 0;
    let hi = activeWordOffsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (activeWordOffsets[mid] < audioProgress) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }, [isPlaying, audioProgress, activeWordOffsets]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        const usable = Math.max(0.2, audio.duration - 0.25);
        const next = Math.min(1, Math.max(0, (audio.currentTime - 0.05) / usable));
        setAudioProgress((prev) => (next > prev ? next : prev));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const triggerFlip = useCallback((dir: "next" | "prev") => {
    if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
    setFlipDir(dir);
    playPageFlipSound();
    flipTimerRef.current = window.setTimeout(() => {
      setFlipDir(null);
    }, 450);
  }, []);

  const usingClone =
    cloneMode && cloneSession !== null && Boolean(cloneSession.sessionId);

  const ensurePageAudioUrl = useCallback(
    async (
      targetChapterNum: number,
      targetPageIdx: number,
      overrideVoiceId?: string,
      overrideCloneSessionId?: string,
      progressId?: string
    ): Promise<string> => {
      if (!playingBook) throw new Error("No audiobook selected");
      const chPages = chapterPagesMap.get(targetChapterNum) ?? [];
      const pageObj = chPages[targetPageIdx];
      const text = getPagePlainText(pageObj) || "End of chapter.";
      const effectiveCloneSid =
        overrideCloneSessionId || (usingClone ? cloneSession?.sessionId : undefined);
      const useCloneNow = !overrideVoiceId && Boolean(effectiveCloneSid);
      const effectiveVoiceId =
        overrideVoiceId || selectedVoice || playingBook.voice_id;
      const voiceKey = useCloneNow
        ? `clone:${effectiveCloneSid}`
        : effectiveVoiceId;
      const cacheKey = `${playingBook.id}:${targetChapterNum}:${targetPageIdx}:${voiceKey}`;

      const cached = audioCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const existingPromise = inflightRef.current.get(cacheKey);
      if (existingPromise) return existingPromise;

      const promise = fetchAudiobookPageAudioApi({
        audiobookId: playingBook.id,
        chapterNumber: targetChapterNum,
        pageIndex: targetPageIdx,
        text,
        voiceId: useCloneNow ? null : effectiveVoiceId,
        cloneSessionId: useCloneNow ? effectiveCloneSid : null,
        progressId: useCloneNow ? progressId ?? null : null,
      })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          audioCacheRef.current.set(cacheKey, url);
          return url;
        })
        .finally(() => {
          inflightRef.current.delete(cacheKey);
        });

      inflightRef.current.set(cacheKey, promise);
      return promise;
    },
    [
      playingBook,
      chapterPagesMap,
      usingClone,
      selectedVoice,
      cloneSession,
    ]
  );

  const preloadOtherVoicesForPage = useCallback(
    async (
      targetChapterNum: number,
      targetPageIdx: number,
      excludeVoiceId: string
    ) => {
      if (!playingBook) return;
      const voiceOptions = (playingBook.language || "").toLowerCase().startsWith("hi")
        ? SPEECHIFY_HINDI_VOICE_OPTIONS
        : REVERB_VOICE_OPTIONS;
      for (const opt of voiceOptions) {
        if (opt.id === excludeVoiceId) continue;
        try {
          await ensurePageAudioUrl(targetChapterNum, targetPageIdx, opt.id);
        } catch {
          // Ignore background preload errors
        }
      }
    },
    [playingBook, ensurePageAudioUrl]
  );

  useEffect(() => {
    if (!active) return;
    const firstCh = active.chapters[0]?.chapter_number ?? 1;
    void ensurePageAudioUrl(firstCh, 0, active.voice_id)
      .then(() => preloadOtherVoicesForPage(firstCh, 0, active.voice_id))
      .catch(() => {});
  }, [active, ensurePageAudioUrl, preloadOtherVoicesForPage]);

  const stopProgressPolling = useCallback(() => {
    if (progressPollRef.current !== null) {
      window.clearInterval(progressPollRef.current);
      progressPollRef.current = null;
    }
    setCloneProgress(null);
  }, []);

  const startProgressPolling = useCallback(
    (progressId: string, initialPercent = 5) => {
      if (progressPollRef.current !== null) {
        window.clearInterval(progressPollRef.current);
      }
      setCloneProgress({ percent: initialPercent, stage: "Getting ready..." });
      progressPollRef.current = window.setInterval(() => {
        void getCloneProgressApi(progressId)
          .then((res) => {
            setCloneProgress((prev) => ({
              percent: Math.max(prev?.percent ?? 0, res.percent),
              stage: res.stage || "Getting ready...",
            }));
          })
          .catch(() => {});
      }, 600);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (progressPollRef.current !== null) {
        window.clearInterval(progressPollRef.current);
      }
    };
  }, []);

  const playSpecificPage = useCallback(
    async (
      targetChapterNum: number,
      targetPageIdx: number,
      overrideVoiceId?: string,
      overrideCloneSessionId?: string,
      existingProgressId?: string
    ) => {
      if (!playingBook) return;
      const chPages = chapterPagesMap.get(targetChapterNum) ?? [];
      if (targetPageIdx < 0 || targetPageIdx >= chPages.length) return;

      // Immediately stop any previous/backpage audio before loading the opened page
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      setIsPlaying(false);
      setChapterNum(targetChapterNum);
      setActiveAudioPageIdx(targetPageIdx);
      setSpreadIndex(Math.floor(targetPageIdx / 2));
      setMobilePageIndex(targetPageIdx);
      setAudioProgress(0);
      setSynthesizing(true);

      const effectiveVoice =
        overrideVoiceId || selectedVoice || playingBook.voice_id;
      const useCloneForPage =
        !overrideVoiceId && Boolean(overrideCloneSessionId || usingClone);
      const localProgressId =
        useCloneForPage && !existingProgressId
          ? typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `prog-${Date.now()}`
          : existingProgressId;
      if (useCloneForPage && localProgressId && !existingProgressId) {
        startProgressPolling(localProgressId, 35);
      }
      const seq = ++playSeqRef.current;

      try {
        const url = await ensurePageAudioUrl(
          targetChapterNum,
          targetPageIdx,
          overrideVoiceId,
          overrideCloneSessionId,
          localProgressId
        );
        if (seq !== playSeqRef.current) return;
        const audio = audioRef.current;
        if (!audio) return;

        audio.pause();
        audio.src = url;
        audio.load();
        audio.currentTime = 0;
        audio.playbackRate = playbackRate;
        await audio.play();
        if (seq !== playSeqRef.current) return;
        setIsPlaying(true);

        // Prefetch upcoming pages sequentially in clone mode (so playback keeps going seamlessly),
        // or next 2 pages + preset voices in preset mode.
        const upcomingTargets: Array<{ ch: number; pg: number }> = [];
        const curChIdx = playingBook.chapters.findIndex(
          (c) => c.chapter_number === targetChapterNum
        );
        const nextCh =
          curChIdx >= 0 && curChIdx + 1 < playingBook.chapters.length
            ? playingBook.chapters[curChIdx + 1]
            : null;

        for (let offset = 1; offset <= (useCloneForPage ? 3 : 2); offset += 1) {
          if (targetPageIdx + offset < chPages.length) {
            upcomingTargets.push({ ch: targetChapterNum, pg: targetPageIdx + offset });
          } else if (nextCh) {
            const nextChPages = chapterPagesMap.get(nextCh.chapter_number) ?? [];
            const overflowIdx = targetPageIdx + offset - chPages.length;
            if (overflowIdx < nextChPages.length) {
              upcomingTargets.push({ ch: nextCh.chapter_number, pg: overflowIdx });
            }
          }
        }

        if (useCloneForPage) {
          void (async () => {
            for (const item of upcomingTargets) {
              try {
                await ensurePageAudioUrl(
                  item.ch,
                  item.pg,
                  overrideVoiceId,
                  overrideCloneSessionId
                );
              } catch {
                // Continue prefetching remaining pages
              }
            }
          })();
        } else {
          for (const item of upcomingTargets) {
            void ensurePageAudioUrl(
              item.ch,
              item.pg,
              overrideVoiceId,
              overrideCloneSessionId
            ).catch(() => {});
          }
          void preloadOtherVoicesForPage(
            targetChapterNum,
            targetPageIdx,
            effectiveVoice
          );
        }
      } catch (err) {
        setIsPlaying(false);
        showToast(getErrorMessage(err), "error");
      } finally {
        setSynthesizing(false);
        if (!existingProgressId) {
          stopProgressPolling();
        }
      }
    },
    [
      playingBook,
      chapterPagesMap,
      ensurePageAudioUrl,
      preloadOtherVoicesForPage,
      playbackRate,
      selectedVoice,
      usingClone,
      showToast,
      startProgressPolling,
      stopProgressPolling,
    ]
  );

  useEffect(() => {
    const bg = bgAudioRef.current;
    if (!bg) return;
    if (!active || !active.bg_music_track_id || !isPlaying || bgMusicMuted) {
      bg.pause();
      return;
    }
    const targetUrl = getAudiobookBgMusicUrl(active.id);
    if (bg.src !== targetUrl) {
      bg.src = targetUrl;
    }
    bg.loop = true;
    bg.volume = Math.max(
      0,
      Math.min(1, typeof active.bg_music_volume === "number" ? active.bg_music_volume : 0.25)
    );
    void bg.play().catch(() => {});
  }, [active, isPlaying, bgMusicMuted]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !playingBook) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    if (audio.src && audio.paused && audio.currentTime > 0 && !audio.ended) {
      audio.playbackRate = playbackRate;
      await audio.play();
      setIsPlaying(true);
      return;
    }

    await playSpecificPage(chapterNum, activeAudioPageIdx);
  };

  const handleAudioEnded = useCallback(() => {
    if (!playingBook) return;
    const chPages = chapterPagesMap.get(chapterNum) ?? [];
    const nextIdx = activeAudioPageIdx + 1;

    if (nextIdx < chPages.length) {
      const isDesktop = window.innerWidth >= 1024;
      const staysInSameSpread =
        isDesktop && Math.floor(activeAudioPageIdx / 2) === Math.floor(nextIdx / 2);

      if (!staysInSameSpread) {
        triggerFlip("next");
      }
      void playSpecificPage(chapterNum, nextIdx);
      return;
    }

    // Reached end of chapter -> advance to next chapter with page flip animation
    const curChIdx = playingBook.chapters.findIndex(
      (c) => c.chapter_number === chapterNum
    );
    const nextChapter =
      curChIdx >= 0 && curChIdx + 1 < playingBook.chapters.length
        ? playingBook.chapters[curChIdx + 1]
        : null;

    if (nextChapter) {
      triggerFlip("next");
      void playSpecificPage(nextChapter.chapter_number, 0);
    } else {
      setIsPlaying(false);
      setAudioProgress(1);
    }
  }, [
    playingBook,
    chapterPagesMap,
    chapterNum,
    activeAudioPageIdx,
    triggerFlip,
    playSpecificPage,
  ]);

  const moveToSilentPage = useCallback((targetCh: number, targetPage: number) => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    setIsPlaying(false);
    setAudioProgress(0);
    setChapterNum(targetCh);
    setSpreadIndex(Math.floor(targetPage / 2));
    setMobilePageIndex(targetPage);
    setActiveAudioPageIdx(targetPage);
  }, []);

  const handleNextSpread = useCallback(() => {
    if (!active) return;
    const isDesktop = window.innerWidth >= 1024;
    if (isDesktop) {
      if (safeSpreadIndex < totalSpreads - 1) {
        const nextSpread = safeSpreadIndex + 1;
        triggerFlip("next");
        const nextPage = nextSpread * 2;
        if (isPlaying) {
          void playSpecificPage(chapterNum, nextPage);
        } else {
          moveToSilentPage(chapterNum, nextPage);
        }
        return;
      }
    } else if (safeMobileIdx < pages.length - 1) {
      const nextPage = safeMobileIdx + 1;
      triggerFlip("next");
      if (isPlaying) {
        void playSpecificPage(chapterNum, nextPage);
      } else {
        moveToSilentPage(chapterNum, nextPage);
      }
      return;
    }

    const curChIdx = active.chapters.findIndex(
      (c) => c.chapter_number === chapterNum
    );
    if (curChIdx >= 0 && curChIdx + 1 < active.chapters.length) {
      const nextCh = active.chapters[curChIdx + 1];
      triggerFlip("next");
      if (isPlaying) {
        void playSpecificPage(nextCh.chapter_number, 0);
      } else {
        moveToSilentPage(nextCh.chapter_number, 0);
      }
    }
  }, [
    active,
    safeSpreadIndex,
    totalSpreads,
    safeMobileIdx,
    pages.length,
    chapterNum,
    isPlaying,
    triggerFlip,
    playSpecificPage,
    moveToSilentPage,
  ]);

  const handlePrevSpread = useCallback(() => {
    if (!active) return;
    const isDesktop = window.innerWidth >= 1024;
    if (isDesktop) {
      if (safeSpreadIndex > 0) {
        const prevSpread = safeSpreadIndex - 1;
        triggerFlip("prev");
        const prevPage = prevSpread * 2;
        if (isPlaying) {
          void playSpecificPage(chapterNum, prevPage);
        } else {
          moveToSilentPage(chapterNum, prevPage);
        }
        return;
      }
    } else if (safeMobileIdx > 0) {
      const prevPage = safeMobileIdx - 1;
      triggerFlip("prev");
      if (isPlaying) {
        void playSpecificPage(chapterNum, prevPage);
      } else {
        moveToSilentPage(chapterNum, prevPage);
      }
      return;
    }

    const curChIdx = active.chapters.findIndex(
      (c) => c.chapter_number === chapterNum
    );
    if (curChIdx > 0) {
      const prevCh = active.chapters[curChIdx - 1];
      const prevPages = chapterPagesMap.get(prevCh.chapter_number) ?? [];
      const lastPageIdx = Math.max(0, prevPages.length - 1);
      const desktopTarget = Math.floor(lastPageIdx / 2) * 2;
      const targetPage = isDesktop ? desktopTarget : lastPageIdx;
      triggerFlip("prev");
      if (isPlaying) {
        void playSpecificPage(prevCh.chapter_number, targetPage);
      } else {
        moveToSilentPage(prevCh.chapter_number, targetPage);
      }
    }
  }, [
    active,
    safeSpreadIndex,
    safeMobileIdx,
    chapterNum,
    chapterPagesMap,
    isPlaying,
    triggerFlip,
    playSpecificPage,
    moveToSilentPage,
  ]);

  const handleTogglePlayRef = useRef(handleTogglePlay);
  handleTogglePlayRef.current = handleTogglePlay;

  useEffect(() => {
    if (!active) return;
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      const tag = el?.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(el?.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          void handleTogglePlayRef.current();
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNextSpread();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrevSpread();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [active, handleNextSpread, handlePrevSpread]);

  const handleSelectVoice = (voiceId: string) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setSelectedVoice(voiceId);
    setCloneMode(false);
    setCloneSession(null);
    if (playingBook) {
      try {
        window.localStorage.removeItem(`asmanjas_clone_session_${playingBook.id}`);
      } catch {
        // Ignore storage errors
      }
      void playSpecificPage(chapterNum, activeAudioPageIdx, voiceId);
    }
  };

  const handleCloneVoice = async () => {
    if (!active) return;
    if (!isAuthenticated) {
      showToast("Please sign in to clone your voice.", "info");
      return;
    }
    if (!refAudio || !refText.trim()) {
      showToast("Record or upload up to a 30s clip and enter the spoken text.", "error");
      return;
    }
    const progressId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `prog-${Date.now()}`;
    setCloning(true);
    startProgressPolling(progressId, 5);
    try {
      const pageText = getPagePlainText(pages[activeAudioPageIdx]);
      const session = await createAudiobookCloneSessionApi({
        audiobookId: active.id,
        chapterNumber: chapterNum,
        pageIndex: activeAudioPageIdx,
        text: pageText,
        refAudio,
        refText: refText.trim(),
        language: active.language || "en",
        progressId,
      });
      const nextCloneSession = {
        sessionId: session.clone_session_id,
        expiresAt: session.expires_at,
        chapterNumber: session.chapter_number,
      };
      setCloneSession(nextCloneSession);
      try {
        window.localStorage.setItem(
          `asmanjas_clone_session_${active.id}`,
          JSON.stringify(nextCloneSession)
        );
      } catch {
        // Ignore storage errors
      }
      setRefAudio(null); // Clear raw user audio immediately
      showToast("Voice ready for 3 hours (raw recording deleted).", "success");
      setVoicePanelOpen(false);
      await playSpecificPage(
        chapterNum,
        activeAudioPageIdx,
        undefined,
        session.clone_session_id,
        progressId
      );
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setCloning(false);
      stopProgressPolling();
    }
  };

  const handleRate = async (stars: number) => {
    if (!active) return;
    if (!isAuthenticated) {
      showToast("Sign in to rate this audiobook.", "info");
      return;
    }
    setRatingBusy(true);
    try {
      const res = await rateAudiobookApi(active.id, { rating: stars });
      setActive({
        ...active,
        average_rating: res.average_rating,
        rating_count: res.rating_count,
        my_rating: res.my_rating,
        my_sentiment: res.sentiment,
      });
      setBooks((prev) =>
        prev.map((b) =>
          b.id === active.id
            ? {
                ...b,
                average_rating: res.average_rating,
                rating_count: res.rating_count,
              }
            : b
        )
      );
      showToast(`Rated ${stars} ★`, "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setRatingBusy(false);
    }
  };

  const handleFeedback = (sentiment: "positive" | "negative") => {
    if (!active) return;
    setFeedbackSentiment(sentiment);
    void loadRecommendations(active.id, sentiment);
    showToast(
      sentiment === "positive"
        ? "Updating recommendations for more audiobooks like this."
        : "Updating recommendations with fresh genres.",
      "info"
    );
  };

  return (
    <div
      ref={audiobookRootRef}
      className={
        isFullscreen
          ? "h-screen w-full overflow-y-auto bg-bg px-3 py-4 sm:px-6"
          : "mx-auto max-w-6xl px-3 py-6 sm:px-6 sm:py-8"
      }
    >
      <audio
        ref={audioRef}
        onEnded={handleAudioEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        className="hidden"
      />
      <audio ref={bgAudioRef} loop className="hidden" />

      {!active ? (
        <div className="mb-8 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Audiobook Library
            </p>
            <h1 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Explore Audiobooks
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              Press Play on any book to listen immediately in the author&apos;s or
              admin&apos;s chosen voice, or click a book to open the full reader,
              voice studio, and cloning setup.
            </p>
          </div>

          <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm sm:grid-cols-[1fr_200px]">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search audiobooks by title or author..."
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
            <select
              aria-label="Filter by genre"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              <option value="">All genres</option>
              {Array.from(
                new Set(books.map((b) => b.genre).filter((g): g is string => Boolean(g)))
              )
                .sort()
                .map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
            </select>
          </div>

          {quickBook ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-surface px-4 py-3 shadow-sm">
              <div className="min-w-0">
                <p className="truncate font-serif text-sm font-semibold text-ink">
                  {quickBook.title} · Ch. {chapterNum}, Page {activeAudioPageIdx + 1}
                </p>
                <p className="text-xs text-ink-muted">
                  {getVoiceChoiceOwnerLabel(quickBook.voice_choice_by)}:{" "}
                  {getVoiceLabel(quickBook.voice_id)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={synthesizing}
                  onClick={() => void handleTogglePlay()}
                >
                  {isPlaying ? "Pause" : "Play"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void openPlayer(quickBook.id)}
                >
                  Open Reader & Voice Setup
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {active ? (
        <div className="mb-10 space-y-5">
          {/* Compact Book Reader Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-serif text-lg font-bold text-ink sm:text-xl">
                  {active.title}
                </h2>
                {isHindiAudiobook(active) ? (
                  <span className="rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                    Hindi
                  </span>
                ) : null}
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] text-ink-muted">
                  {getVoiceChoiceOwnerLabel(active.voice_choice_by)}:{" "}
                  <strong className="text-ink">
                    {getVoiceLabel(active.voice_id)}
                  </strong>
                </span>
                {active.bg_music_track_id ? (
                  <button
                    type="button"
                    onClick={() => setBgMusicMuted((prev) => !prev)}
                    title={
                      bgMusicMuted
                        ? "Turn background music back on"
                        : "Stop background music (narrator only)"
                    }
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      bgMusicMuted
                        ? "border border-border bg-surface-muted text-ink-muted line-through hover:text-ink"
                        : "bg-accent/10 text-accent hover:bg-accent/20"
                    }`}
                  >
                    {bgMusicMuted
                      ? `🔇 ${active.bg_music_title || "Background Music"} (Off)`
                      : `♪ ${active.bg_music_title || "Background Music"} (${Math.round((active.bg_music_volume ?? 0.25) * 100)}%)`}
                  </button>
                ) : null}
              </div>
              <p className="text-xs text-ink-muted">
                By {active.author_name} ·{" "}
                {currentChapter ? currentChapter.title : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={synthesizing}
                onClick={() => void handleTogglePlay()}
              >
                {isPlaying
                  ? "Pause"
                  : synthesizing || cloning
                  ? "Getting ready..."
                  : "Play"}
              </Button>
              <BookmarkMenuButton
                bookId={active.book_id}
                bookTitle={active.title}
                authorId={active.owner_id ?? ""}
                authorName={active.author_name}
                variant="button"
              />
              {active.bg_music_track_id ? (
                <Button
                  type="button"
                  variant={bgMusicMuted ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setBgMusicMuted((prev) => !prev)}
                  title={
                    bgMusicMuted
                      ? "Resume background music"
                      : "Stop background music and hear narrator only"
                  }
                >
                  {bgMusicMuted ? "🔇 Music Off" : "♪ Stop Bg Music"}
                </Button>
              ) : null}

              <select
                aria-label="Chapter"
                value={chapterNum}
                onChange={(e) => {
                  const nextCh = Number(e.target.value);
                  setChapterNum(nextCh);
                  setSpreadIndex(0);
                  setMobilePageIndex(0);
                  setActiveAudioPageIdx(0);
                  setAudioProgress(0);
                  if (isPlaying) {
                    void playSpecificPage(nextCh, 0);
                  }
                }}
                className="max-w-[170px] truncate rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
              >
                {active.chapters.map((ch) => (
                  <option key={ch.id} value={ch.chapter_number}>
                    {ch.chapter_number}. {ch.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Playback speed"
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
                className="rounded-lg border border-border bg-bg px-2 py-1.5 text-xs text-ink"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={2}>2x</option>
              </select>

              <Button
                type="button"
                variant={voicePanelOpen ? "primary" : "secondary"}
                size="sm"
                onClick={() => setVoicePanelOpen((v) => !v)}
              >
                Voice:{" "}
                {usingClone
                  ? "My Voice (3h)"
                  : getVoiceLabel(selectedVoice || active.voice_id)}
              </Button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? "Exit Full Screen" : "Enter Full Screen"}
                className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
              >
                {isFullscreen ? "Exit Full" : "Full Screen"}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (audioRef.current) {
                    audioRef.current.pause();
                    audioRef.current.removeAttribute("src");
                  }
                  setIsPlaying(false);
                  setActive(null);
                  if (requestedBookId) setSearchParams({});
                  if (routeAudiobookId) navigate("/audiobooks");
                }}
                className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
              >
                {routeAudiobookId ? "← All Audiobooks" : "Close"}
              </button>
            </div>
            {cloneProgress ? (
              <div className="mt-3 w-full space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>{cloneProgress.stage}</span>
                  <span className="font-medium text-accent">{cloneProgress.percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${Math.max(4, cloneProgress.percent)}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Expandable Voice Switcher & 10s Clone Panel */}
          {voicePanelOpen ? (
            <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Narration Voice
                </span>
                {selectedVoice !== active.voice_id || cloneMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectVoice(active.voice_id);
                    }}
                    className="text-xs text-accent underline"
                  >
                    Reset to {getVoiceChoiceOwnerLabel(active.voice_choice_by)}
                  </button>
                ) : null}
              </div>

              <VoiceSelectorPanel
                selectedVoice={selectedVoice}
                onSelectVoice={handleSelectVoice}
                language={active.language}
                allowClone={!(active.language || "").toLowerCase().startsWith("hi")}
                isCloneMode={cloneMode}
                onToggleCloneMode={setCloneMode}
                refAudio={refAudio}
                onChangeRefAudio={setRefAudio}
                refText={refText}
                onChangeRefText={setRefText}
              />

              {cloneMode ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="sm"
                    loading={cloning}
                    onClick={() => void handleCloneVoice()}
                  >
                    Clone &amp; Narrate Book
                  </Button>
                  {cloneSession ? (
                    <span className="text-xs text-accent">
                      Cloned voice active until{" "}
                      {new Date(cloneSession.expiresAt).toLocaleTimeString()}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Book Reader Spread (Desktop 2-page / Mobile 1-page) */}
          <div className="book-stage relative">
            {/* Side Page-Turn Buttons */}
            <button
              type="button"
              aria-label="Previous page"
              onClick={handlePrevSpread}
              className="absolute -left-2 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-lg font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent sm:-left-4"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next page"
              onClick={handleNextSpread}
              className="absolute -right-2 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-lg font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent sm:-right-4"
            >
              ›
            </button>

            <div
              className={`relative rounded-2xl border border-border bg-surface shadow-[0_24px_60px_-20px_rgba(0,0,0,0.28)] ${
                flipDir === "next"
                  ? "book-leaf-flip-next"
                  : flipDir === "prev"
                  ? "book-leaf-flip-prev"
                  : ""
              }`}
            >
              {/* Desktop 2-page spread */}
              <div className="hidden lg:grid lg:grid-cols-2 lg:min-h-[560px]">
                <AudiobookPageSheet
                  page={leftPage}
                  side="left"
                  bookTitle={active.title}
                  chapterTitle={currentChapter?.title ?? ""}
                  chapterNumber={chapterNum}
                  totalChapterPages={pages.length}
                  isActiveNarrationPage={
                    Boolean(leftPage) && activeAudioPageIdx === leftPageIdx
                  }
                  activeWordIndex={
                    activeAudioPageIdx === leftPageIdx ? activeWordIndex : -1
                  }
                  onClickPage={
                    leftPage
                      ? () => void playSpecificPage(chapterNum, leftPageIdx)
                      : undefined
                  }
                  pageTheme={resolvePageThemeForPage(
                    leftPage ? bookPagesBeforeChapter + leftPage.pageNumber : null,
                    pageThemes
                  )}
                  isFullscreen={isFullscreen}
                />
                <AudiobookPageSheet
                  page={rightPage}
                  side="right"
                  bookTitle={active.title}
                  chapterTitle={currentChapter?.title ?? ""}
                  chapterNumber={chapterNum}
                  totalChapterPages={pages.length}
                  isActiveNarrationPage={
                    Boolean(rightPage) && activeAudioPageIdx === rightPageIdx
                  }
                  activeWordIndex={
                    activeAudioPageIdx === rightPageIdx ? activeWordIndex : -1
                  }
                  onClickPage={
                    rightPage
                      ? () => void playSpecificPage(chapterNum, rightPageIdx)
                      : undefined
                  }
                  pageTheme={resolvePageThemeForPage(
                    rightPage ? bookPagesBeforeChapter + rightPage.pageNumber : null,
                    pageThemes
                  )}
                  isFullscreen={isFullscreen}
                />
              </div>

              {/* Mobile 1-page view */}
              <div className="lg:hidden">
                <AudiobookPageSheet
                  page={mobilePage}
                  side="single"
                  bookTitle={active.title}
                  chapterTitle={currentChapter?.title ?? ""}
                  chapterNumber={chapterNum}
                  totalChapterPages={pages.length}
                  isActiveNarrationPage={
                    Boolean(mobilePage) && activeAudioPageIdx === safeMobileIdx
                  }
                  activeWordIndex={
                    activeAudioPageIdx === safeMobileIdx ? activeWordIndex : -1
                  }
                  pageTheme={resolvePageThemeForPage(
                    mobilePage ? bookPagesBeforeChapter + mobilePage.pageNumber : null,
                    pageThemes
                  )}
                  isFullscreen={isFullscreen}
                />
              </div>
            </div>

            {/* Page Navigation Controls */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handlePrevSpread}
              >
                ← Previous Page
              </Button>

              <p className="text-xs text-ink-muted">
                {synthesizing
                  ? "Synthesizing page audio..."
                  : isPlaying
                  ? `Reading Page ${activeAudioPageIdx + 1} of ${pages.length} · Click any page to jump`
                  : `Page ${activeAudioPageIdx + 1} of ${pages.length} · Press Play to listen`}
              </p>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleNextSpread}
              >
                Next Page →
              </Button>
            </div>
          </div>

          {/* Rating & AI Feedback */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">
                Rate this Audiobook:
              </span>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => void handleRate(star)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    (active.my_rating ?? 0) >= star
                      ? "border-accent bg-accent text-white"
                      : "border-border bg-bg text-ink-muted hover:border-accent"
                  }`}
                >
                  ★ {star}
                </button>
              ))}
              {active.average_rating != null ? (
                <span className="ml-2 text-xs text-ink-muted">
                  Avg {active.average_rating.toFixed(1)} ({active.rating_count ?? 0})
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">Feedback for AI:</span>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? "Exit Full Screen" : "Enter Full Screen"}
                className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
              >
                {isFullscreen ? "Exit Full" : "Full Screen"}
              </button>

              <button
                type="button"
                onClick={() => handleFeedback("positive")}
                className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                  feedbackSentiment === "positive"
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-bg text-ink hover:border-accent"
                }`}
              >
                +ve (More like this)
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? "Exit Full Screen" : "Enter Full Screen"}
                className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
              >
                {isFullscreen ? "Exit Full" : "Full Screen"}
              </button>

              <button
                type="button"
                onClick={() => handleFeedback("negative")}
                className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                  feedbackSentiment === "negative"
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-bg text-ink hover:border-accent"
                }`}
              >
                -ve (Try something different)
              </button>
            </div>
          </div>

          {/* AI Next Audiobook Recommendations */}
          <div className="rounded-2xl border border-border bg-surface p-5">
            <h3 className="font-serif text-base font-semibold text-ink">
              Recommended Next Audiobooks
            </h3>
            {recsLoading ? (
              <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
                <Spinner size="sm" /> Finding personalized audiobooks...
              </div>
            ) : recommendations.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">
                More audiobooks will appear here as books enable listening.
              </p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {recommendations.map((rec) => (
                  <div
                    key={rec.audiobook.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-bg p-3"
                  >
                    <div>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {rec.genre}
                      </span>
                      <p className="mt-1.5 line-clamp-1 font-serif text-sm font-semibold text-ink">
                        {rec.audiobook.title}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        by {rec.audiobook.author_name}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-muted/90">
                        {rec.reason}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="mt-3 w-full"
                      onClick={() => void openPlayer(rec.audiobook.id)}
                    >
                      Listen Next
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <EmptyState
          title="Could not load audiobooks"
          description={error}
          action={
            <Button type="button" size="sm" onClick={() => void loadAudiobooks()}>
              Retry
            </Button>
          }
        />
      ) : books.length === 0 ? (
        <EmptyState
          title="No audiobooks yet"
          description="Authors and admins can enable listening on any book to make it available here."
        />
      ) : !routeAudiobookId ? (
        <div>
          {active ? (
            <h2 className="mb-4 font-serif text-xl font-bold text-ink">
              All Audiobooks
            </h2>
          ) : null}
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {books
              .filter((ab) => {
                const q = searchQuery.trim().toLowerCase();
                if (
                  q &&
                  !ab.title.toLowerCase().includes(q) &&
                  !ab.author_name.toLowerCase().includes(q)
                ) {
                  return false;
                }
                if (genreFilter && ab.genre !== genreFilter) return false;
                return true;
              })
              .map((ab) => {
                const isReady = ab.status === "ready";
                const progressPct = ab.pregen_progress ?? (isReady ? 100 : 0);
                const isThisQuickPlaying =
                  quickBook?.id === ab.id && isPlaying;
                const isThisLoading = quickLoadingId === ab.id;
                return (
                  <div
                    key={ab.id}
                    onMouseEnter={() => {
                      if (isReady) void preloadBookPageZero(ab.id);
                    }}
                      onClick={() => {
                      if (!isReady) {
                        showToast(
                          `Preparing all pages & 5 voices (${progressPct}%). Playback unlocks automatically once saved!`,
                          "info"
                        );
                        return;
                      }
                      navigate(`/audiobooks/${ab.id}`);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (!isReady) {
                          showToast(
                            `Preparing all pages & 5 voices (${progressPct}%). Playback unlocks automatically once saved!`,
                            "info"
                          );
                          return;
                        }
                        navigate(`/audiobooks/${ab.id}`);
                      }
                    }}
                    className={`group relative flex flex-col justify-between rounded-xl border p-5 shadow-sm transition-all duration-1000 ease-out ${
                      isReady
                        ? "cursor-pointer border-border bg-surface grayscale-0 opacity-100 hover:-translate-y-0.5 hover:border-accent/60"
                        : "cursor-wait border-border/70 bg-surface grayscale opacity-80"
                    }`}
                  >
                    <div>
                      <div className="absolute right-7 top-7 z-10 flex items-center gap-1.5">
                        {isHindiAudiobook(ab) ? (
                          <span className="rounded-full border border-white/30 bg-black/45 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/95 backdrop-blur-sm">
                            HINDI
                          </span>
                        ) : null}
                        <BookmarkMenuButton
                          bookId={ab.book_id}
                          bookTitle={ab.title}
                          authorId={ab.owner_id ?? ""}
                          authorName={ab.author_name}
                          variant="icon"
                        />
                      </div>
                      {ab.cover_url ? (
                        <div className="relative mb-4 overflow-hidden rounded-lg border border-border/60 bg-surface-muted">
                          <img
                            src={ab.cover_url}
                            alt={`${ab.title} cover`}
                            className={`aspect-[5/7] w-full object-cover transition-all duration-1000 ease-out ${
                              isReady
                                ? "grayscale-0 group-hover:scale-[1.02]"
                                : "grayscale"
                            }`}
                            loading="lazy"
                          />
                          {!isReady ? (
                            <div className="absolute inset-x-0 bottom-0 bg-black/75 px-3 py-2 text-white">
                              <div className="flex items-center justify-between text-[11px] font-medium">
                                <span>
                                  {ab.pregen_total
                                    ? `Pre-saving ${ab.pregen_done ?? 0}/${ab.pregen_total}…`
                                    : "Pre-saving all voices…"}
                                </span>
                                <span>{progressPct}%</span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                                <div
                                  className="h-full rounded-full bg-white transition-all duration-500"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex items-start justify-between gap-2">
                        {ab.genre ? (
                          <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-accent">
                            {ab.genre}
                          </span>
                        ) : (
                          <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                            Audiobook
                          </span>
                        )}
                        <span className="text-xs font-medium text-ink-muted">
                          {ab.average_rating != null
                            ? `★ ${ab.average_rating.toFixed(1)} (${ab.rating_count ?? 0})`
                            : "No ratings"}
                        </span>
                      </div>

                      <h3 className="mt-3 font-serif text-xl font-semibold leading-snug text-ink">
                        {ab.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-ink-muted">
                        By {ab.author_name} ·{" "}
                        {getVoiceChoiceOwnerLabel(ab.voice_choice_by)}:{" "}
                        {getVoiceLabel(ab.voice_id)}
                      </p>

                      {!isReady && !ab.cover_url ? (
                        <div className="mt-3 rounded-lg border border-border bg-bg p-2.5">
                          <div className="flex items-center justify-between text-[11px] font-medium text-ink">
                            <span>
                              {ab.pregen_total
                                ? `Pre-saving ${ab.pregen_done ?? 0}/${ab.pregen_total} pages…`
                                : "Pre-saving all pages & 5 voices…"}
                            </span>
                            <span>{progressPct}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className="h-full rounded-full bg-ink transition-all duration-500"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      ) : null}

                      {ab.description ? (
                        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
                          {ab.description}
                        </p>
                      ) : null}

                      {ab.tags && ab.tags.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {ab.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] text-ink-muted"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-5 flex items-center gap-2 pt-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!isReady}
                        loading={isThisLoading}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isReady) return;
                          void handleQuickPlay(ab);
                        }}
                      >
                        {!isReady
                          ? `Preparing ${progressPct}%`
                          : isThisQuickPlaying
                          ? "⏸ Pause"
                          : "▶ Play"}
                      </Button>
                      <span className="flex-1 text-xs font-medium text-ink-muted group-hover:text-accent">
                        {isReady ? "Open Setup & Reader →" : "Unlocks when saved"}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
