import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { getErrorMessage } from "../api/client";
import {
  useLibraryBookDetailQuery,
  useLibraryChapterQuery,
} from "../api/library";
import { useBookSuggestionsQuery } from "../api/recommendations";
import { BookLayoutModal } from "../components/common/BookLayoutModal";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { FontPickerModal } from "../components/common/FontPickerModal";
import { PageThemeDecor } from "../components/common/PageThemeDecor";
import { Spinner } from "../components/common/Spinner";
import { useTheme } from "../context/ThemeContext";
import { DEFAULT_BOOK_SIZE, getReaderLayoutMetrics } from "../data/bookSizes";
import { getFontCssFamily, loadGoogleFonts } from "../data/fonts";
import {
  type BookPageTheme,
  resolvePageThemeForPage,
} from "../data/pageThemes";
import type { TiptapJson } from "../hooks/useAutosave";
import {
  type BookPage,
  paginateChapterContent,
  WORDS_PER_BOOK_PAGE,
} from "../utils/paginateChapter";
import { playPageFlipSound } from "../utils/pageFlipSound";

type ReaderFontSize = "sm" | "md" | "lg" | "xl";

const FONT_SIZE_STORAGE_KEY = "asmanjas_reader_font_size";
const FLIP_SOUND_STORAGE_KEY = "asmanjas_reader_flip_sound";

