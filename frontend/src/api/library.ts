import { useQuery } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { PageThemeRange } from "../data/pageThemes";
import type { ApiSchemas } from "../types/api";

export type LibraryBookItemOut = ApiSchemas["LibraryBookItemOut"] & {
  page_themes?: PageThemeRange[];
  language?: string;
};
export type PaginatedLibraryBooksOut = ApiSchemas["PaginatedLibraryBooksOut"];
export type LibraryChapterSummaryOut = ApiSchemas["LibraryChapterSummaryOut"];
export type LibraryBookDetailOut = ApiSchemas["LibraryBookDetailOut"] & {
  page_themes?: PageThemeRange[];
};
export type LibraryChapterContentOut = ApiSchemas["LibraryChapterContentOut"] & {
  page_themes?: PageThemeRange[];
};
export type LibraryFacetsOut = ApiSchemas["LibraryFacetsOut"];

export type LibrarySortOption =
  | "rating"
  | "newest"
  | "oldest"
  | "title"
  | "title_desc";

export interface LibrarySearchParams {
  q?: string;
  genre?: string;
  tag?: string;
  sort?: LibrarySortOption;
  page?: number;
  pageSize?: number;
}

export async function getLibraryFacetsApi(): Promise<LibraryFacetsOut> {
  const { data } = await apiClient.get<LibraryFacetsOut>("/library/facets");
  return data;
}

export async function listLibraryBooksApi(
  params: LibrarySearchParams
): Promise<PaginatedLibraryBooksOut> {
  const { data } = await apiClient.get<PaginatedLibraryBooksOut>(
    "/library/books",
    {
      params: {
        q: params.q?.trim() || undefined,
        genre: params.genre?.trim() || undefined,
        tag: params.tag?.trim() || undefined,
        sort: params.sort ?? "rating",
        page: params.page ?? 1,
        page_size: params.pageSize ?? 12,
      },
    }
  );
  return data;
}

export async function getLibraryBookDetailApi(
  bookId: string
): Promise<LibraryBookDetailOut> {
  const { data } = await apiClient.get<LibraryBookDetailOut>(
    `/library/books/${bookId}`
  );
  return data;
}

export async function getLibraryChapterApi(
  bookId: string,
  chapterNumber: number
): Promise<LibraryChapterContentOut> {
  const { data } = await apiClient.get<LibraryChapterContentOut>(
    `/library/books/${bookId}/chapters/${chapterNumber}`
  );
  return data;
}

export function useLibraryFacetsQuery() {
  return useQuery({
    queryKey: ["library", "facets"],
    queryFn: getLibraryFacetsApi,
  });
}

export function useLibraryBooksQuery(params: LibrarySearchParams) {
  return useQuery({
    queryKey: [
      "library",
      "books",
      params.q ?? "",
      params.genre ?? "",
      params.tag ?? "",
      params.sort ?? "rating",
      params.page ?? 1,
      params.pageSize ?? 12,
    ],
    queryFn: () => listLibraryBooksApi(params),
  });
}

export function useLibraryBookDetailQuery(bookId: string | undefined) {
  return useQuery({
    queryKey: ["library", "book", bookId],
    queryFn: () => getLibraryBookDetailApi(bookId!),
    enabled: Boolean(bookId),
    refetchOnMount: "always",
  });
}

export function useLibraryChapterQuery(
  bookId: string | undefined,
  chapterNumber: number
) {
  return useQuery({
    queryKey: ["library", "chapter", bookId, chapterNumber],
    queryFn: () => getLibraryChapterApi(bookId!, chapterNumber),
    enabled: Boolean(bookId) && chapterNumber >= 1,
    refetchOnMount: "always",
  });
}
