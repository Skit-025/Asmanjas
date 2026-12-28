import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { autosaveChapterContentApi } from "../api/chapters";
import type { BookDetailOut } from "../types/book";
import { ApiClientError } from "../types/api";

export type AutosaveStatus =
  | "saved"
  | "dirty"
  | "saving"
  | "offline"
  | "error";

export type TiptapJson = Record<string, unknown>;

interface UseAutosaveOptions {
  bookId: string;
  chapterId: string | undefined;
  isLocked: boolean;
  debounceMs?: number;
}

const MAX_RETRIES = 4;

export function useAutosave({
  bookId,
  chapterId,
  isLocked,
  debounceMs = 1500,
}: UseAutosaveOptions) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AutosaveStatus>("saved");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const chapterIdRef = useRef<string | undefined>(chapterId);
  const timerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const queuedRef = useRef<{ chapterId: string; content: TiptapJson } | null>(
    null
  );
  const dirtyContentRef = useRef<{
    chapterId: string;
    content: TiptapJson;
  } | null>(null);

  useEffect(() => {
    chapterIdRef.current = chapterId;
  }, [chapterId]);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const executeSave = useCallback(
    async (
      targetChapterId: string,
      content: TiptapJson,
      attempt = 0
    ): Promise<void> => {
      if (inFlightRef.current) {
        queuedRef.current = { chapterId: targetChapterId, content };
        return;
      }

      inFlightRef.current = true;
      setStatus("saving");
      setErrorMessage(null);

      try {
        const res = await autosaveChapterContentApi(targetChapterId, {
          content,
        });

        // Clear dirty marker only if no newer queued edit for this chapter
        if (
          dirtyContentRef.current?.chapterId === targetChapterId &&
          !queuedRef.current
        ) {
          dirtyContentRef.current = null;
        }

        queryClient.setQueryData<BookDetailOut>(["books", bookId], (prev) => {
          if (!prev?.chapters) {
            return prev;
          }
          return {
            ...prev,
            chapters: prev.chapters.map((ch) =>
              ch.id === targetChapterId
                ? {
                    ...ch,
                    content,
                    word_count: res.word_count,
                    updated_at: res.updated_at,
                  }
                : ch
            ),
          };
        });

        setLastSavedAt(res.updated_at);
        setStatus(queuedRef.current ? "saving" : "saved");
      } catch (err) {
        const isRetryable =
          !(err instanceof ApiClientError) ||
          err.status === 0 ||
          err.status >= 500 ||
          err.status === 429;

        if (isRetryable && attempt < MAX_RETRIES) {
          setStatus("offline");
          setErrorMessage("Connection lost. Retrying...");
          const delayMs = 1000 * Math.pow(2, attempt);
          inFlightRef.current = false;
          retryTimerRef.current = window.setTimeout(() => {
            const latest =
              queuedRef.current ??
              dirtyContentRef.current ?? {
                chapterId: targetChapterId,
                content,
              };
            queuedRef.current = null;
            void executeSave(latest.chapterId, latest.content, attempt + 1);
          }, delayMs);
          return;
        }

        setStatus("error");
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to save chapter."
        );
      } finally {
        inFlightRef.current = false;
        const nextQueued = queuedRef.current;
        if (nextQueued) {
          queuedRef.current = null;
          void executeSave(nextQueued.chapterId, nextQueued.content, 0);
        }
      }
    },
    [bookId, queryClient]
  );

  const scheduleSave = useCallback(
    (content: TiptapJson) => {
      if (isLocked || !chapterIdRef.current) {
        return;
      }
      const targetId = chapterIdRef.current;
      dirtyContentRef.current = { chapterId: targetId, content };
      setStatus("dirty");
      setErrorMessage(null);

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const pending = dirtyContentRef.current;
        if (pending && pending.chapterId === targetId) {
          void executeSave(pending.chapterId, pending.content, 0);
        }
      }, debounceMs);
    },
    [isLocked, debounceMs, executeSave]
  );

  const flushNow = useCallback(async (): Promise<void> => {
    clearTimers();
    const pending = dirtyContentRef.current;
    if (pending && !isLocked) {
      await executeSave(pending.chapterId, pending.content, 0);
    }
  }, [clearTimers, executeSave, isLocked]);

  // Warn on tab close / reload if unsaved edits remain
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyContentRef.current && !isLocked) {
        void flushNow();
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [flushNow, isLocked]);

  // Flush on unmount / route leave
  useEffect(() => {
    return () => {
      clearTimers();
      const pending = dirtyContentRef.current;
      if (pending && !isLocked) {
        void autosaveChapterContentApi(pending.chapterId, {
          content: pending.content,
        });
      }
    };
  }, [clearTimers, isLocked]);

  return {
    status,
    lastSavedAt,
    errorMessage,
    scheduleSave,
    flushNow,
  };
}