function getInitialFlipSound(): boolean {
  try {
    const val = window.localStorage.getItem(FLIP_SOUND_STORAGE_KEY);
    if (val === "false") return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

const FONT_SIZE_STYLES: Record<ReaderFontSize, { textClass: string; label: string }> = {
  sm: { textClass: "text-[14px] leading-[1.72]", label: "Small" },
  md: { textClass: "text-[16px] leading-[1.78]", label: "Medium" },
  lg: { textClass: "text-[18.5px] leading-[1.82]", label: "Large" },
  xl: { textClass: "text-[21px] leading-[1.85]", label: "Extra Large" },
};

function getInitialFontSize(): ReaderFontSize {
  try {
    const val = window.localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    if (val === "sm" || val === "md" || val === "lg" || val === "xl") {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return "md";
}

function BookPageSheet({
  page,
  side,
  bookTitle,
  chapterPosition,
  chapterTitle,
  totalChapterPages,
  fontSize,
  fontFamily,
  pageHeightPx,
  isFullscreen = false,
  onTurnPage,
  canTurn,
  pageTheme = null,
  bookPageNumber = null,
}: {
  page: BookPage | null;
  side: "left" | "right";
  bookTitle: string;
  chapterPosition: number;
  chapterTitle: string;
  totalChapterPages: number;
  fontSize: ReaderFontSize;
  fontFamily: string;
  pageHeightPx?: number;
  isFullscreen?: boolean;
  onTurnPage?: () => void;
  canTurn?: boolean;
  pageTheme?: BookPageTheme | null;
  bookPageNumber?: number | null;
}) {
  const spineShadow =
    side === "left"
      ? "shadow-[inset_-18px_0_28px_-18px_rgba(0,0,0,0.22)]"
      : "shadow-[inset_18px_0_28px_-18px_rgba(0,0,0,0.22)]";

  const corners =
    side === "left"
      ? "rounded-l-xl border-r border-border/70"
      : "rounded-r-xl";

  const sheetStyle: React.CSSProperties = {
    ...(pageHeightPx ? { height: `${pageHeightPx}px` } : {}),
    ...(pageTheme
      ? {
          background: pageTheme.bgStyle,
          color: pageTheme.textColor,
          borderColor: pageTheme.borderColor,
        }
      : {}),
  };

  return (
    <div
      onClick={canTurn ? onTurnPage : undefined}
      title={
        canTurn
          ? side === "left"
            ? "Click to flip to previous page"
            : "Click to flip to next page"
          : undefined
      }
      style={sheetStyle}
      className={`relative flex flex-col justify-between overflow-hidden bg-surface px-4 py-4 sm:px-8 sm:py-7 lg:px-10 lg:py-8 ${
        pageHeightPx
          ? ""
          : isFullscreen
          ? "h-[calc(100vh-155px)]"
          : "min-h-[58vh] max-h-[75vh] lg:h-[620px] lg:max-h-none"
      } ${corners} ${spineShadow} ${
        canTurn ? "cursor-pointer select-none" : ""
      }`}
    >
      {pageTheme ? <PageThemeDecor theme={pageTheme} /> : null}

      {/* Running Header */}
      <div
        className="relative z-10 flex items-center justify-between border-b border-border/50 pb-2 text-[11px] uppercase tracking-widest text-ink-muted"
        style={
          pageTheme
            ? { borderColor: pageTheme.borderColor, color: pageTheme.mutedColor }
            : undefined
        }
      >
        <span className="truncate">
          {side === "left" ? bookTitle : `Chapter ${chapterPosition}: ${chapterTitle}`}
        </span>
        {page ? (
          <span className="shrink-0 pl-2">
            {page.wordCount} w
          </span>
        ) : null}
      </div>

      {/* Page Body */}
      <div className="relative z-10 my-3 flex-1 overflow-y-auto overflow-x-hidden pr-1 sm:my-4">
        {page ? (
          <div
            className={`break-words text-ink ${FONT_SIZE_STYLES[fontSize].textClass}`}
            style={{
              fontFamily,
              overflowWrap: "anywhere",
              ...(pageTheme ? { color: pageTheme.textColor } : {}),
            }}
          >
            {page.isChapterStart ? (
              <header
                className="mb-5 border-b border-border/70 pb-4"
                style={
                  pageTheme ? { borderColor: pageTheme.borderColor } : undefined
                }
              >
                <p
                  className="text-[11px] font-sans font-semibold uppercase tracking-[0.2em] text-accent"
                  style={pageTheme ? { color: pageTheme.accentColor } : undefined}
                >
                  Chapter {chapterPosition}
                </p>
                <h1
                  className="mt-1.5 text-2xl font-bold leading-tight text-ink sm:text-3xl"
                  style={pageTheme ? { color: pageTheme.textColor } : undefined}
                >
                  {chapterTitle}
                </h1>
              </header>
            ) : null}

            <div className="space-y-3.5">
              {page.blocks.map((block, idx) => {
                if (block.kind === "heading") {
                  return (
                    <h2
                      key={idx}
                      className="pt-2 font-serif text-xl font-semibold text-ink"
                      style={pageTheme ? { color: pageTheme.textColor } : undefined}
                    >
                      {block.text}
                    </h2>
                  );
                }
                if (block.kind === "blockquote") {
                  return (
                    <blockquote
                      key={idx}
                      className="border-l-2 border-accent pl-4 italic text-ink-muted"
                      style={
                        pageTheme
                          ? {
                              borderColor: pageTheme.accentColor,
                              color: pageTheme.mutedColor,
                            }
                          : undefined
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
          <div
            className="flex h-full flex-col items-center justify-center text-center text-ink-muted/70"
            style={pageTheme ? { color: pageTheme.mutedColor } : undefined}
          >
            <p className="font-serif text-sm italic">End of Chapter {chapterPosition}</p>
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
        <span>
          {side === "left" && page
            ? bookPageNumber
              ? `Page ${bookPageNumber}`
              : `Page ${page.pageNumber}`
            : ""}
        </span>
        <span className="text-[10px] opacity-75">
          {page
            ? pageTheme
              ? `${pageTheme.name} · ${page.pageNumber}/${totalChapterPages}`
              : `${page.pageNumber} / ${totalChapterPages}`
            : ""}
        </span>
        <span>
          {side === "right" && page
            ? bookPageNumber
              ? `Page ${bookPageNumber}`
              : `Page ${page.pageNumber}`
            : ""}
        </span>
      </div>
    </div>
  );
}

export function ReaderPage() {
  const { bookId = "", chapterNumber = "1" } = useParams<{
    bookId: string;
    chapterNumber: string;
  }>();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const parsedNum = Math.max(1, Number.parseInt(chapterNumber, 10) || 1);
  const [tocOpen, setTocOpen] = useState(false);
  const [fontSize, setFontSize] = useState<ReaderFontSize>(getInitialFontSize);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [mobilePageIndex, setMobilePageIndex] = useState(0);
  const [flipDir, setFlipDir] = useState<"next" | "prev" | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getInitialFlipSound);
  const [showAuthorThemes, setShowAuthorThemes] = useState(true);
  const flipTimerRef = useRef<number | null>(null);
  const readerRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(FLIP_SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // Ignore storage errors
    }
  }, [soundEnabled]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && readerRootRef.current) {
        await readerRootRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen API errors in unsupported environments
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, fontSize);
    } catch {
      // Ignore storage errors
    }
  }, [fontSize]);

  // Reset to page 1 when switching chapters
  useEffect(() => {
    setSpreadIndex(0);
    setMobilePageIndex(0);
    setFlipDir(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [parsedNum]);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
    };
  }, []);

  const detailQuery = useLibraryBookDetailQuery(bookId);
  const chapterQuery = useLibraryChapterQuery(bookId, parsedNum);

  const [readerFont, setReaderFont] = useState<string | null>(null);
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [readerLayout, setReaderLayout] = useState<string | null>(null);
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [excludedSuggestIds, setExcludedSuggestIds] = useState<string[]>([]);

  const suggestionsQuery = useBookSuggestionsQuery(
    { bookId, sentiment: "neutral", limit: 4, excludeIds: excludedSuggestIds },
    suggestOpen && Boolean(bookId)
  );

  useEffect(() => {
    if (
      suggestOpen &&
      !suggestionsQuery.isFetching &&
      suggestionsQuery.data &&
      suggestionsQuery.data.length === 0 &&
      excludedSuggestIds.length > 0
    ) {
      setExcludedSuggestIds([]);
    }
  }, [
    suggestOpen,
    suggestionsQuery.isFetching,
    suggestionsQuery.data,
    excludedSuggestIds.length,
  ]);

  const authorChoiceFont = chapterQuery.data?.font_family || "Lora";
  const activeFont = readerFont ?? authorChoiceFont;
  const authorChoiceLayout = chapterQuery.data?.book_size || DEFAULT_BOOK_SIZE;
  const activeLayout = readerLayout ?? authorChoiceLayout;
  const layoutMetrics = getReaderLayoutMetrics(activeLayout, isFullscreen);

  useEffect(() => {
    loadGoogleFonts([authorChoiceFont, activeFont]);
  }, [authorChoiceFont, activeFont]);

  const pages = useMemo(() => {
    if (!chapterQuery.data) return [];
    return paginateChapterContent(
      chapterQuery.data.content as TiptapJson,
      WORDS_PER_BOOK_PAGE
    );
  }, [chapterQuery.data]);

  const totalSpreads = Math.max(1, Math.ceil(pages.length / 2));

  const triggerFlip = useCallback(
    (dir: "next" | "prev", updateFn: () => void) => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
      if (soundEnabled) {
        playPageFlipSound();
      }
      setFlipDir(dir);
      flipTimerRef.current = window.setTimeout(() => {
        updateFn();
        setFlipDir(null);
      }, 360);
    },
    [soundEnabled]
  );

  const chaptersList = detailQuery.data?.chapters ?? [];
  const activeChIdx = chaptersList.findIndex((c) => c.position === parsedNum);
  const prevChapterItem = activeChIdx > 0 ? chaptersList[activeChIdx - 1] : null;
  const nextChapterItem =
    activeChIdx >= 0 && activeChIdx < chaptersList.length - 1
      ? chaptersList[activeChIdx + 1]
      : null;

  const handleNextSpread = useCallback(() => {
    if (spreadIndex < totalSpreads - 1) {
      triggerFlip("next", () => setSpreadIndex((s) => Math.min(totalSpreads - 1, s + 1)));
    } else if (nextChapterItem) {
      triggerFlip("next", () =>
        navigate(`/library/${bookId}/read/${nextChapterItem.position}`)
      );
    }
  }, [spreadIndex, totalSpreads, nextChapterItem, navigate, bookId, triggerFlip]);

  const handlePrevSpread = useCallback(() => {
    if (spreadIndex > 0) {
      triggerFlip("prev", () => setSpreadIndex((s) => Math.max(0, s - 1)));
    } else if (prevChapterItem) {
      triggerFlip("prev", () =>
        navigate(`/library/${bookId}/read/${prevChapterItem.position}`)
      );
    }
  }, [spreadIndex, prevChapterItem, navigate, bookId, triggerFlip]);

  const handleNextMobile = useCallback(() => {
    if (mobilePageIndex < pages.length - 1) {
      triggerFlip("next", () =>
        setMobilePageIndex((p) => Math.min(pages.length - 1, p + 1))
      );
    } else if (nextChapterItem) {
      triggerFlip("next", () =>
        navigate(`/library/${bookId}/read/${nextChapterItem.position}`)
      );
    }
  }, [mobilePageIndex, pages.length, nextChapterItem, navigate, bookId, triggerFlip]);

  const handlePrevMobile = useCallback(() => {
    if (mobilePageIndex > 0) {
      triggerFlip("prev", () => setMobilePageIndex((p) => Math.max(0, p - 1)));
    } else if (prevChapterItem) {
      triggerFlip("prev", () =>
        navigate(`/library/${bookId}/read/${prevChapterItem.position}`)
      );
    }
  }, [mobilePageIndex, prevChapterItem, navigate, bookId, triggerFlip]);

  // Keyboard arrow navigation (both 2-page desktop & 1-page mobile) + 'F' fullscreen shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tocOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const isDesktop = window.innerWidth >= 1024;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isDesktop) {
          handleNextSpread();
        } else {
          handleNextMobile();
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (isDesktop) {
          handlePrevSpread();
        } else {
          handlePrevMobile();
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    tocOpen,
    handleNextSpread,
    handlePrevSpread,
    handleNextMobile,
    handlePrevMobile,
    toggleFullscreen,
  ]);

  if (chapterQuery.isLoading || detailQuery.isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size="lg" label="Opening book..." />
      </div>
    );
  }

  if (chapterQuery.isError || !chapterQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Chapter not available"
          description={
            chapterQuery.isError
              ? getErrorMessage(chapterQuery.error)
              : "This chapter could not be found."
          }
          action={
            <Link to={`/library/${bookId}`}>
              <Button>Back to Book</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const chapter = chapterQuery.data;
  const chapters = detailQuery.data?.chapters ?? [];
  const currentIdx = chapters.findIndex((c) => c.position === chapter.position);
  const prevChapter = currentIdx > 0 ? chapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < chapters.length - 1
      ? chapters[currentIdx + 1]
      : null;

  const leftPage = pages[spreadIndex * 2] ?? null;
  const rightPage = pages[spreadIndex * 2 + 1] ?? null;
  const mobilePage = pages[mobilePageIndex] ?? null;

  const firstPageBudget = Math.max(120, Math.round(WORDS_PER_BOOK_PAGE * 0.72));
  const chapterPageCounts = chapters.map((ch) => {
    if (ch.position === chapter.position) {
      return pages.length;
    }
    if (ch.word_count <= firstPageBudget) {
      return 1;
    }
    return 1 + Math.ceil((ch.word_count - firstPageBudget) / WORDS_PER_BOOK_PAGE);
  });
  const bookPagesBeforeChapter =
    currentIdx > 0
      ? chapterPageCounts.slice(0, currentIdx).reduce((acc, n) => acc + n, 0)
      : 0;
  const totalBookPages =
    chapterPageCounts.reduce((acc, n) => acc + n, 0) || pages.length;
  const bookLeftNum = leftPage ? bookPagesBeforeChapter + leftPage.pageNumber : null;
  const bookRightNum = rightPage ? bookPagesBeforeChapter + rightPage.pageNumber : null;
  const mobileBookNum = mobilePage ? bookPagesBeforeChapter + mobilePage.pageNumber : null;
  const pageThemes = detailQuery.data?.page_themes ?? chapter.page_themes ?? [];
  const leftPageTheme = showAuthorThemes
    ? resolvePageThemeForPage(bookLeftNum, pageThemes)
    : null;
  const rightPageTheme = showAuthorThemes
    ? resolvePageThemeForPage(bookRightNum, pageThemes)
    : null;
  const mobilePageTheme = showAuthorThemes
    ? resolvePageThemeForPage(mobileBookNum, pageThemes)
    : null;

  return (
    <div
      ref={readerRootRef}
      className={`bg-bg ${
        isFullscreen
          ? "flex min-h-screen flex-col justify-between overflow-y-auto pb-4"
          : "min-h-[calc(100vh-57px)] pb-12"
      }`}
    >
      {/* Reader Controls Bar */}
      <div
        className={`sticky z-30 border-b border-border bg-surface/95 px-4 py-2.5 backdrop-blur sm:px-6 ${
          isFullscreen ? "top-0" : "top-[57px]"
        }`}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={`/library/${bookId}`}
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              ← Book
            </Link>
            <span className="truncate font-serif text-sm font-semibold text-ink">
              {chapter.book_title}
            </span>
            <span className="hidden text-xs text-ink-muted sm:inline">
              · {WORDS_PER_BOOK_PAGE} words/page
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setTocOpen(true)}
            >
              Contents
            </Button>

            <div
              role="group"
              aria-label="Font size"
              className="flex items-center rounded-lg border border-border bg-surface-muted p-0.5"
            >
              {(["sm", "md", "lg", "xl"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setFontSize(size)}
                  aria-pressed={fontSize === size}
                  title={`Font size: ${FONT_SIZE_STYLES[size].label}`}
                  className={`rounded px-2 py-1 text-xs font-medium uppercase transition-colors ${
                    fontSize === size
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFontPickerOpen(true)}
              title="Choose reading font"
              className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
            >
              Font:{" "}
              <span style={{ fontFamily: getFontCssFamily(activeFont) }}>
                {activeFont}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLayoutPickerOpen(true)}
              title="Switch book trim layout"
              className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
            >
              Layout: {activeLayout}
            </button>

            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              title="Suggest a new book based on this book and your preferences"
              className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
            >
              Suggest Book →
            </button>

            {pageThemes.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowAuthorThemes((prev) => !prev)}
                aria-pressed={showAuthorThemes}
                title="Toggle author's custom page themes"
                className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
              >
                {showAuthorThemes ? "🎨 Themes On" : "Themes Off"}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-pressed={soundEnabled}
              title="Toggle page flip sound"
              className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
            >
              {soundEnabled ? "Sound On" : "Sound Off"}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-border/60"
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-pressed={isFullscreen}
              title="Toggle Full Screen (F)"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                isFullscreen
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface-muted text-ink hover:bg-border/60"
              }`}
            >
              {isFullscreen ? "Exit Full Screen" : "Full Screen"}
            </button>
          </div>
        </div>
      </div>

      {/* 2-Page Book Spread (Desktop lg+) */}
      <div
        style={{ maxWidth: `${layoutMetrics.spreadMaxWidthPx}px` }}
        className={`mx-auto hidden w-full px-4 transition-all duration-300 lg:block sm:px-6 ${
          isFullscreen ? "mt-3 flex-1" : "mt-6"
        }`}
      >
        <div className="book-stage relative rounded-2xl border border-border bg-surface-muted p-2.5 shadow-2xl">
          {/* Decorative stacked page edges */}
          <div className="relative grid grid-cols-2 rounded-xl border border-border/80 bg-surface shadow-inner">
            {/* Side Page-Turn Buttons */}
            {spreadIndex > 0 || prevChapter ? (
              <button
                type="button"
                aria-label="Previous page or chapter"
                onClick={handlePrevSpread}
                className="absolute -left-4 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-lg font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent"
              >
                ‹
              </button>
            ) : null}
            {spreadIndex < totalSpreads - 1 || nextChapter ? (
              <button
                type="button"
                aria-label="Next page or chapter"
                onClick={handleNextSpread}
                className="absolute -right-4 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-lg font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent"
              >
                ›
              </button>
            ) : null}

            <BookPageSheet
              page={leftPage}
              side="left"
              bookTitle={chapter.book_title}
              chapterPosition={chapter.position}
              chapterTitle={chapter.title}
              totalChapterPages={pages.length}
              fontSize={fontSize}
              fontFamily={getFontCssFamily(activeFont)}
              pageHeightPx={layoutMetrics.pageHeightPx}
              isFullscreen={isFullscreen}
              canTurn={spreadIndex > 0 || Boolean(prevChapter)}
              onTurnPage={handlePrevSpread}
              pageTheme={leftPageTheme}
              bookPageNumber={bookLeftNum}
            />

            <BookPageSheet
              page={rightPage}
              side="right"
              bookTitle={chapter.book_title}
              chapterPosition={chapter.position}
              chapterTitle={chapter.title}
              totalChapterPages={pages.length}
              fontSize={fontSize}
              fontFamily={getFontCssFamily(activeFont)}
              pageHeightPx={layoutMetrics.pageHeightPx}
              isFullscreen={isFullscreen}
              canTurn={spreadIndex < totalSpreads - 1 || Boolean(nextChapter)}
              onTurnPage={handleNextSpread}
              pageTheme={rightPageTheme}
              bookPageNumber={bookRightNum}
            />

            {/* Center Spine Crease */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border/90" />

            {/* Animated Flipping Leaf Overlay */}
            {flipDir === "next" ? (
              <div className="book-leaf-flip-next pointer-events-none absolute inset-y-0 right-0 z-20 w-1/2 rounded-r-xl border border-border bg-surface/95 shadow-2xl" />
            ) : null}
            {flipDir === "prev" ? (
              <div className="book-leaf-flip-prev pointer-events-none absolute inset-y-0 left-0 z-20 w-1/2 rounded-l-xl border border-border bg-surface/95 shadow-2xl" />
            ) : null}
          </div>
        </div>

        {/* Spread & Chapter Navigation Bar */}
        <div className="mt-5 flex items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {prevChapter ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  navigate(`/library/${bookId}/read/${prevChapter.position}`)
                }
              >
                ← Ch. {prevChapter.position}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              disabled={spreadIndex === 0}
              onClick={handlePrevSpread}
            >
              ← Previous Pages
            </Button>
          </div>

          <p className="text-center text-xs font-medium text-ink-muted">
            Ch. {chapter.position} (Pages {leftPage ? leftPage.pageNumber : "-"}
            {rightPage ? `–${rightPage.pageNumber}` : ""} of {pages.length}) ·{" "}
            <strong className="text-ink">
              Book Page {bookLeftNum ?? "-"}
              {bookRightNum ? `–${bookRightNum}` : ""} of {totalBookPages}
            </strong>{" "}
            · Use ← / → keys or click page
          </p>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {spreadIndex < totalSpreads - 1 ? (
              <Button onClick={handleNextSpread}>Flip Next Pages →</Button>
            ) : nextChapter ? (
              <Button
                onClick={() =>
                  navigate(`/library/${bookId}/read/${nextChapter.position}`)
                }
              >
                Next: Ch. {nextChapter.position}. {nextChapter.title} →
              </Button>
            ) : (
              <Link to={`/library/${bookId}`}>
                <Button variant="secondary">Finish & Review →</Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Single-Page Book View (Mobile / Tablet < lg) */}
      <div className="mx-auto mt-4 w-full max-w-xl px-3 sm:mt-5 sm:px-4 lg:hidden">
        <div className="book-stage relative overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
          {mobilePageIndex > 0 || prevChapter ? (
            <button
              type="button"
              aria-label="Previous page or chapter"
              onClick={handlePrevMobile}
              className="absolute left-1.5 top-1/2 z-30 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/90 text-base font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent"
            >
              ‹
            </button>
          ) : null}
          {mobilePageIndex < pages.length - 1 || nextChapter ? (
            <button
              type="button"
              aria-label="Next page or chapter"
              onClick={handleNextMobile}
              className="absolute right-1.5 top-1/2 z-30 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/90 text-base font-semibold text-ink shadow-md transition hover:border-accent hover:text-accent"
            >
              ›
            </button>
          ) : null}
          <BookPageSheet
            page={mobilePage}
            side="right"
            bookTitle={chapter.book_title}
            chapterPosition={chapter.position}
            chapterTitle={chapter.title}
            totalChapterPages={pages.length}
            fontSize={fontSize}
            fontFamily={getFontCssFamily(activeFont)}
            pageTheme={mobilePageTheme}
            bookPageNumber={mobileBookNum}
          />
          {flipDir === "next" ? (
            <div className="book-leaf-flip-next pointer-events-none absolute inset-0 z-20 rounded-xl border border-border bg-surface/95 shadow-2xl" />
          ) : null}
          {flipDir === "prev" ? (
            <div className="book-leaf-flip-prev pointer-events-none absolute inset-0 z-20 rounded-xl border border-border bg-surface/95 shadow-2xl" />
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pb-4">
          <Button
            size="sm"
            variant="secondary"
            disabled={mobilePageIndex === 0}
            onClick={handlePrevMobile}
          >
            ← Prev
          </Button>
          <span className="text-center text-xs text-ink-muted">
            Page {mobilePageIndex + 1} of {pages.length}
            {mobileBookNum ? ` · Book ${mobileBookNum}/${totalBookPages}` : ""}
          </span>
          {mobilePageIndex < pages.length - 1 ? (
            <Button size="sm" onClick={handleNextMobile}>
              Next →
            </Button>
          ) : nextChapter ? (
            <Button
              size="sm"
              onClick={() =>
                navigate(`/library/${bookId}/read/${nextChapter.position}`)
              }
            >
              Ch. {nextChapter.position} →
            </Button>
          ) : (
            <Link to={`/library/${bookId}`}>
              <Button size="sm" variant="secondary">
                Finish →
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Table of Contents Drawer */}
      {tocOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Table of contents"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setTocOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-l border-border bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="font-serif text-base font-semibold text-ink">
                Table of Contents
              </h2>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                className="rounded px-2 py-1 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                Close
              </button>
            </div>
            <ul className="flex-1 space-y-1 overflow-y-auto p-3">
              {chapters.map((ch) => {
                const isCurrent = ch.position === chapter.position;
                return (
                  <li key={ch.position}>
                    <button
                      type="button"
                      onClick={() => {
                        setTocOpen(false);
                        navigate(`/library/${bookId}/read/${ch.position}`);
                      }}
                      className={`w-full rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                        isCurrent
                          ? "bg-accent/10 font-semibold text-accent"
                          : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                      }`}
                    >
                      {ch.position}. {ch.title}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      ) : null}

      <FontPickerModal
        open={fontPickerOpen}
        selectedFont={activeFont}
        authorChoiceFont={authorChoiceFont}
        title="Reader Font"
        onSelect={(fontName) => setReaderFont(fontName)}
        onClose={() => setFontPickerOpen(false)}
      />

      <BookLayoutModal
        open={layoutPickerOpen}
        selectedSize={activeLayout}
        authorChoiceSize={authorChoiceLayout}
        onSelect={(sizeId) => setReaderLayout(sizeId)}
        onClose={() => setLayoutPickerOpen(false)}
      />

      {suggestOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSuggestOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-accent">
                  AI Book Recommendations
                </p>
                <h2 className="mt-1 font-serif text-xl font-semibold text-ink">
                  Suggested Next Reads
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Based on {chapter.book_title}&apos;s genre &amp; tags and your profile preferences.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={suggestionsQuery.isFetching}
                  onClick={() => {
                    const currentIds = (suggestionsQuery.data ?? []).map(
                      (r) => r.book.id
                    );
                    if (currentIds.length > 0) {
                      setExcludedSuggestIds((prev) =>
                        Array.from(new Set([...prev, ...currentIds]))
                      );
                    } else {
                      void suggestionsQuery.refetch();
                    }
                  }}
                  className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink hover:bg-border/60 disabled:opacity-50"
                >
                  {suggestionsQuery.isFetching ? "Refreshing..." : "Refresh ↻"}
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestOpen(false)}
                  className="rounded-lg px-2 py-1 text-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="mt-5">
              {suggestionsQuery.isLoading ? (
                <div className="flex justify-center py-8">
                  <Spinner label="Finding AI book suggestions..." />
                </div>
              ) : suggestionsQuery.isError ? (
                <EmptyState
                  title="Could not load suggestions"
                  description={getErrorMessage(suggestionsQuery.error)}
                />
              ) : !suggestionsQuery.data || suggestionsQuery.data.length === 0 ? (
                <EmptyState
                  title="No other books found yet"
                  description="Check back soon as more books are published in the library."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {suggestionsQuery.data.map((rec) => (
                    <button
                      key={rec.book.id}
                      type="button"
                      onClick={() => {
                        setSuggestOpen(false);
                        if (document.fullscreenElement) {
                          void document.exitFullscreen();
                        }
                        navigate(`/library/${rec.book.id}`);
                      }}
                      className="flex flex-col justify-between rounded-xl border border-border bg-bg p-4 text-left transition-colors hover:border-accent"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span className="font-medium text-accent">
                            {rec.book.genre || "General"}
                          </span>
                          <span>
                            {rec.book.average_rating !== null &&
                            rec.book.average_rating !== undefined
                              ? `★ ${rec.book.average_rating.toFixed(1)}`
                              : "New"}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-serif text-base font-semibold text-ink">
                          {rec.book.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          By {rec.book.author_name}
                        </p>
                        {(rec.book.tags ?? []).length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(rec.book.tags ?? []).slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] text-ink-muted"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <p className="mt-2 text-xs text-ink-muted">{rec.reason}</p>
                      </div>
                      <span className="mt-3 text-xs font-medium text-accent">
                        Open book →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
