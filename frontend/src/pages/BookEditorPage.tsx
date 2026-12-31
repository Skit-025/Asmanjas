import type { Editor } from "@tiptap/react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  AI_MAX_INPUT_CHARS,
  useAiGrammarMutation,
  useAiHindiEnhanceMutation,
  useAiHindiTranslateMutation,
  useAiImproveMutation,
} from "../api/ai";
import {
  uploadBookCoverApi,
  useBookQuery,
  useDeleteBookMutation,
  useUpdateBookMutation,
} from "../api/books";
import { useRenameChapterMutation } from "../api/chapters";
import {
  disableBookListeningApi,
  getAudiobookBgMusicUrl,
  getAudiobookByBookApi,
  getVoiceChoiceOwnerLabel,
  getVoiceLabel,
  previewAudiobookNarrationApi,
  setBookListeningApi,
  SPEECHIFY_HINDI_VOICE_OPTIONS,
} from "../api/audiobooks";
import { apiClient, getErrorMessage } from "../api/client";
import {
  uploadPersonalMusicApi,
  usePersonalMusicLibraryQuery,
} from "../api/music";
import {
  deleteTranslationJobApi,
  listTranslationJobsApi,
  pauseTranslationJobApi,
  resumeTranslationJobApi,
  startTranslationJobApi,
  type TranslationJobOut,
  useSubmitBookMutation,
  useSubmitCoverChangeMutation,
  useSubmitThemeChangeMutation,
} from "../api/publishing";
import { VoiceSelectorPanel } from "../components/audiobooks/VoiceSelectorPanel";
import { AiToggle } from "../components/common/AiToggle";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { EmptyState } from "../components/common/EmptyState";
import { FontPickerModal } from "../components/common/FontPickerModal";
import { Modal } from "../components/common/Modal";
import { PageThemesModal } from "../components/common/PageThemesModal";
import { Spinner } from "../components/common/Spinner";
import { StatusBadge } from "../components/common/StatusBadge";
import { AiSuggestionPanel } from "../components/editor/AiSuggestionPanel";
import { ChapterSidebar } from "../components/editor/ChapterSidebar";
import { DictationButton } from "../components/editor/DictationButton";
import { EditorToolbar } from "../components/editor/EditorToolbar";
import { LiveTranslationWriter } from "../components/editor/LiveTranslationWriter";
import { TiptapEditor } from "../components/editor/TiptapEditor";
import { TranscriptReview } from "../components/editor/TranscriptReview";
import { useAuth } from "../context/AuthContext";
import { getFontCssFamily, loadGoogleFonts } from "../data/fonts";
import { COVER_HEIGHT, COVER_WIDTH, resizeImageToFixedCover } from "../utils/coverImage";
import { estimateChapterPageRanges } from "../utils/paginateChapter";
import { useToast } from "../context/ToastContext";
import { AutosaveStatus, TiptapJson, useAutosave } from "../hooks/useAutosave";
import { useDictation } from "../hooks/useDictation";

const SAVE_STATUS_LABELS: Record<AutosaveStatus, { text: string; className: string }> = {
  saved: { text: "Saved", className: "text-ink-muted" },
  dirty: { text: "Unsaved...", className: "text-ink-muted" },
  saving: { text: "Saving...", className: "text-accent" },
  offline: { text: "Offline, retrying...", className: "text-warning" },
  error: { text: "Save error", className: "text-danger" },
};

