import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { PageThemeRange } from "../data/pageThemes";
import type {
  PaginatedPendingPublicationsOut,
  PublicationDetailOut,
  PublicationRejectRequest,
  PublicationRequestOut,
  PublishedEditionOut,
} from "../types/publication";

export interface PendingThemeChangeItemOut {
  request_id: string;
  book_id: string;
  title: string;
  genre: string;
  author_id: string;
  author_name: string;
  theme_change_count: number;
  current_themes: PageThemeRange[];
  proposed_themes: PageThemeRange[];
  created_at: string;
}

export interface AdminAttentionCountOut {
  pending_publications: number;
  pending_theme_changes: number;
  pending_cover_changes: number;
  pending_reports: number;
  total_pending: number;
}

export interface PendingCoverChangeItemOut {
  request_id: string;
  book_id: string;
  title: string;
  genre: string;
  author_id: string;
  author_name: string;
  current_cover_url: string;
  proposed_cover_url: string;
  created_at: string;
}

export interface TranslationJobOut {
  id: string;
  book_id: string;
  target_language: string;
  publish_mode: "original_only" | "translated_only" | "both" | string;
  include_book: boolean;
  audiobook_scope: "none" | "original" | "translated" | "both" | string;
  original_voice_id: string;
  hindi_audio_enabled: boolean;
  hindi_voice_id: "mihika" | "kathan" | string;
  status: "running" | "paused" | "completed" | "failed" | "cancelled" | string;
  stage: string;
  total_items: number;
  completed_items: number;
  progress_percent: number;
  translated_book_id?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export async function submitBookApi(
  bookId: string,
  payload?: {
    author_note?: string;
    audiobook_enabled?: boolean;
    audiobook_voice_id?: string;
    audiobook_language?: string;
    publish_as_audiobook_only?: boolean;
    bg_music_track_id?: string | null;
    bg_music_source?: string;
    bg_music_title?: string;
    bg_music_volume?: number;
  }
): Promise<PublicationRequestOut> {
  const { data } = await apiClient.post<PublicationRequestOut>(
    `/books/${bookId}/submit`,
    payload ?? { author_note: "" }
  );
  return data;
}

export async function startTranslationJobApi(
  bookId: string,
  payload: {
    target_language: "hi";
    publish_mode: "translated_only" | "both";
    include_book: boolean;
    audiobook_scope: "none" | "original" | "translated" | "both";
    original_voice_id: string;
    hindi_audio_enabled: boolean;
    hindi_voice_id: "mihika" | "kathan";
    author_note?: string;
    bg_music_track_id?: string | null;
    bg_music_source?: string;
    bg_music_title?: string;
    bg_music_volume?: number;
  }
): Promise<TranslationJobOut> {
  const { data } = await apiClient.post<TranslationJobOut>(
    `/books/${bookId}/translation-jobs`,
    payload
  );
  return data;
}

export async function listTranslationJobsApi(
  bookId: string
): Promise<TranslationJobOut[]> {
  const { data } = await apiClient.get<TranslationJobOut[]>(
    `/books/${bookId}/translation-jobs`
  );
  return data;
}

export async function pauseTranslationJobApi(
  jobId: string
): Promise<TranslationJobOut> {
  const { data } = await apiClient.post<TranslationJobOut>(
    `/translation-jobs/${jobId}/pause`
  );
  return data;
}

export async function resumeTranslationJobApi(
  jobId: string
): Promise<TranslationJobOut> {
  const { data } = await apiClient.post<TranslationJobOut>(
    `/translation-jobs/${jobId}/resume`
  );
  return data;
}

export async function deleteTranslationJobApi(jobId: string): Promise<void> {
  await apiClient.delete(`/translation-jobs/${jobId}`);
}

export async function listPendingPublicationsApi(
  page = 1,
  pageSize = 20
): Promise<PaginatedPendingPublicationsOut> {
  const { data } = await apiClient.get<PaginatedPendingPublicationsOut>(
    "/admin/publications/pending",
    { params: { page, page_size: pageSize } }
  );
  return data;
}

export async function getPublicationDetailApi(
  requestId: string
): Promise<PublicationDetailOut> {
  const { data } = await apiClient.get<PublicationDetailOut>(
    `/admin/publications/${requestId}`
  );
  return data;
}

export interface AdminApproveOverride {
  audiobook_enabled?: boolean;
  audiobook_voice_id?: string;
  audiobook_language?: string;
  cover_url?: string;
  bg_music_volume?: number;
}

export async function approvePublicationApi(
  requestId: string,
  override?: AdminApproveOverride
): Promise<PublishedEditionOut> {
  const { data } = await apiClient.post<PublishedEditionOut>(
    `/admin/publications/${requestId}/approve`,
    override ?? {}
  );
  return data;
}

export async function rejectPublicationApi(
  requestId: string,
  payload: PublicationRejectRequest
): Promise<PublicationRequestOut> {
  const { data } = await apiClient.post<PublicationRequestOut>(
    `/admin/publications/${requestId}/reject`,
    payload
  );
  return data;
}

export function useSubmitBookMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload?: {
      author_note?: string;
      audiobook_enabled?: boolean;
      audiobook_voice_id?: string;
      audiobook_language?: string;
      publish_as_audiobook_only?: boolean;
      bg_music_track_id?: string | null;
      bg_music_source?: string;
      bg_music_title?: string;
      bg_music_volume?: number;
    }) => submitBookApi(bookId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "me"] });
    },
  });
}

