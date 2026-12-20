import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";

export interface ReadingProgressOut {
  book_id: string;
  chapter_number: number;
  scroll_percent: number;
  updated_at: string;
}

export interface ReadingHistoryItemOut {
  book_id: string;
  book_title: string;
  author_name: string;
  genre: string;
  chapter_number: number;
  scroll_percent: number;
  updated_at: string;
}

export interface BookmarkOut {
  id: string;
  book_id: string;
  chapter_number: number;
  label: string;
  created_at: string;
}

export interface FavouriteBookOut {
  book_id: string;
  title: string;
  author_name: string;
  genre: string;
  created_at: string;
}

export function useReadingProgressQuery(bookId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["reading", "progress", bookId],
    queryFn: async () => {
      const { data } = await apiClient.get<ReadingProgressOut | null>(
        `/reading/progress/${bookId}`
      );
      return data;
    },
    enabled: Boolean(bookId) && enabled,
  });
}

export function useSaveReadingProgressMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      book_id: string;
      chapter_number: number;
      scroll_percent: number;
    }) => {
      const { data } = await apiClient.put<ReadingProgressOut>(
        "/reading/progress",
        payload
      );
      return data;
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({
        queryKey: ["reading", "progress", data.book_id],
      });
      void queryClient.invalidateQueries({ queryKey: ["reading", "history"] });
    },
  });
}

export function useBookmarksQuery(bookId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["reading", "bookmarks", bookId],
    queryFn: async () => {
      const { data } = await apiClient.get<BookmarkOut[]>("/reading/bookmarks", {
        params: { book_id: bookId },
      });
      return data;
    },
    enabled: Boolean(bookId) && enabled,
  });
}

export function useCreateBookmarkMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { chapter_number: number; label: string }) => {
      const { data } = await apiClient.post<BookmarkOut>("/reading/bookmarks", {
        book_id: bookId,
        ...payload,
      });
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["reading", "bookmarks", bookId],
      });
    },
  });
}

export function useDeleteBookmarkMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bookmarkId: string) => {
      await apiClient.delete(`/reading/bookmarks/${bookmarkId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["reading", "bookmarks", bookId],
      });
    },
  });
}

export function useFavouritesQuery(enabled = true) {
  return useQuery({
    queryKey: ["reading", "favourites"],
    queryFn: async () => {
      const { data } = await apiClient.get<FavouriteBookOut[]>(
        "/reading/favourites"
      );
      return data;
    },
    enabled,
  });
}

export function useToggleFavouriteMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (isCurrentlyFavourite: boolean) => {
      if (isCurrentlyFavourite) {
        await apiClient.delete(`/reading/favourites/${bookId}`);
      } else {
        await apiClient.post(`/reading/favourites/${bookId}`);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["reading", "favourites"] });
    },
  });
}
