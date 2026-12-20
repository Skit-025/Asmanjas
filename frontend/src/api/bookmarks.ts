import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { ApiSchemas } from "../types/api";

export type PublicUserOut = ApiSchemas["PublicUserOut"];

export interface FavouriteBookDetail {
  book_id: string;
  title: string;
  author_name: string;
  genre: string;
  created_at: string;
}

export function useMyFavouritesQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["reading", "favourites"],
    queryFn: async (): Promise<string[]> => {
      const { data } = await apiClient.get<FavouriteBookDetail[]>(
        "/reading/favourites"
      );
      return data.map((f) => f.book_id);
    },
    enabled,
  });
}

export function useMyFavouritesDetailsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["reading", "favourites", "details"],
    queryFn: async (): Promise<FavouriteBookDetail[]> => {
      const { data } = await apiClient.get<FavouriteBookDetail[]>(
        "/reading/favourites"
      );
      return data;
    },
    enabled,
  });
}

export function useMyFollowingQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["community", "follows", "me"],
    queryFn: async (): Promise<string[]> => {
      const { data } = await apiClient.get<string[]>("/follows/me");
      return data;
    },
    enabled,
  });
}

export function useMyFollowingDetailsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["community", "follows", "me", "details"],
    queryFn: async (): Promise<PublicUserOut[]> => {
      const { data } = await apiClient.get<PublicUserOut[]>(
        "/follows/me/details"
      );
      return data;
    },
    enabled,
  });
}

export function useBookmarkActions() {
  const queryClient = useQueryClient();

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["reading", "favourites"] });
    void queryClient.invalidateQueries({
      queryKey: ["community", "follows", "me"],
    });
  };

  return useMutation({
    mutationFn: async (params: {
      bookId: string;
      authorId: string;
      mode: "book" | "author" | "both" | "unbookmark_book" | "unbookmark_author";
    }) => {
      const tasks: Promise<unknown>[] = [];
      if (params.mode === "book" || params.mode === "both") {
        tasks.push(apiClient.post(`/reading/favourites/${params.bookId}`));
      }
      if (params.mode === "author" || params.mode === "both") {
        tasks.push(apiClient.post(`/follows/${params.authorId}`));
      }
      if (params.mode === "unbookmark_book") {
        tasks.push(apiClient.delete(`/reading/favourites/${params.bookId}`));
      }
      if (params.mode === "unbookmark_author") {
        tasks.push(apiClient.delete(`/follows/${params.authorId}`));
      }
      await Promise.all(tasks);
    },
    onSuccess: invalidateAll,
  });
}