export function usePendingPublicationsQuery(page = 1, pageSize = 20) {
  return useQuery({
    queryKey: ["admin", "publications", "pending", page, pageSize],
    queryFn: () => listPendingPublicationsApi(page, pageSize),
  });
}

export function usePublicationDetailQuery(requestId: string | undefined) {
  return useQuery({
    queryKey: ["admin", "publications", requestId],
    queryFn: () => getPublicationDetailApi(requestId!),
    enabled: Boolean(requestId),
  });
}

export function useApprovePublicationMutation(requestId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (override?: AdminApproveOverride) =>
      approvePublicationApi(requestId, override),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useSubmitThemeChangeMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (pageThemes: PageThemeRange[]) => {
      const { data } = await apiClient.post(
        `/books/${bookId}/theme-change-request`,
        { page_themes: pageThemes }
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function usePendingThemeChangesQuery() {
  return useQuery({
    queryKey: ["admin", "theme-changes", "pending"],
    queryFn: async () => {
      const { data } = await apiClient.get<PendingThemeChangeItemOut[]>(
        "/admin/theme-changes/pending"
      );
      return data;
    },
  });
}

export function useApproveThemeChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      const { data } = await apiClient.post(
        `/admin/theme-changes/${requestId}/approve`
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });
}

export function useRejectThemeChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      requestId,
      reason,
    }: {
      requestId: string;
      reason?: string;
    }) => {
      const { data } = await apiClient.post(
        `/admin/theme-changes/${requestId}/reject`,
        { reason: reason ?? "" }
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });
}

export function useAdminAttentionCountQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "attention-count"],
    queryFn: async () => {
      const { data } = await apiClient.get<AdminAttentionCountOut>(
        "/admin/attention-count"
      );
      return data;
    },
    enabled,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useSubmitCoverChangeMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (proposedCoverUrl: string) => {
      const { data } = await apiClient.post(
        `/books/${bookId}/cover-change-request`,
        { proposed_cover_url: proposedCoverUrl }
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function usePendingCoverChangesQuery() {
  return useQuery({
    queryKey: ["admin", "cover-changes", "pending"],
    queryFn: async () => {
      const { data } = await apiClient.get<PendingCoverChangeItemOut[]>(
        "/admin/cover-changes/pending"
      );
      return data;
    },
  });
}

export function useApproveCoverChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      requestId,
      coverUrl,
    }: {
      requestId: string;
      coverUrl?: string;
    }) => {
      const { data } = await apiClient.post(
        `/admin/cover-changes/${requestId}/approve`,
        coverUrl ? { cover_url: coverUrl } : {}
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });
}

export function useRejectCoverChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      requestId,
      reason,
    }: {
      requestId: string;
      reason?: string;
    }) => {
      const { data } = await apiClient.post(
        `/admin/cover-changes/${requestId}/reject`,
        { reason: reason ?? "" }
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });
}

export function useRejectPublicationMutation(requestId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: PublicationRejectRequest) =>
      rejectPublicationApi(requestId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
