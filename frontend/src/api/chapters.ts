import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { BookDetailOut } from "../types/book";
import type {
  ChapterAutosaveOut,
  ChapterContentUpdateRequest,
  ChapterCreateRequest,
  ChapterOut,
  ChapterReorderRequest,
  ChapterUpdateRequest,
} from "../types/chapter";

export async function createChapterApi(
  bookId: string,
  payload: ChapterCreateRequest
): Promise<ChapterOut> {
  const { data } = await apiClient.post<ChapterOut>(
    `/books/${bookId}/chapters`,
    payload
  );
  return data;
}

export async function renameChapterApi(
  chapterId: string,
  payload: ChapterUpdateRequest
): Promise<ChapterOut> {
  const { data } = await apiClient.patch<ChapterOut>(
    `/chapters/${chapterId}`,
    payload
  );
  return data;
}

export async function autosaveChapterContentApi(
  chapterId: string,
  payload: ChapterContentUpdateRequest
): Promise<ChapterAutosaveOut> {
  const { data } = await apiClient.put<ChapterAutosaveOut>(
    `/chapters/${chapterId}/content`,
    payload
  );
  return data;
}

export async function reorderChaptersApi(
  bookId: string,
  payload: ChapterReorderRequest
): Promise<ChapterOut[]> {
  const { data } = await apiClient.patch<ChapterOut[]>(
    `/books/${bookId}/chapters/reorder`,
    payload
  );
  return data;
}

export async function deleteChapterApi(chapterId: string): Promise<void> {
  await apiClient.delete(`/chapters/${chapterId}`);
}

export function useCreateChapterMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ChapterCreateRequest) =>
      createChapterApi(bookId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
    },
  });
}

export function useRenameChapterMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      chapterId,
      title,
    }: {
      chapterId: string;
      title: string;
    }) => renameChapterApi(chapterId, { title }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
    },
  });
}

export function useDeleteChapterMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteChapterApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
    },
  });
}

export function useReorderChaptersMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (chapterIds: string[]) =>
      reorderChaptersApi(bookId, { chapter_ids: chapterIds }),
    onMutate: async (chapterIds) => {
      await queryClient.cancelQueries({ queryKey: ["books", bookId] });
      const previous = queryClient.getQueryData<BookDetailOut>(["books", bookId]);

      if (previous?.chapters) {
        const byId = new Map(previous.chapters.map((ch) => [ch.id, ch]));
        const reordered = chapterIds
          .map((id, idx) => {
            const ch = byId.get(id);
            return ch ? { ...ch, position: idx + 1 } : null;
          })
          .filter((ch): ch is ChapterOut => ch !== null);

        queryClient.setQueryData<BookDetailOut>(["books", bookId], {
          ...previous,
          chapters: reordered,
        });
      }

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["books", bookId], context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
    },
  });
}
