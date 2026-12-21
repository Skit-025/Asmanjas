import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { LibraryBookItemOut } from "./library";

export type SuggestionSentiment = "positive" | "negative" | "neutral";

export interface RecommendedBookOut {
  book: LibraryBookItemOut;
  score: number;
  reason: string;
}

export async function getMyGenrePreferencesApi(): Promise<string[]> {
  const { data } = await apiClient.get<string[]>("/recommendations/preferences");
  return data;
}

export async function updateMyGenrePreferencesApi(
  genres: string[]
): Promise<string[]> {
  const { data } = await apiClient.put<string[]>(
    "/recommendations/preferences",
    { genres }
  );
  return data;
}

export async function getBookSuggestionsApi(params: {
  bookId?: string;
  sentiment?: SuggestionSentiment;
  limit?: number;
  excludeIds?: string[];
}): Promise<RecommendedBookOut[]> {
  const search = new URLSearchParams();
  if (params.bookId) search.set("book_id", params.bookId);
  search.set("sentiment", params.sentiment ?? "neutral");
  search.set("limit", String(params.limit ?? 4));
  for (const id of params.excludeIds ?? []) {
    if (id) search.append("exclude_ids", id);
  }
  const { data } = await apiClient.get<RecommendedBookOut[]>(
    `/recommendations/suggest?${search.toString()}`
  );
  return data;
}

export function useMyGenrePreferencesQuery(enabled = true) {
  return useQuery({
    queryKey: ["recommendations", "preferences"],
    queryFn: getMyGenrePreferencesApi,
    enabled,
  });
}

export function useUpdateGenrePreferencesMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateMyGenrePreferencesApi,
    onSuccess: (genres) => {
      qc.setQueryData(["recommendations", "preferences"], genres);
      void qc.invalidateQueries({ queryKey: ["recommendations"] });
    },
  });
}

export function useBookSuggestionsQuery(
  params: {
    bookId?: string;
    sentiment?: SuggestionSentiment;
    limit?: number;
    excludeIds?: string[];
  },
  enabled = true
) {
  return useQuery({
    queryKey: [
      "recommendations",
      "suggest",
      params.bookId ?? "",
      params.sentiment ?? "neutral",
      params.limit ?? 4,
      (params.excludeIds ?? []).join(","),
    ],
    queryFn: () => getBookSuggestionsApi(params),
    enabled,
  });
}