export function BookEditorPage() {
  const { bookId = "", chapterId } = useParams<{
    bookId: string;
    chapterId?: string;
  }>();
  const navigate = useNavigate();
  const { aiEnabled } = useAuth();
  const { showToast } = useToast();

  const bookQuery = useBookQuery(bookId);
  const updateBook = useUpdateBookMutation(bookId);
  const renameChapter = useRenameChapterMutation(bookId);
  const deleteBook = useDeleteBookMutation();
  const submitBook = useSubmitBookMutation(bookId);
  const submitThemeChange = useSubmitThemeChangeMutation(bookId);
  const submitCoverChange = useSubmitCoverChangeMutation(bookId);
  const grammarMutation = useAiGrammarMutation();
  const improveMutation = useAiImproveMutation();
  const hindiTranslateMutation = useAiHindiTranslateMutation();
  const hindiEnhanceMutation = useAiHindiEnhanceMutation();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [pageThemesOpen, setPageThemesOpen] = useState(false);
  const [editingBookTitle, setEditingBookTitle] = useState(false);
  const [bookTitleDraft, setBookTitleDraft] = useState("");
  const [editingChapterTitle, setEditingChapterTitle] = useState(false);
  const [chapterTitleDraft, setChapterTitleDraft] = useState("");
  const [deleteBookConfirmOpen, setDeleteBookConfirmOpen] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [editorInstance, setEditorInstance] = useState<Editor | null>(null);
  const [liveWordCount, setLiveWordCount] = useState(0);

  const [bubblePos, setBubblePos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [aiSession, setAiSession] = useState<{
    mode: "grammar" | "improve" | "hindi_translate" | "hindi_enhance";
    from: number;
    to: number;
    original: string;
    suggestion: string | null;
    error: unknown;
    documentChanged: boolean;
  } | null>(null);

  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [newCoverUrlDraft, setNewCoverUrlDraft] = useState("");
  const [newCoverUploading, setNewCoverUploading] = useState(false);

  const [submitGenre, setSubmitGenre] = useState("");
  const [submitDescription, setSubmitDescription] = useState("");
  const [submitCoverUrl, setSubmitCoverUrl] = useState("");
  const [submitAuthorNote, setSubmitAuthorNote] = useState("");
  const [audiobookEnabled, setAudiobookEnabled] = useState(false);
  const [audiobookVoiceId, setAudiobookVoiceId] = useState("female_narrator");
  const [audiobookCloneMode, setAudiobookCloneMode] = useState(false);
  const [audiobookRefAudio, setAudiobookRefAudio] = useState<File | Blob | null>(
    null
  );
  const [audiobookRefText, setAudiobookRefText] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [listeningManageOpen, setListeningManageOpen] = useState(false);
  const [listeningHasAudio, setListeningHasAudio] = useState(false);
  const [listeningChoiceBy, setListeningChoiceBy] = useState<string>("author");
  const [savingListening, setSavingListening] = useState(false);

  const [bgMusicTrackId, setBgMusicTrackId] = useState<string | null>(null);
  const [bgMusicSource, setBgMusicSource] = useState<string>("user");
  const [bgMusicTitle, setBgMusicTitle] = useState<string>("");
  const [bgMusicVolume, setBgMusicVolume] = useState<number>(0.25);
  const [bgMusicUploading, setBgMusicUploading] = useState(false);
  const [bgPreviewPlaying, setBgPreviewPlaying] = useState(false);
  const bgPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [bgLocalPreviewUrl, setBgLocalPreviewUrl] = useState<string | null>(null);

  const personalMusicQuery = usePersonalMusicLibraryQuery({
    page: 1,
    pageSize: 50,
  });
  const myMusicTracks = personalMusicQuery.data?.items ?? [];

  const handleBgMusicFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setBgMusicUploading(true);
    const cleanTitle = file.name.replace(/\.[^.]+$/, "");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", cleanTitle);
    fd.append("rights_confirmed", "true");
    try {
      const track = await uploadPersonalMusicApi(fd);
      setBgMusicTrackId(track.id);
      setBgMusicSource("user");
      setBgMusicTitle(track.title);
      if (bgLocalPreviewUrl) URL.revokeObjectURL(bgLocalPreviewUrl);
      setBgLocalPreviewUrl(URL.createObjectURL(file));
      void personalMusicQuery.refetch();
      showToast(`Uploaded "${track.title}" for background music.`, "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setBgMusicUploading(false);
    }
  };

  const { user } = useAuth();
  const [planCode, setPlanCode] = useState<string>("free");
  const canUseTranslationPro =
    user?.role === "admin" || planCode === "pro" || planCode === "studio";

  const [translationMode, setTranslationMode] = useState<
    "original_only" | "translated_only" | "both"
  >("original_only");
  const [publishFormatMode, setPublishFormatMode] = useState<
    "book_and_audio" | "book_only" | "audiobook_only"
  >("book_only");
  const [audiobookVersionScope, setAudiobookVersionScope] = useState<
    "original" | "translated" | "both"
  >("both");
  const [hindiAudioEnabled, setHindiAudioEnabled] = useState(false);
  const [hindiVoiceId, setHindiVoiceId] = useState<"mihika" | "kathan">("mihika");
  const [startingTranslation, setStartingTranslation] = useState(false);
  const [translationJobs, setTranslationJobs] = useState<TranslationJobOut[]>([]);
  const [jobActionBusy, setJobActionBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiClient
      .get<{ plan: { code: string } }>("/subscriptions/me")
      .then((res) => {
        if (!cancelled && res.data?.plan?.code) {
          setPlanCode(res.data.plan.code);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    const loadJobs = async () => {
      try {
        const list = await listTranslationJobsApi(bookId);
        if (!cancelled) {
          setTranslationJobs(list);
          if (list.some((j) => j.status === "running")) {
            void bookQuery.refetch();
          }
        }
      } catch {
        // Ignore
      }
    };
    void loadJobs();
    const timer = window.setInterval(() => {
      void loadJobs();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [bookId]);

  // Auto-retry affected or paused translations within 5 seconds (Admin & Asmanjas Pro+ only)
  useEffect(() => {
    if (!canUseTranslationPro) return;
    const retryableJobs = translationJobs.filter(
      (j) => j.status === "paused" || j.status === "failed"
    );
    if (retryableJobs.length === 0) return;

    const timers = retryableJobs.map((job) =>
      window.setTimeout(() => {
        void resumeTranslationJobApi(job.id)
          .then((updated) => {
            setTranslationJobs((prev) =>
              prev.map((j) => (j.id === updated.id ? updated : j))
            );
          })
          .catch(() => {
            // Next poll / retry cycle will try again
          });
      }, 5000)
    );

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [canUseTranslationPro, translationJobs]);

  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    void getAudiobookByBookApi(bookId).then((ab) => {
      if (!cancelled && ab) {
        setListeningHasAudio(true);
        setListeningChoiceBy(ab.voice_choice_by || "author");
        setAudiobookEnabled(true);
        setAudiobookVoiceId(ab.voice_id || "female_narrator");
        setBgMusicTrackId(ab.bg_music_track_id ?? null);
        setBgMusicSource(ab.bg_music_source || "user");
        setBgMusicTitle(ab.bg_music_title || "");
        setBgMusicVolume(
          typeof ab.bg_music_volume === "number" ? ab.bg_music_volume : 0.25
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bookId]);
  const [coverUploading, setCoverUploading] = useState(false);

  const book = bookQuery.data;
  const bookFont = book?.font_family || "Lora";
  const chapters = book?.chapters ?? [];
  const isLocked =
    book?.status === "pending_review" || book?.status === "published";

  useEffect(() => {
    loadGoogleFonts([bookFont]);
  }, [bookFont]);

  const activeChapter = chapters.find((ch) => ch.id === chapterId) ?? null;
  const runningTranslationJob =
    translationJobs.find((j) => j.status === "running") ?? null;
  const isViewingTranslatedBook = Boolean(
    runningTranslationJob?.translated_book_id &&
      bookId === runningTranslationJob.translated_book_id
  );
  const translatingChapterMatch = runningTranslationJob?.stage?.match(
    /Translating chapter (\d+)/i
  );
  const translatingChapterNumber = translatingChapterMatch
    ? Number(translatingChapterMatch[1])
    : null;
  const activeChapterIndex = activeChapter
    ? chapters.findIndex((c) => c.id === activeChapter.id)
    : -1;
  const isActiveChapterTranslating = Boolean(
    isViewingTranslatedBook &&
      translatingChapterNumber !== null &&
      activeChapter &&
      activeChapterIndex + 1 === translatingChapterNumber
  );

  const {
    status: autosaveStatus,
    errorMessage: autosaveError,
    scheduleSave,
    flushNow,
  } = useAutosave({
    bookId,
    chapterId: activeChapter?.id,
    isLocked,
  });

  const dictation = useDictation();
  const streamedLengthRef = useRef<number>(0);
  const dictatedStartRef = useRef<number | null>(null);
  const interimRangeRef = useRef<{ from: number; to: number } | null>(null);
  const aiPanelRef = useRef<HTMLDivElement | null>(null);

  // Type spoken words live onto the editor page one by one (both AI ON & OFF);
  // when AI mode is ON, Stop triggers grammar upgrade on the printed text.
  useEffect(() => {
    if (!editorInstance || isLocked) {
      return;
    }
    const maxPos = Math.max(1, editorInstance.state.doc.content.size - 1);
    const getRange = () => {
      if (!interimRangeRef.current) {
        const pos = Math.min(editorInstance.state.selection.to, maxPos);
        interimRangeRef.current = { from: pos, to: pos };
        if (dictatedStartRef.current === null) {
          dictatedStartRef.current = pos;
        }
      }
      const from = Math.min(interimRangeRef.current.from, maxPos);
      const to = Math.min(Math.max(from, interimRangeRef.current.to), maxPos);
      return { from, to };
    };

    const committed = dictation.committedTranscript;
    if (committed.length > streamedLengthRef.current) {
      const delta = committed.slice(streamedLengthRef.current).trim();
      streamedLengthRef.current = committed.length;
      if (delta) {
        const { from, to } = getRange();
        const text = `${delta} `;
        editorInstance
          .chain()
          .focus()
          .insertContentAt({ from, to }, text)
          .run();
        const nextPos = from + text.length;
        interimRangeRef.current = { from: nextPos, to: nextPos };
      }
      return;
    }

    if (dictation.status === "listening") {
      const interim = dictation.interimTranscript.trim();
      const { from, to } = getRange();
      const text = interim ? `${interim} ` : "";
      if (from === to && !text) {
        return;
      }
      editorInstance
        .chain()
        .focus()
        .insertContentAt({ from, to }, text)
        .run();
      interimRangeRef.current = { from, to: from + text.length };
    }
  }, [
    dictation.status,
    dictation.committedTranscript,
    dictation.interimTranscript,
    editorInstance,
    isLocked,
  ]);

  useEffect(() => {
    if (book) {
      setTitle(book.title);
      setGenre(book.genre);
      setDescription(book.description);
    }
  }, [book]);

  // Keep active chapter in the URL when chapters exist
  useEffect(() => {
    if (!book || chapters.length === 0) {
      return;
    }
    const found = chapterId && chapters.some((ch) => ch.id === chapterId);
    if (!found) {
      navigate(`/books/${book.id}/edit/${chapters[0].id}`, { replace: true });
    }
  }, [book, chapters, chapterId, navigate]);

  // Track text selection for the floating AI bubble menu
  useEffect(() => {
    if (!editorInstance || isLocked) {
      setBubblePos(null);
      return;
    }

    const updateSelection = () => {
      const { from, to, empty } = editorInstance.state.selection;
      if (empty) {
        setBubblePos(null);
        return;
      }
      const selected = editorInstance.state.doc.textBetween(from, to, "\n").trim();
      if (!selected) {
        setBubblePos(null);
        return;
      }
      const coords = editorInstance.view.coordsAtPos(from);
      setBubblePos({
        top: Math.max(64, coords.top - 44),
        left: Math.max(16, Math.min(window.innerWidth - 220, coords.left)),
      });
    };

    const handleDocUpdate = () => {
      setAiSession((prev) => {
        if (!prev) {
          return null;
        }
        const docSize = editorInstance.state.doc.content.size;
        const currentSlice =
          prev.to <= docSize
            ? editorInstance.state.doc.textBetween(prev.from, prev.to, "\n")
            : "";
        return {
          ...prev,
          documentChanged: currentSlice !== prev.original,
        };
      });
    };

    editorInstance.on("selectionUpdate", updateSelection);
    editorInstance.on("update", handleDocUpdate);
    return () => {
      editorInstance.off("selectionUpdate", updateSelection);
      editorInstance.off("update", handleDocUpdate);
    };
  }, [editorInstance, isLocked]);

  if (bookQuery.isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size="lg" label="Loading book studio..." />
      </div>
    );
  }

  if (bookQuery.isError || !book) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not open book"
          description={
            bookQuery.isError
              ? getErrorMessage(bookQuery.error)
              : "This book was not found."
          }
          action={
            <Link to="/dashboard">
              <Button>Back to Studio</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const handleSelectChapter = async (nextChapterId: string) => {
    if (nextChapterId === activeChapter?.id) {
      return;
    }
    setAiSession(null);
    setBubblePos(null);
    await flushNow();
    navigate(`/books/${book.id}/edit/${nextChapterId}`);
  };

  const getAiTargetRange = (): {
    from: number;
    to: number;
    text: string;
  } | null => {
    if (!editorInstance) {
      return null;
    }
    const { from, to, empty, $from } = editorInstance.state.selection;
    if (!empty) {
      const text = editorInstance.state.doc.textBetween(from, to, "\n");
      if (text.trim()) {
        return { from, to, text };
      }
    }
    // Fallback: current paragraph if cursor is inside one
    const parent = $from.parent;
    if (parent.isTextblock && parent.textContent.trim()) {
      const paraFrom = $from.start();
      const paraTo = $from.end();
      const text = editorInstance.state.doc.textBetween(paraFrom, paraTo, "\n");
      return { from: paraFrom, to: paraTo, text };
    }
    // Fallback: whole document text if cursor is outside a non-empty paragraph
    const fullSize = editorInstance.state.doc.content.size;
    if (fullSize > 2) {
      const docFrom = 1;
      const docTo = Math.max(1, fullSize - 1);
      const fullText = editorInstance.state.doc.textBetween(docFrom, docTo, "\n");
      if (fullText.trim()) {
        return { from: docFrom, to: docTo, text: fullText };
      }
    }
    return null;
  };

  const runAiRequest = (
    mode: "grammar" | "improve" | "hindi_translate" | "hindi_enhance",
    target: { from: number; to: number; text: string }
  ) => {
    if (!aiEnabled) {
      showToast("AI assistance is disabled in your settings.", "warning");
      return;
    }
    if (
      (mode === "hindi_translate" || mode === "hindi_enhance") &&
      !canUseTranslationPro
    ) {
      showToast(
        "Convert to Hindi and Enhance Hindi require Asmanjas Pro (or higher) or Admin access.",
        "warning"
      );
      return;
    }
    if (target.text.length > AI_MAX_INPUT_CHARS) {
      showToast(
        `Selection exceeds the ${AI_MAX_INPUT_CHARS.toLocaleString()}-character AI limit.`,
        "warning"
      );
      return;
    }

    setBubblePos(null);
    setAiSession({
      mode,
      from: target.from,
      to: target.to,
      original: target.text,
      suggestion: null,
      error: null,
      documentChanged: false,
    });
    window.requestAnimationFrame(() => {
      aiPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    const mutation =
      mode === "grammar"
        ? grammarMutation
        : mode === "hindi_translate"
        ? hindiTranslateMutation
        : mode === "hindi_enhance"
        ? hindiEnhanceMutation
        : improveMutation;
    mutation.mutate(
      { text: target.text },
      {
        onSuccess: (res) => {
          setAiSession((prev) =>
            prev
              ? { ...prev, suggestion: res.suggestion, error: null }
              : null
          );
        },
        onError: (err) => {
          setAiSession((prev) =>
            prev ? { ...prev, error: err, suggestion: null } : null
          );
        },
      }
    );
  };

  const handleAiAction = (
    mode: "grammar" | "improve" | "hindi_translate" | "hindi_enhance"
  ) => {
    const target = getAiTargetRange();
    if (!target) {
      showToast("Select text or place your cursor inside a paragraph.", "info");
      return;
    }
    runAiRequest(mode, target);
  };

  const handleAcceptAiSuggestion = (suggestion: string) => {
    if (!editorInstance || !aiSession) {
      return;
    }
    const docSize = editorInstance.state.doc.content.size;
    const currentSlice =
      aiSession.to <= docSize
        ? editorInstance.state.doc.textBetween(
            aiSession.from,
            aiSession.to,
            "\n"
          )
        : "";
    if (currentSlice !== aiSession.original) {
      setAiSession({ ...aiSession, documentChanged: true });
      return;
    }

    // Single ProseMirror transaction so Ctrl+Z undoes the entire replacement at once
    editorInstance
      .chain()
      .focus()
      .insertContentAt({ from: aiSession.from, to: aiSession.to }, suggestion)
      .run();
    setAiSession(null);
    showToast("Suggestion applied.", "success");
  };

  const saveLabel = isLocked
    ? { text: "Read-only", className: "text-ink-muted" }
    : SAVE_STATUS_LABELS[autosaveStatus];

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      showToast("Book title cannot be empty.", "error");
      return;
    }
    updateBook.mutate(
      {
        title: trimmed,
        genre: genre.trim(),
        description: description.trim(),
      },
      {
        onSuccess: () => {
          setSettingsOpen(false);
          showToast("Book details updated.", "success");
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  const handleDeleteBook = () => {
    deleteBook.mutate(book.id, {
      onSuccess: () => {
        setDeleteBookConfirmOpen(false);
        showToast("Book deleted.", "info");
        navigate("/dashboard", { replace: true });
      },
      onError: (err) => {
        showToast(getErrorMessage(err), "error");
      },
    });
  };

  const handleRequestSubmit = async () => {
    const hasContent = chapters.some((ch) => {
      if (ch.word_count > 0) {
        return true;
      }
      const nodes = (ch.content as { content?: unknown[] } | null)?.content;
      return Array.isArray(nodes) && nodes.length > 0;
    });
    if (!hasContent) {
      showToast(
        "Write content in at least one chapter before submitting for review.",
        "warning"
      );
      return;
    }

    const isRejectedHindiVersion =
      (book?.language === "hi" || Boolean(book?.source_book_id)) &&
      book?.status === "rejected";
    if (isRejectedHindiVersion) {
      await flushNow();
      submitBook.mutate(
        {},
        {
          onSuccess: () => {
            showToast(
              "Revised Hindi version submitted directly to admin with original book settings.",
              "success"
            );
          },
          onError: (err) => {
            showToast(getErrorMessage(err), "error");
          },
        }
      );
      return;
    }

    const missingMeta: string[] = [];
    if (!book.title.trim()) {
      missingMeta.push("title");
    }
    if (!book.description.trim()) {
      missingMeta.push("description");
    }
    if (!book.genre.trim()) {
      missingMeta.push("genre");
    }
    if (missingMeta.length > 0) {
      showToast(
        `Please add ${missingMeta.join(", ")} in Book settings before submitting.`,
        "warning"
      );
      setSettingsOpen(true);
      return;
    }

    setSubmitGenre(book?.genre ?? "");
    setSubmitDescription(book?.description ?? "");
    setSubmitCoverUrl(book?.cover_url ?? "");
    setSubmitAuthorNote("");
    setSubmitConfirmOpen(true);
  };

  const toggleBgPreviewLoop = () => {
    const el = bgPreviewAudioRef.current;
    if (!el || !bgMusicTrackId) return;
    if (bgPreviewPlaying) {
      el.pause();
      return;
    }
    const matched = myMusicTracks.find((t) => t.id === bgMusicTrackId);
    const src = bgLocalPreviewUrl || matched?.stream_url || getAudiobookBgMusicUrl(bookId);
    if (el.src !== src) {
      el.src = src;
    }
    el.volume = bgMusicVolume;
    void el.play().catch(() => {});
  };

  const startBgForNarrationPreview = () => {
    const el = bgPreviewAudioRef.current;
    if (!el || !bgMusicTrackId) return;
    const matched = myMusicTracks.find((t) => t.id === bgMusicTrackId);
    const src = bgLocalPreviewUrl || matched?.stream_url || getAudiobookBgMusicUrl(bookId);
    if (el.src !== src) {
      el.src = src;
    }
    el.volume = bgMusicVolume;
    void el.play().catch(() => {});
  };

  const stopBgForNarrationPreview = () => {
    const el = bgPreviewAudioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
  };

  const handleCoverFileChange = async (file: File | null) => {
    if (!file) return;
    setCoverUploading(true);
    try {
      const { blob } = await resizeImageToFixedCover(file, COVER_WIDTH, COVER_HEIGHT);
      const uploaded = await uploadBookCoverApi(blob);
      setSubmitCoverUrl(uploaded.cover_url);
      showToast(
        `Cover adjusted to ${COVER_WIDTH}×${COVER_HEIGHT} px and uploaded.`,
        "success"
      );
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setCoverUploading(false);
    }
  };

  const handlePreviewNarration = async () => {
    if (audiobookCloneMode && (!audiobookRefAudio || !audiobookRefText.trim())) {
      showToast(
        "Please record/upload your 10s voice clip and enter its exact transcript.",
        "warning"
      );
      return;
    }
    const sampleSource =
      editorInstance?.getText().trim() ||
      `Welcome to ${book?.title || "Asmanjas"}. This is a preview of your audiobook narration.`;
    const sampleText = sampleSource.slice(0, 320);
    setPreviewLoading(true);
    try {
      const blob = await previewAudiobookNarrationApi({
        text: sampleText,
        voiceId: audiobookVoiceId,
        language: "en",
        refAudio: audiobookCloneMode ? audiobookRefAudio : null,
        refText: audiobookCloneMode ? audiobookRefText : "",
      });
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      setPreviewAudioUrl(URL.createObjectURL(blob));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    stopBgForNarrationPreview();
    await flushNow();
    try {
      await updateBook.mutateAsync({
        genre: submitGenre.trim(),
        description: submitDescription.trim(),
        cover_url: submitCoverUrl.trim(),
      });
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      return;
    }

    const wantsTranslation =
      canUseTranslationPro &&
      (translationMode === "translated_only" || translationMode === "both");
    const includeBook = publishFormatMode !== "audiobook_only";
    const audioAllowed = publishFormatMode !== "book_only";

    if (wantsTranslation && bookId) {
      let scope: "none" | "original" | "translated" | "both" = "none";
      if (audioAllowed) {
        if (translationMode === "translated_only") {
          scope = hindiAudioEnabled ? "translated" : "none";
        } else {
          const origOn =
            audiobookEnabled &&
            (audiobookVersionScope === "original" ||
              audiobookVersionScope === "both");
          const hiOn =
            hindiAudioEnabled &&
            (audiobookVersionScope === "translated" ||
              audiobookVersionScope === "both");
          scope =
            origOn && hiOn
              ? "both"
              : origOn
              ? "original"
              : hiOn
              ? "translated"
              : "none";
        }
      }

      setStartingTranslation(true);
      try {
        const job = await startTranslationJobApi(bookId, {
          target_language: "hi",
          publish_mode: translationMode,
          include_book: includeBook,
          audiobook_scope: scope,
          original_voice_id: audiobookVoiceId,
          hindi_audio_enabled: audioAllowed && hindiAudioEnabled,
          hindi_voice_id: hindiVoiceId,
          author_note: submitAuthorNote.trim(),
          bg_music_track_id: audioAllowed ? bgMusicTrackId : null,
          bg_music_source: audioAllowed && bgMusicTrackId ? bgMusicSource : "",
          bg_music_title: audioAllowed && bgMusicTrackId ? bgMusicTitle : "",
          bg_music_volume: bgMusicVolume,
        });
        setTranslationJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
        setSubmitConfirmOpen(false);
        showToast(
          "Hindi translation started in the background! You can safely close this tab or pause/resume anytime.",
          "success"
        );
      } catch (err) {
        showToast(getErrorMessage(err), "error");
      } finally {
        setStartingTranslation(false);
      }
      return;
    }

    submitBook.mutate(
      {
        author_note: submitAuthorNote.trim(),
        audiobook_enabled: audioAllowed && audiobookEnabled,
        audiobook_voice_id: audiobookVoiceId,
        audiobook_language: "en",
        publish_as_audiobook_only: !includeBook,
        bg_music_track_id: audioAllowed && audiobookEnabled ? bgMusicTrackId : null,
        bg_music_source: audioAllowed && audiobookEnabled && bgMusicTrackId ? bgMusicSource : "",
        bg_music_title: audioAllowed && audiobookEnabled && bgMusicTrackId ? bgMusicTitle : "",
        bg_music_volume: bgMusicVolume,
      },
      {
        onSuccess: () => {
          setSubmitConfirmOpen(false);
          if (previewAudioUrl) {
            URL.revokeObjectURL(previewAudioUrl);
            setPreviewAudioUrl(null);
          }
          showToast("Book submitted for admin review.", "success");
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  return (
    <div className="flex min-h-[calc(100vh-57px)] flex-col bg-bg">
      <audio
        ref={bgPreviewAudioRef}
        loop
        onPlay={() => setBgPreviewPlaying(true)}
        onPause={() => setBgPreviewPlaying(false)}
        className="hidden"
      />
      {/* Studio Header */}
      <header className="border-b border-border bg-surface px-4 py-3 sm:px-6">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <Button
              size="sm"
              variant="secondary"
              className="md:hidden"
              onClick={() => setMobileDrawerOpen(true)}
            >
              Chapters
            </Button>
            <Link
              to="/dashboard"
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              ← Studio
            </Link>
            {!isLocked && editingBookTitle ? (
              <form
                className="flex items-center gap-1.5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const trimmed = bookTitleDraft.trim();
                  if (!trimmed || trimmed === book.title) {
                    setEditingBookTitle(false);
                    return;
                  }
                  try {
                    await updateBook.mutateAsync({ title: trimmed });
                    showToast("Book name updated", "success");
                    setEditingBookTitle(false);
                  } catch (err) {
                    showToast(getErrorMessage(err), "error");
                  }
                }}
              >
                <input
                  type="text"
                  maxLength={200}
                  autoFocus
                  value={bookTitleDraft}
                  onChange={(e) => setBookTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditingBookTitle(false);
                  }}
                  className="w-48 sm:w-64 rounded-lg border border-accent bg-surface px-2.5 py-1 font-serif text-base font-semibold text-ink focus:outline-none"
                />
                <Button size="sm" type="submit" loading={updateBook.isPending}>
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  onClick={() => setEditingBookTitle(false)}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <h1
                  onClick={
                    !isLocked
                      ? () => {
                          setBookTitleDraft(book.title);
                          setEditingBookTitle(true);
                        }
                      : undefined
                  }
                  title={!isLocked ? "Click to rename book" : undefined}
                  className={`truncate font-serif text-lg font-semibold text-ink sm:text-xl ${
                    !isLocked ? "cursor-pointer hover:text-accent" : ""
                  }`}
                >
                  {book.title}
                </h1>
                {!isLocked ? (
                  <button
                    type="button"
                    aria-label="Rename book"
                    title="Rename book"
                    onClick={() => {
                      setBookTitleDraft(book.title);
                      setEditingBookTitle(true);
                    }}
                    className="shrink-0 rounded px-1.5 py-0.5 text-xs text-ink-muted hover:bg-surface-muted hover:text-accent"
                  >
                    ✎
                  </button>
                ) : null}
              </div>
            )}
            <StatusBadge status={book.status} />
          </div>

          <div className="flex shrink-0 flex-wrap lg:flex-nowrap items-center gap-2 whitespace-nowrap">
            <span
              className={`min-w-[92px] text-right text-xs font-medium whitespace-nowrap ${saveLabel.className}`}
              title={autosaveError ?? undefined}
            >
              {saveLabel.text}
            </span>
            {activeChapter ? (
              <DictationButton
                status={dictation.status}
                modelProgress={dictation.modelProgress}
                elapsedSeconds={dictation.elapsedSeconds}
                disabled={isLocked}
                onStart={() => {
                  streamedLengthRef.current = 0;
                  if (editorInstance) {
                    const pos = editorInstance.state.selection.to;
                    dictatedStartRef.current = pos;
                    interimRangeRef.current = { from: pos, to: pos };
                  } else {
                    dictatedStartRef.current = null;
                    interimRangeRef.current = null;
                  }
                  void dictation.start();
                }}
                onStop={dictation.stop}
              />
            ) : null}
            <AiToggle compact />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate("/music")}
              title="Music Library"
              aria-label="Music Library"
              className="inline-flex items-center gap-1.5"
            >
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
                <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
              </svg>
              <span className="hidden sm:inline">Music</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={isLocked}
              onClick={() => setFontPickerOpen(true)}
              title={
                isLocked
                  ? "Font cannot be changed while locked"
                  : "Choose font for writing and publishing"
              }
            >
              Font:{" "}
              <span style={{ fontFamily: getFontCssFamily(bookFont) }}>
                {bookFont}
              </span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPageThemesOpen(true)}
              title="Design Indian & genre page themes by page range"
            >
              🎨 Themes
              {(book.page_themes?.length ?? 0) > 0
                ? ` (${book.page_themes!.length})`
                : ""}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setListeningManageOpen(true)}
              title="Enable or update audiobook listening anytime"
            >
              🎧 Listening
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSettingsOpen(true)}
            >
              Book settings
            </Button>
            {!isLocked ? (
              <Button size="sm" onClick={handleRequestSubmit}>
                {book.status === "rejected"
                  ? "Revise & resubmit"
                  : "Submit for review"}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Status Timeline & Banners */}
      <div className="border-b border-border bg-surface-muted/50 px-4 py-2 text-xs text-ink-muted sm:px-6">
        {book.status === "draft"
          ? "Status timeline: Draft (editable) → Pending review → Published"
          : null}
        {book.status === "pending_review"
          ? "Status timeline: Draft ✓ → Pending review (in progress, locked) → Published"
          : null}
        {book.status === "published"
          ? "Status timeline: Draft ✓ → Approved ✓ → Published (live in library)"
          : null}
        {book.status === "rejected"
          ? "Status timeline: Draft ✓ → Returned for revision (editable) → Resubmit for review"
          : null}
      </div>

      {book.status === "pending_review" ? (
        <div className="border-b border-warning/30 bg-warning/10 px-4 py-2.5 text-sm text-warning sm:px-6">
          This book is currently pending admin review. Editing and deleting are
          locked until a reviewer responds.
        </div>
      ) : null}

      {book.status === "published" ? (
        <div className="border-b border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success sm:px-6">
          This book is published in the public library. Published editions are
          read-only in V1.
        </div>
      ) : null}

      {translationJobs.length > 0 ? (
        <div className="space-y-2 border-b border-border bg-surface px-4 py-3 sm:px-6">
          {translationJobs.slice(0, 2).map((job) => {
            const isRunning = job.status === "running";
            const isViewingHindiBook =
              Boolean(job.translated_book_id) && bookId === job.translated_book_id;
            return (
              <div
                key={job.id}
                className={`rounded-xl border p-3 text-xs transition-all ${
                  isRunning
                    ? "border-accent/40 bg-gradient-to-r from-bg via-accent/5 to-bg shadow-sm"
                    : "border-border bg-bg"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isRunning ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                        <span className="inline-block h-2 w-2 animate-ping rounded-full bg-accent" />
                        <span className="animate-pulse">अ → हि</span>
                      </span>
                    ) : null}
                    <span className="font-semibold text-ink">
                      {isViewingHindiBook
                        ? "Live Hindi Translation"
                        : `Hindi Translation & Publish (${job.publish_mode === "both" ? "Both Versions" : "Hindi Only"})`}
                    </span>
                    <span className="text-ink-muted">· {job.stage}</span>
                    {job.error_message ? (
                      <span className="text-danger">({job.error_message})</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-accent">
                      {job.progress_percent}%
                    </span>
                    {job.translated_book_id && bookId !== job.translated_book_id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/books/${job.translated_book_id}/edit`)}
                      >
                        View Hindi Book →
                      </Button>
                    ) : null}
                    {book.source_book_id && bookId !== job.book_id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/books/${job.book_id}/edit`)}
                      >
                        ← Original Book
                      </Button>
                    ) : null}
                    {isRunning &&
                    bookId === job.translated_book_id &&
                    translatingChapterNumber !== null &&
                    chapters[translatingChapterNumber - 1] &&
                    activeChapter?.id !== chapters[translatingChapterNumber - 1].id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          navigate(
                            `/books/${bookId}/edit/${chapters[translatingChapterNumber - 1].id}`
                          )
                        }
                      >
                        Watch Live Ch. {translatingChapterNumber} ✒️
                      </Button>
                    ) : null}
                    {job.status === "running" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={jobActionBusy}
                        onClick={() => {
                          setJobActionBusy(true);
                          void pauseTranslationJobApi(job.id)
                            .then((updated) =>
                              setTranslationJobs((prev) =>
                                prev.map((j) => (j.id === updated.id ? updated : j))
                              )
                            )
                            .catch((err) => showToast(getErrorMessage(err), "error"))
                            .finally(() => setJobActionBusy(false));
                        }}
                      >
                        Pause
                      </Button>
                    ) : job.status === "paused" || job.status === "failed" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={jobActionBusy}
                        onClick={() => {
                          setJobActionBusy(true);
                          void resumeTranslationJobApi(job.id)
                            .then((updated) =>
                              setTranslationJobs((prev) =>
                                prev.map((j) => (j.id === updated.id ? updated : j))
                              )
                            )
                            .catch((err) => showToast(getErrorMessage(err), "error"))
                            .finally(() => setJobActionBusy(false));
                        }}
                      >
                        Play / Resume
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={jobActionBusy}
                      onClick={() => {
                        setJobActionBusy(true);
                        void deleteTranslationJobApi(job.id)
                          .then(() => {
                            setTranslationJobs((prev) =>
                              prev.filter((j) => j.id !== job.id)
                            );
                            showToast("Translation request removed.", "info");
                          })
                          .catch((err) => showToast(getErrorMessage(err), "error"))
                          .finally(() => setJobActionBusy(false));
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={`h-full rounded-full bg-accent transition-all duration-500 ${
                      isRunning ? "animate-pulse" : ""
                    }`}
                    style={{ width: `${Math.max(3, job.progress_percent)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {book.status === "rejected" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger sm:px-6">
          <div>
            <strong className="font-semibold">Revision requested:</strong>{" "}
            {book.rejection_reason || "Please review and update your manuscript."}
          </div>
          <Button size="sm" onClick={handleRequestSubmit}>
            Revise & resubmit
          </Button>
        </div>
      ) : null}

      {/* Studio Body */}
      <div className="flex flex-1 overflow-hidden">
        {!focusMode ? (
          <ChapterSidebar
            bookId={book.id}
            chapters={chapters}
            activeChapterId={activeChapter?.id}
            isLocked={isLocked}
            mobileOpen={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
            onSelectChapter={(id) => void handleSelectChapter(id)}
          />
        ) : null}

        <section className="flex flex-1 flex-col overflow-hidden">
          {activeChapter ? (
            <>
              <EditorToolbar
                editor={editorInstance}
                isLocked={isLocked}
                focusMode={focusMode}
                onToggleFocusMode={() => setFocusMode((prev) => !prev)}
                aiEnabled={aiEnabled}
                canUseHindiAi={canUseTranslationPro}
                aiLoadingMode={
                  grammarMutation.isPending
                    ? "grammar"
                    : improveMutation.isPending
                    ? "improve"
                    : hindiTranslateMutation.isPending
                    ? "hindi_translate"
                    : hindiEnhanceMutation.isPending
                    ? "hindi_enhance"
                    : null
                }
                onAiAction={handleAiAction}
              />
              {grammarMutation.isPending ||
              improveMutation.isPending ||
              hindiTranslateMutation.isPending ||
              hindiEnhanceMutation.isPending ? (
                <div
                  role="status"
                  className="flex items-center gap-2.5 border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs font-medium text-accent"
                >
                  <Spinner size="sm" label="AI buffering" />
                  <span>
                    {grammarMutation.isPending
                      ? "AI is checking grammar..."
                      : hindiTranslateMutation.isPending
                      ? "AI is converting selection to Hindi..."
                      : hindiEnhanceMutation.isPending
                      ? "AI is enhancing Hindi text..."
                      : "AI is improving your writing..."}{" "}
                    Please wait while the response buffers.
                  </span>
                </div>
              ) : null}
              {bubblePos ? (
                <div
                  style={{ top: bubblePos.top, left: bubblePos.left }}
                  className="fixed z-30 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-lg"
                >
                  <button
                    type="button"
                    disabled={!aiEnabled}
                    title={
                      aiEnabled
                        ? "Fix grammar in selection"
                        : "AI assistance is disabled in your settings"
                    }
                    onClick={() => handleAiAction("grammar")}
                    className="rounded px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Fix grammar
                  </button>
                  <button
                    type="button"
                    disabled={!aiEnabled}
                    title={
                      aiEnabled
                        ? "Improve selection"
                        : "AI assistance is disabled in your settings"
                    }
                    onClick={() => handleAiAction("improve")}
                    className="rounded px-2.5 py-1 text-xs font-medium text-accent hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Improve
                  </button>
                  {canUseTranslationPro ? (
                    <>
                      <button
                        type="button"
                        disabled={!aiEnabled}
                        title={
                          aiEnabled
                            ? "Convert selection to Hindi"
                            : "AI assistance is disabled in your settings"
                        }
                        onClick={() => handleAiAction("hindi_translate")}
                        className="rounded px-2.5 py-1 text-xs font-medium text-accent hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Convert to Hindi
                      </button>
                      <button
                        type="button"
                        disabled={!aiEnabled}
                        title={
                          aiEnabled
                            ? "Enhance selected Hindi text"
                            : "AI assistance is disabled in your settings"
                        }
                        onClick={() => handleAiAction("hindi_enhance")}
                        className="rounded px-2.5 py-1 text-xs font-medium text-accent hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Enhance Hindi
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
                <div className="mx-auto max-w-prose">
                  <div className="border-b border-border pb-4">
                    <p className="text-xs uppercase tracking-wider text-ink-muted">
                      Chapter {activeChapter.position} · {liveWordCount}{" "}
                      {liveWordCount === 1 ? "word" : "words"}
                      {(() => {
                        const { spans } = estimateChapterPageRanges(
                          chapters,
                          activeChapter.id,
                          liveWordCount
                        );
                        const activeSpan = spans.find(
                          (s) => s.chapterId === activeChapter.id
                        );
                        if (!activeSpan) return null;
                        return (
                          <span className="ml-2 font-semibold text-accent">
                            · Est. Book pp. {activeSpan.startPage}–{activeSpan.endPage}
                            {activeSpan.prevEndedAt > 0
                              ? ` (prev ended p. ${activeSpan.prevEndedAt})`
                              : ""}
                          </span>
                        );
                      })()}
                    </p>
                    {!isLocked && editingChapterTitle ? (
                      <form
                        className="mt-1 flex flex-wrap items-center gap-2"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const trimmed = chapterTitleDraft.trim();
                          if (!trimmed || trimmed === activeChapter.title) {
                            setEditingChapterTitle(false);
                            return;
                          }
                          try {
                            await renameChapter.mutateAsync({
                              chapterId: activeChapter.id,
                              title: trimmed,
                            });
                            showToast("Chapter title updated", "success");
                            setEditingChapterTitle(false);
                          } catch (err) {
                            showToast(getErrorMessage(err), "error");
                          }
                        }}
                      >
                        <input
                          type="text"
                          maxLength={200}
                          autoFocus
                          value={chapterTitleDraft}
                          onChange={(e) => setChapterTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setEditingChapterTitle(false);
                          }}
                          className="min-w-[220px] flex-1 rounded-lg border border-accent bg-surface px-3 py-1.5 font-serif text-xl font-semibold text-ink focus:outline-none"
                        />
                        <Button
                          size="sm"
                          type="submit"
                          loading={renameChapter.isPending}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          onClick={() => setEditingChapterTitle(false)}
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <div className="mt-1 flex items-center gap-2">
                        <h2
                          onClick={
                            !isLocked
                              ? () => {
                                  setChapterTitleDraft(activeChapter.title);
                                  setEditingChapterTitle(true);
                                }
                              : undefined
                          }
                          title={!isLocked ? "Click to rename chapter" : undefined}
                          className={`font-serif text-2xl font-semibold text-ink ${
                            !isLocked ? "cursor-pointer hover:text-accent" : ""
                          }`}
                        >
                          {activeChapter.title}
                        </h2>
                        {!isLocked ? (
                          <button
                            type="button"
                            aria-label="Rename chapter"
                            title="Rename chapter"
                            onClick={() => {
                              setChapterTitleDraft(activeChapter.title);
                              setEditingChapterTitle(true);
                            }}
                            className="rounded px-1.5 py-0.5 text-xs text-ink-muted hover:bg-surface-muted hover:text-accent"
                          >
                            ✎
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                  {isActiveChapterTranslating && activeChapter ? (
                    <LiveTranslationWriter
                      chapterId={activeChapter.id}
                      content={activeChapter.content as TiptapJson}
                      stage={runningTranslationJob?.stage ?? "Translating..."}
                      fontFamily={getFontCssFamily(bookFont)}
                    />
                  ) : (
                    <div style={{ fontFamily: getFontCssFamily(bookFont) }}>
                      <TiptapEditor
                        chapterId={activeChapter.id}
                        initialContent={
                          activeChapter.content as TiptapJson
                        }
                        isLocked={isLocked}
                        onEditorReady={setEditorInstance}
                        onWordCountInit={setLiveWordCount}
                        onContentChange={(json, words) => {
                          setLiveWordCount(words);
                          scheduleSave(json);
                        }}
                      />
                    </div>
                  )}
                  {dictation.status === "error" && dictation.error ? (
                    <div
                      role="alert"
                      className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
                    >
                      <span>{dictation.error}</span>
                      <Button size="sm" variant="ghost" onClick={dictation.reset}>
                        Dismiss
                      </Button>
                    </div>
                  ) : null}
                  {dictation.status === "listening" ? (
                    <div className="mt-4 rounded-xl border border-accent/40 bg-surface p-4 shadow-sm">
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span className="font-medium text-accent">
                          Listening locally (audio stays on this device)...
                        </span>
                      </div>
                      <p className="mt-2 font-serif text-sm text-ink">
                        {dictation.transcript || "Speak clearly into your microphone..."}
                      </p>
                    </div>
                  ) : null}
                  {dictation.status === "stopped" && dictation.transcript.trim() ? (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Transcript review"
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
                    >
                      <TranscriptReview
                        rawTranscript={dictation.transcript}
                        aiEnabled={aiEnabled}
                        alreadyStreamed={streamedLengthRef.current > 0}
                        onInsert={(finalText) => {
                          if (!editorInstance) {
                            return;
                          }
                          if (streamedLengthRef.current > 0) {
                            if (finalText.trim() === dictation.transcript.trim()) {
                              streamedLengthRef.current = 0;
                              dictatedStartRef.current = null;
                              interimRangeRef.current = null;
                              dictation.reset();
                              showToast("Dictated text verified on page.", "success");
                              return;
                            }
                            if (
                              dictatedStartRef.current !== null &&
                              interimRangeRef.current !== null
                            ) {
                              const maxPos = Math.max(
                                1,
                                editorInstance.state.doc.content.size - 1
                              );
                              const from = Math.min(dictatedStartRef.current, maxPos);
                              const to = Math.min(
                                Math.max(from, interimRangeRef.current.to),
                                maxPos
                              );
                              editorInstance
                                .chain()
                                .focus()
                                .insertContentAt({ from, to }, `${finalText.trim()} `)
                                .run();
                              streamedLengthRef.current = 0;
                              dictatedStartRef.current = null;
                              interimRangeRef.current = null;
                              dictation.reset();
                              showToast("Upgraded transcript applied to page.", "success");
                              return;
                            }
                          }
                          const paragraphs = finalText
                            .split(/\n+/)
                            .map((p) => p.trim())
                            .filter(Boolean)
                            .map((p) => ({
                              type: "paragraph",
                              content: [{ type: "text", text: p }],
                            }));
                          editorInstance
                            .chain()
                            .focus()
                            .insertContent(paragraphs)
                            .run();
                          streamedLengthRef.current = 0;
                          dictatedStartRef.current = null;
                          interimRangeRef.current = null;
                          dictation.reset();
                          showToast("Transcript inserted into chapter.", "success");
                        }}
                        onDiscard={() => {
                          streamedLengthRef.current = 0;
                          dictatedStartRef.current = null;
                          interimRangeRef.current = null;
                          dictation.reset();
                        }}
                      />
                    </div>
                  ) : null}
                  {aiSession ? (
                    <div
                      ref={aiPanelRef}
                      role="dialog"
                      aria-modal="true"
                      aria-label="AI Suggestion"
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
                    >
                      <div className="w-full max-w-2xl">
                        <AiSuggestionPanel
                          mode={aiSession.mode}
                          original={aiSession.original}
                          suggestion={aiSession.suggestion}
                          loading={
                            grammarMutation.isPending ||
                            improveMutation.isPending ||
                            hindiTranslateMutation.isPending ||
                            hindiEnhanceMutation.isPending
                          }
                          error={aiSession.error}
                          documentChanged={aiSession.documentChanged}
                          onAccept={handleAcceptAiSuggestion}
                          onReject={() => setAiSession(null)}
                          onRetry={() =>
                            runAiRequest(aiSession.mode, {
                              from: aiSession.from,
                              to: aiSession.to,
                              text: aiSession.original,
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <div className="mx-auto max-w-prose px-4 py-12">
              <EmptyState
                title="Select or add a chapter"
                description="Use the chapter sidebar to create your first chapter."
              />
            </div>
          )}
        </section>
      </div>

      {/* Book Settings Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Book settings"
        description={
          isLocked
            ? "Metadata and deletion are locked while this book is pending review or published."
            : "Update your book's title, genre, or description."
        }
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div>
            <label
              htmlFor="settings-title"
              className="block text-sm font-medium text-ink"
            >
              Title
            </label>
            <input
              id="settings-title"
              type="text"
              maxLength={200}
              disabled={isLocked}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="settings-genre"
              className="block text-sm font-medium text-ink"
            >
              Genre
            </label>
            <input
              id="settings-genre"
              type="text"
              maxLength={80}
              disabled={isLocked}
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="settings-description"
              className="block text-sm font-medium text-ink"
            >
              Description
            </label>
            <textarea
              id="settings-description"
              rows={3}
              maxLength={5000}
              disabled={isLocked}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink disabled:opacity-60"
            />
          </div>

          {book.status === "published" ? (
            <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Book Cover (Admin Approval)
                </p>
                {book.pending_cover_change ? (
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
                    Pending Admin Approval
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-3">
                {newCoverUrlDraft || book.cover_url ? (
                  <img
                    src={newCoverUrlDraft || book.cover_url}
                    alt="Cover preview"
                    className="h-20 w-14 shrink-0 rounded border border-border object-cover"
                  />
                ) : null}
                <div className="flex-1 space-y-2">
                  <label className="inline-block cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent">
                    {newCoverUploading ? "Uploading..." : "Upload New Cover Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={Boolean(book.pending_cover_change) || newCoverUploading}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setNewCoverUploading(true);
                        try {
                          const { blob } = await resizeImageToFixedCover(
                            file,
                            COVER_WIDTH,
                            COVER_HEIGHT
                          );
                          const res = await uploadBookCoverApi(blob);
                          setNewCoverUrlDraft(res.cover_url);
                          showToast("New cover uploaded. Submit for Admin approval.", "info");
                        } catch (err) {
                          showToast(getErrorMessage(err), "error");
                        } finally {
                          setNewCoverUploading(false);
                        }
                      }}
                    />
                  </label>
                  {newCoverUrlDraft && !book.pending_cover_change ? (
                    <div>
                      <Button
                        type="button"
                        size="sm"
                        loading={submitCoverChange.isPending}
                        onClick={async () => {
                          try {
                            await submitCoverChange.mutateAsync(newCoverUrlDraft);
                            setNewCoverUrlDraft("");
                            showToast(
                              "Cover change submitted for Admin approval!",
                              "success"
                            );
                          } catch (err) {
                            showToast(getErrorMessage(err), "error");
                          }
                        }}
                      >
                        Request Cover Change (Admin Approval)
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 pt-2">
            {!isLocked ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setSettingsOpen(false);
                  setDeleteBookConfirmOpen(true);
                }}
              >
                Delete book
              </Button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => setSettingsOpen(false)}
              >
                Close
              </Button>
              {!isLocked ? (
                <Button type="submit" loading={updateBook.isPending}>
                  Save changes
                </Button>
              ) : null}
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteBookConfirmOpen}
        onClose={() => setDeleteBookConfirmOpen(false)}
        onConfirm={handleDeleteBook}
        title="Delete book"
        message={`Permanently delete "${book.title}" and all of its chapters? This cannot be undone.`}
        confirmLabel="Delete book"
        danger
        loading={deleteBook.isPending}
      />

      <Modal
        open={submitConfirmOpen}
        onClose={() => {
          stopBgForNarrationPreview();
          setSubmitConfirmOpen(false);
        }}
        title="Submit Book for Review"
      >
        <form onSubmit={(e) => void handleConfirmSubmit(e)} className="space-y-4">
          <p className="text-xs text-ink-muted">
            Add your book&apos;s genre, description, and cover ({COVER_WIDTH}×{COVER_HEIGHT} px). Your book will become read-only while under admin review.
          </p>

          <div>
            <label
              htmlFor="submit-book-genre"
              className="block text-sm font-medium text-ink"
            >
              Genre
            </label>
            <input
              id="submit-book-genre"
              type="text"
              maxLength={80}
              value={submitGenre}
              onChange={(e) => setSubmitGenre(e.target.value)}
              placeholder="e.g. Mystery, Fantasy, Literary Fiction"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="submit-book-description"
              className="block text-sm font-medium text-ink"
            >
              Description
            </label>
            <textarea
              id="submit-book-description"
              rows={3}
              maxLength={2000}
              value={submitDescription}
              onChange={(e) => setSubmitDescription(e.target.value)}
              placeholder="Write a compelling synopsis for readers..."
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="submit-book-cover"
              className="block text-sm font-medium text-ink"
            >
              Book Cover Photo (Fixed {COVER_WIDTH}×{COVER_HEIGHT} px)
            </label>
            <p className="mt-0.5 text-xs text-ink-muted">
              Any photo you upload is automatically cropped and resized to {COVER_WIDTH}×{COVER_HEIGHT} px.
            </p>
            <div className="mt-2 flex items-start gap-4">
              {submitCoverUrl ? (
                <img
                  src={submitCoverUrl}
                  alt="Book cover preview"
                  className="aspect-[5/7] w-20 shrink-0 rounded-lg border border-border object-cover shadow-sm"
                />
              ) : (
                <div className="flex aspect-[5/7] w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-surface-muted text-center text-[10px] text-ink-muted">
                  {COVER_WIDTH}×{COVER_HEIGHT}
                </div>
              )}
              <div className="flex-1 space-y-2">
                <input
                  id="submit-book-cover"
                  type="file"
                  accept="image/*"
                  disabled={coverUploading}
                  onChange={(e) =>
                    void handleCoverFileChange(e.target.files?.[0] ?? null)
                  }
                  className="block w-full text-xs text-ink file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-muted file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-border/60"
                />
                {coverUploading ? (
                  <p className="text-xs text-accent">
                    Adjusting size &amp; uploading cover...
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="submit-author-note"
              className="block text-sm font-medium text-ink"
            >
              Message to Admin (optional)
            </label>
            <textarea
              id="submit-author-note"
              rows={2}
              maxLength={2000}
              value={submitAuthorNote}
              onChange={(e) => setSubmitAuthorNote(e.target.value)}
              placeholder="Share any context or notes for quicker admin approval..."
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          {/* Translation & Publishing Options (Asmanjas Pro+ & Admin only) */}
          <div className="space-y-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-ink">
                  Do you want to publish a translation?
                </p>
                <p className="text-xs text-ink-muted">
                  Translate your entire book to Hindi in the background (runs even if you close the tab).
                </p>
              </div>
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                Asmanjas Pro+
              </span>
            </div>

            {canUseTranslationPro ? (
              <div className="space-y-3 pt-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted">
                      Translation Language
                    </label>
                    <select
                      value="hi"
                      disabled
                      className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="hi">Hindi (हिन्दी) — Supported</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-muted">
                      Version to Publish
                    </label>
                    <select
                      value={translationMode}
                      onChange={(e) =>
                        setTranslationMode(
                          e.target.value as "original_only" | "translated_only" | "both"
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="original_only">Original Only (No Translation)</option>
                      <option value="translated_only">Only Publish Hindi Translated</option>
                      <option value="both">Publish Both (Original + Hindi)</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted">
                      Format to Publish
                    </label>
                    <select
                      value={publishFormatMode}
                      onChange={(e) => {
                        const next = e.target.value as
                          | "book_and_audio"
                          | "book_only"
                          | "audiobook_only";
                        setPublishFormatMode(next);
                        if (next !== "book_only") {
                          setAudiobookEnabled(true);
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                    >
                      <option value="book_only">Readable Book Only</option>
                      <option value="book_and_audio">Book + Audiobook</option>
                      <option value="audiobook_only">Only Publish as Audiobook</option>
                    </select>
                  </div>
                  {translationMode === "both" && publishFormatMode !== "book_only" ? (
                    <div>
                      <label className="block text-xs font-medium text-ink-muted">
                        Audiobook Version
                      </label>
                      <select
                        value={audiobookVersionScope}
                        onChange={(e) =>
                          setAudiobookVersionScope(
                            e.target.value as "original" | "translated" | "both"
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                      >
                        <option value="both">Both Versions Audiobook</option>
                        <option value="original">Original Version Audiobook Only</option>
                        <option value="translated">Hindi Version Audiobook Only</option>
                      </select>
                    </div>
                  ) : null}
                </div>

                {translationMode !== "original_only" &&
                publishFormatMode !== "book_only" ? (
                  <div className="space-y-2 rounded-lg border border-border bg-bg p-3">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink">
                        Enable Audio for Hindi Translated Book (Speechify)
                      </span>
                      <input
                        type="checkbox"
                        checked={hindiAudioEnabled}
                        onChange={(e) => setHindiAudioEnabled(e.target.checked)}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                    </label>
                    {hindiAudioEnabled ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {SPEECHIFY_HINDI_VOICE_OPTIONS.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() =>
                              setHindiVoiceId(v.id as "mihika" | "kathan")
                            }
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                              hindiVoiceId === v.id
                                ? "border-accent bg-accent text-white"
                                : "border-border bg-surface text-ink hover:border-accent/60"
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-ink-muted">
                Upgrade to <strong className="text-ink">Asmanjas Pro</strong> (or higher) to unlock Hindi book translation and Speechify Hindi audiobooks.
              </p>
            )}
          </div>

          {/* Audiobook Narration Option */}
          <div className="space-y-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">
                  Enable Audiobook Narration
                </p>
                <p className="text-xs text-ink-muted">
                  Choose a Reverb-TTS narration voice or clone your 10s voice to
                  preview before approval.
                </p>
              </div>
              <input
                type="checkbox"
                checked={audiobookEnabled}
                onChange={(e) => setAudiobookEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
            </label>

            {audiobookEnabled ? (
              <div className="space-y-3 pt-1">
                <VoiceSelectorPanel
                  selectedVoice={audiobookVoiceId}
                  onSelectVoice={setAudiobookVoiceId}
                  isCloneMode={audiobookCloneMode}
                  onToggleCloneMode={setAudiobookCloneMode}
                  refAudio={audiobookRefAudio}
                  onChangeRefAudio={setAudiobookRefAudio}
                  refText={audiobookRefText}
                  onChangeRefText={setAudiobookRefText}
                />

                {/* Background Music (Loop in Listening Mode) */}
                <div className="space-y-2.5 rounded-lg border border-border bg-bg p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink">
                      Background Music (loops only in Listening Mode)
                    </span>
                    <label className="cursor-pointer rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent">
                      {bgMusicUploading ? "Uploading..." : "Upload Audio"}
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={bgMusicUploading}
                        className="hidden"
                        onChange={(e) => {
                          void handleBgMusicFileUpload(e.target.files?.[0]);
                        }}
                      />
                    </label>
                  </div>
                  <select
                    value={bgMusicTrackId ?? ""}
                    onChange={(e) => {
                      const tid = e.target.value || null;
                      setBgMusicTrackId(tid);
                      setBgMusicSource("user");
                      const found = myMusicTracks.find((t) => t.id === tid);
                      setBgMusicTitle(found?.title || "");
                      if (bgPreviewAudioRef.current) {
                        bgPreviewAudioRef.current.pause();
                        setBgPreviewPlaying(false);
                      }
                    }}
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="">None (No background music)</option>
                    {myMusicTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        ♪ {t.title} {t.artist ? `— ${t.artist}` : ""}
                      </option>
                    ))}
                    {bgMusicTrackId && !myMusicTracks.some((t) => t.id === bgMusicTrackId) ? (
                      <option value={bgMusicTrackId}>♪ {bgMusicTitle || "Selected Track"}</option>
                    ) : null}
                  </select>
                  {bgMusicTrackId ? (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span className="text-[11px] text-ink-muted">
                        Volume Soundbar:
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(bgMusicVolume * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100;
                          setBgMusicVolume(v);
                          if (bgPreviewAudioRef.current) {
                            bgPreviewAudioRef.current.volume = v;
                          }
                        }}
                        className="h-1.5 flex-1 cursor-pointer accent-[var(--color-accent)]"
                      />
                      <span className="w-9 text-right text-[11px] font-semibold text-accent">
                        {Math.round(bgMusicVolume * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={toggleBgPreviewLoop}
                        className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent"
                      >
                        {bgPreviewPlaying ? "Stop Music" : "Preview Music"}
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={previewLoading}
                    onClick={() => void handlePreviewNarration()}
                  >
                    {bgMusicTrackId ? "Preview Narration + Music" : "Preview Narration"}
                  </Button>
                  {previewAudioUrl ? (
                    <audio
                      controls
                      src={previewAudioUrl}
                      onPlay={startBgForNarrationPreview}
                      onPause={stopBgForNarrationPreview}
                      onEnded={stopBgForNarrationPreview}
                      className="h-9 max-w-full flex-1"
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                stopBgForNarrationPreview();
                setSubmitConfirmOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={coverUploading}
              loading={
                updateBook.isPending || submitBook.isPending || startingTranslation
              }
            >
              {canUseTranslationPro && translationMode !== "original_only"
                ? "Translate & Submit"
                : "Submit for review"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={listeningManageOpen}
        onClose={() => {
          stopBgForNarrationPreview();
          setListeningManageOpen(false);
        }}
        title="Manage Book Listening (Audiobook)"
        description={
          listeningHasAudio
            ? `Currently active as ${getVoiceChoiceOwnerLabel(listeningChoiceBy)}: ${getVoiceLabel(audiobookVoiceId)}`
            : "Enable or update audiobook narration for this book before or after publishing."
        }
      >
        <div className="space-y-4">
          <VoiceSelectorPanel
            selectedVoice={audiobookVoiceId}
            onSelectVoice={setAudiobookVoiceId}
            allowClone={true}
            isCloneMode={audiobookCloneMode}
            onToggleCloneMode={setAudiobookCloneMode}
            refAudio={audiobookRefAudio}
            onChangeRefAudio={setAudiobookRefAudio}
            refText={audiobookRefText}
            onChangeRefText={setAudiobookRefText}
          />

          {/* Background Music Selector & Volume Soundbar */}
          <div className="space-y-2.5 rounded-xl border border-border bg-bg p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink">
                Background Music (loops only in Listening Mode)
              </span>
              <label className="cursor-pointer rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent">
                {bgMusicUploading ? "Uploading..." : "Upload Audio"}
                <input
                  type="file"
                  accept="audio/*"
                  disabled={bgMusicUploading}
                  className="hidden"
                  onChange={(e) => {
                    void handleBgMusicFileUpload(e.target.files?.[0]);
                  }}
                />
              </label>
            </div>
            <select
              value={bgMusicTrackId ?? ""}
              onChange={(e) => {
                const tid = e.target.value || null;
                setBgMusicTrackId(tid);
                setBgMusicSource("user");
                const found = myMusicTracks.find((t) => t.id === tid);
                setBgMusicTitle(found?.title || "");
                if (bgPreviewAudioRef.current) {
                  bgPreviewAudioRef.current.pause();
                  setBgPreviewPlaying(false);
                }
              }}
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
            >
              <option value="">None (No background music)</option>
              {myMusicTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  ♪ {t.title} {t.artist ? `— ${t.artist}` : ""}
                </option>
              ))}
              {bgMusicTrackId && !myMusicTracks.some((t) => t.id === bgMusicTrackId) ? (
                <option value={bgMusicTrackId}>♪ {bgMusicTitle || "Selected Track"}</option>
              ) : null}
            </select>
            {bgMusicTrackId ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span className="text-[11px] text-ink-muted">Volume Soundbar:</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(bgMusicVolume * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) / 100;
                    setBgMusicVolume(v);
                    if (bgPreviewAudioRef.current) {
                      bgPreviewAudioRef.current.volume = v;
                    }
                  }}
                  className="h-1.5 flex-1 cursor-pointer accent-[var(--color-accent)]"
                />
                <span className="w-9 text-right text-[11px] font-semibold text-accent">
                  {Math.round(bgMusicVolume * 100)}%
                </span>
                {bgMusicTrackId ? (
                  <button
                    type="button"
                    onClick={toggleBgPreviewLoop}
                    className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent"
                  >
                    {bgPreviewPlaying ? "Stop Music" : "Preview Music"}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={previewLoading}
              onClick={() => void handlePreviewNarration()}
            >
              {bgMusicTrackId ? "Preview Narration + Music" : "Preview Narration"}
            </Button>
            {previewAudioUrl ? (
              <audio
                controls
                src={previewAudioUrl}
                onPlay={startBgForNarrationPreview}
                onPause={stopBgForNarrationPreview}
                onEnded={stopBgForNarrationPreview}
                className="h-9 max-w-full flex-1"
              />
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {listeningHasAudio ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={savingListening}
                onClick={() => {
                  setSavingListening(true);
                  void disableBookListeningApi(bookId)
                    .then(() => {
                      setListeningHasAudio(false);
                      setAudiobookEnabled(false);
                      setListeningManageOpen(false);
                      showToast("Listening removed for this book.", "info");
                    })
                    .catch((err) => showToast(getErrorMessage(err), "error"))
                    .finally(() => setSavingListening(false));
                }}
              >
                Remove Listening
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setListeningManageOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                loading={savingListening}
                onClick={() => {
                  setSavingListening(true);
                  void setBookListeningApi(bookId, {
                    voice_id: audiobookVoiceId,
                    bg_music_track_id: bgMusicTrackId,
                    bg_music_source: bgMusicTrackId ? bgMusicSource : "",
                    bg_music_title: bgMusicTrackId ? bgMusicTitle : "",
                    bg_music_volume: bgMusicVolume,
                  })
                    .then((ab) => {
                      setListeningHasAudio(true);
                      setAudiobookEnabled(true);
                      setListeningChoiceBy(ab.voice_choice_by || "author");
                      setListeningManageOpen(false);
                      showToast("Listening settings saved!", "success");
                    })
                    .catch((err) => showToast(getErrorMessage(err), "error"))
                    .finally(() => setSavingListening(false));
                }}
              >
                {listeningHasAudio ? "Update Voice" : "Enable Listening"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <FontPickerModal
        open={fontPickerOpen}
        selectedFont={bookFont}
        title="Choose Book Font"
        onSelect={(fontName) => {
          updateBook.mutate({ font_family: fontName });
        }}
        onClose={() => setFontPickerOpen(false)}
      />

      {(() => {
        const { spans, totalPages } = estimateChapterPageRanges(
          chapters,
          activeChapter?.id,
          liveWordCount
        );
        return (
          <PageThemesModal
            open={pageThemesOpen}
            bookGenre={book?.genre ?? ""}
            estimatedTotalPages={Math.max(1, totalPages)}
            chapterSpans={spans}
            initialRanges={book?.page_themes ?? []}
            isLocked={isLocked}
            isPublished={book?.status === "published"}
            themeChangeCount={book?.theme_change_count ?? 0}
            pendingThemeChange={Boolean(book?.pending_theme_change)}
            saving={updateBook.isPending || submitThemeChange.isPending}
            onSave={async (ranges) => {
              if (book?.status === "published") {
                await submitThemeChange.mutateAsync(ranges);
                showToast(
                  "Theme change request submitted for Admin approval!",
                  "success"
                );
              } else {
                await updateBook.mutateAsync({ page_themes: ranges });
                showToast("Page themes saved!", "success");
              }
            }}
            onClose={() => setPageThemesOpen(false)}
          />
        );
      })()}
    </div>
  );
}
