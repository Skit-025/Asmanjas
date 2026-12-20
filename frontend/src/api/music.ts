import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { apiClient } from "./client";

export type MusicSortOption = "recent" | "title" | "artist" | "duration";

export const CURATED_COLLECTIONS = [
  "Admin's Choice",
  "Musician's Special (Admin's Frnd)",
  "Devanshu's Choices",
  "Ashish's Choice",
] as const;

export const CURATED_GENRES = ["Romantic", "Feel good", "Vibing"] as const;

export const STANDALONE_GENRE_PLAYLISTS = ["Sad", "Odia", "English"] as const;

export interface AdminMusicTrackOut {
  id: string;
  title: string;
  artist: string;
  album: string;
  description: string;
  genre: string;
  collection: string;
  category: string;
  license_info: string;
  allow_library_add: boolean;
  file_format: string;
  duration_seconds: number;
  publication_status: "published" | "unpublished";
  stream_url: string;
  cover_url: string;
  created_at: string;
  updated_at: string;
}

export interface PaginatedAdminMusicOut {
  items: AdminMusicTrackOut[];
  collections: string[];
  genres: string[];
  total: number;
  page: number;
  page_size: number;
}

export interface UserMusicTrackOut {
  id: string;
  source_type: "user" | "admin";
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration_seconds: number;
  file_format: string;
  file_size: number;
  upload_status: string;
  stream_url: string;
  cover_url: string;
  added_at: string;
}

export interface PaginatedUserMusicOut {
  items: UserMusicTrackOut[];
  total: number;
  page: number;
  page_size: number;
  quota_used_bytes: number;
  quota_limit_bytes: number;
}

export interface PlaylistTrackItemOut {
  id: string;
  source_type: "admin" | "user";
  title: string;
  artist: string;
  album: string;
  duration_seconds: number;
  stream_url: string;
  cover_url: string;
  position: number;
}

export interface MusicPlaylistOut {
  id: string;
  name: string;
  description: string;
  created_at: string;
  tracks: PlaylistTrackItemOut[];
}

export interface PlaybackHistoryItemOut {
  track_id: string;
  track_source: "admin" | "user";
  title: string;
  artist: string;
  duration_seconds: number;
  stream_url: string;
  cover_url: string;
  last_position_seconds: number;
  last_played_at: string;
}

export interface ExternalProviderStatusOut {
  provider: "spotify";
  display_name: string;
  configured: boolean;
  supported: boolean;
  connection_status: "connected" | "disconnected" | "unavailable";
  account_display_name: string;
  limitation_notice: string;
}

export interface ExternalPlaylistOut {
  id: string;
  name: string;
  track_count: number;
  image_url: string;
  external_url: string;
}

export interface SpotifyTrackOut {
  id: string;
  uri: string;
  title: string;
  artist: string;
  album: string;
  duration_seconds: number;
  cover_url: string;
  preview_url: string;
  external_url: string;
}

// ---------- Admin's Choice ----------

export async function listAdminChoiceApi(params: {
  q?: string;
  collection?: string;
  genre?: string;
  sort?: MusicSortOption;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedAdminMusicOut> {
  const { data } = await apiClient.get<PaginatedAdminMusicOut>(
    "/music/admin-choice",
    {
      params: {
        q: params.q?.trim() || undefined,
        collection: params.collection?.trim() || undefined,
        genre: params.genre?.trim() || undefined,
        sort: params.sort ?? "recent",
        page: params.page ?? 1,
        page_size: params.pageSize ?? 20,
      },
    }
  );
  return data;
}

export function useAdminChoiceQuery(params: {
  q?: string;
  collection?: string;
  genre?: string;
  sort?: MusicSortOption;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: [
      "music",
      "admin-choice",
      params.q ?? "",
      params.collection ?? "",
      params.genre ?? "",
      params.sort ?? "recent",
      params.page ?? 1,
      params.pageSize ?? 10,
    ],
    queryFn: () => listAdminChoiceApi(params),
  });
}

export async function unlockAdminChoiceApi(
  password: string
): Promise<{ unlocked: boolean; unlock_token: string }> {
  const { data } = await apiClient.post<{
    unlocked: boolean;
    unlock_token: string;
  }>("/music/admin-choice/unlock", { password });
  return data;
}

export function useInfiniteAdminChoiceQuery(
  params: {
    q?: string;
    collection?: string;
    genre?: string;
    sort?: MusicSortOption;
    pageSize?: number;
  },
  enabled = true
) {
  const pageSize = params.pageSize ?? 10;
  return useInfiniteQuery({
    queryKey: [
      "music",
      "admin-choice",
      "infinite",
      params.q ?? "",
      params.collection ?? "",
      params.genre ?? "",
      params.sort ?? "recent",
      pageSize,
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      listAdminChoiceApi({ ...params, page: pageParam, pageSize }),
    enabled,
    getNextPageParam: (lastPage) => {
      if (lastPage.items.length === 0) return undefined;
      const loaded = lastPage.page * lastPage.page_size;
      return loaded < lastPage.total ? lastPage.page + 1 : undefined;
    },
  });
}

export function useAdminMusicListQuery(enabled = true) {
  return useQuery({
    queryKey: ["admin", "music"],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedAdminMusicOut>(
        "/admin/music",
        { params: { page: 1, page_size: 50 } }
      );
      return data;
    },
    enabled,
  });
}

export function useAdminUploadMusicMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const { data } = await apiClient.post<AdminMusicTrackOut>(
        "/admin/music",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "music"] });
      void qc.invalidateQueries({ queryKey: ["music", "admin-choice"] });
    },
  });
}

export function useAdminUpdateMusicMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      trackId,
      payload,
    }: {
      trackId: string;
      payload: Partial<{
        title: string;
        artist: string;
        album: string;
        description: string;
        genre: string;
        license_info: string;
        allow_library_add: boolean;
        publication_status: "published" | "unpublished";
      }>;
    }) => {
      const { data } = await apiClient.patch<AdminMusicTrackOut>(
        `/admin/music/${trackId}`,
        payload
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "music"] });
      void qc.invalidateQueries({ queryKey: ["music", "admin-choice"] });
    },
  });
}

export function useAdminDeleteMusicMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      await apiClient.delete(`/admin/music/${trackId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "music"] });
      void qc.invalidateQueries({ queryKey: ["music", "admin-choice"] });
    },
  });
}

// ---------- Personal Library ----------

export function usePersonalMusicLibraryQuery(params: {
  q?: string;
  sort?: MusicSortOption;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: [
      "music",
      "library",
      params.q ?? "",
      params.sort ?? "recent",
      params.page ?? 1,
      params.pageSize ?? 10,
    ],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedUserMusicOut>(
        "/music/library",
        {
          params: {
            q: params.q?.trim() || undefined,
            sort: params.sort ?? "recent",
            page: params.page ?? 1,
            page_size: params.pageSize ?? 10,
          },
        }
      );
      return data;
    },
  });
}

export function useInfinitePersonalMusicLibraryQuery(params: {
  q?: string;
  sort?: MusicSortOption;
  pageSize?: number;
}) {
  const pageSize = params.pageSize ?? 10;
  return useInfiniteQuery({
    queryKey: [
      "music",
      "library",
      "infinite",
      params.q ?? "",
      params.sort ?? "recent",
      pageSize,
    ],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const { data } = await apiClient.get<PaginatedUserMusicOut>(
        "/music/library",
        {
          params: {
            q: params.q?.trim() || undefined,
            sort: params.sort ?? "recent",
            page: pageParam,
            page_size: pageSize,
          },
        }
      );
      return data;
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.items.length === 0) return undefined;
      const loaded = lastPage.page * lastPage.page_size;
      return loaded < lastPage.total ? lastPage.page + 1 : undefined;
    },
  });
}

export async function uploadPersonalMusicApi(
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<UserMusicTrackOut> {
  const { data } = await apiClient.post<UserMusicTrackOut>(
    "/music/library/upload",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
        }
      },
    }
  );
  return data;
}

export function useAddAdminTrackToLibraryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      const { data } = await apiClient.post<UserMusicTrackOut>(
        `/music/library/add-admin/${trackId}`
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "library"] });
    },
  });
}

export function useUpdatePersonalTrackMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      trackId,
      formData,
    }: {
      trackId: string;
      formData: FormData;
    }) => {
      const { data } = await apiClient.patch<UserMusicTrackOut>(
        `/music/library/${trackId}`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "library"] });
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

export function useDeletePersonalTrackMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      await apiClient.delete(`/music/library/${trackId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "library"] });
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
      void qc.invalidateQueries({ queryKey: ["music", "history"] });
    },
  });
}

// ---------- Playlists ----------

export function useMusicPlaylistsQuery() {
  return useQuery({
    queryKey: ["music", "playlists"],
    queryFn: async () => {
      const { data } = await apiClient.get<MusicPlaylistOut[]>(
        "/music/playlists"
      );
      return data;
    },
  });
}

export function useCreateMusicPlaylistMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { name: string; description?: string }) => {
      const { data } = await apiClient.post<MusicPlaylistOut>(
        "/music/playlists",
        payload
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

export function useUpdateMusicPlaylistMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      playlistId,
      payload,
    }: {
      playlistId: string;
      payload: { name?: string; description?: string };
    }) => {
      const { data } = await apiClient.patch<MusicPlaylistOut>(
        `/music/playlists/${playlistId}`,
        payload
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

export function useDeleteMusicPlaylistMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (playlistId: string) => {
      await apiClient.delete(`/music/playlists/${playlistId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

export function useAddTrackToMusicPlaylistMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      playlistId,
      trackId,
      sourceType,
    }: {
      playlistId: string;
      trackId: string;
      sourceType: "admin" | "user";
    }) => {
      const { data } = await apiClient.post<MusicPlaylistOut>(
        `/music/playlists/${playlistId}/tracks`,
        { track_id: trackId, source_type: sourceType }
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

export function useRemoveTrackFromMusicPlaylistMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      playlistId,
      trackId,
    }: {
      playlistId: string;
      trackId: string;
    }) => {
      await apiClient.delete(
        `/music/playlists/${playlistId}/tracks/${trackId}`
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "playlists"] });
    },
  });
}

// ---------- History ----------

export function useMusicHistoryQuery() {
  return useQuery({
    queryKey: ["music", "history"],
    queryFn: async () => {
      const { data } = await apiClient.get<PlaybackHistoryItemOut[]>(
        "/music/history"
      );
      return data;
    },
  });
}

export async function saveMusicHistoryApi(
  trackId: string,
  trackSource: "admin" | "user",
  lastPositionSeconds: number
): Promise<void> {
  await apiClient.put(`/music/history/${trackId}`, {
    track_source: trackSource,
    last_position_seconds: Math.max(0, lastPositionSeconds),
  });
}

// ---------- External Providers ----------

export function useExternalMusicProvidersQuery(enabled = true) {
  return useQuery({
    queryKey: ["music", "providers"],
    queryFn: async () => {
      const { data } = await apiClient.get<ExternalProviderStatusOut[]>(
        "/music/providers"
      );
      return data;
    },
    enabled,
  });
}

export async function getProviderConnectUrlApi(
  provider: string
): Promise<string> {
  const { data } = await apiClient.get<{ authorize_url: string }>(
    `/music/connect/${provider}`,
    { params: { mode: "json" } }
  );
  return data.authorize_url;
}

export function useDisconnectProviderMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (provider: string) => {
      await apiClient.delete(`/music/connect/${provider}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music", "providers"] });
      void qc.invalidateQueries({ queryKey: ["music", "spotify-playlists"] });
    },
  });
}

export function useSpotifyPlaylistsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["music", "spotify-playlists"],
    queryFn: async () => {
      const { data } = await apiClient.get<ExternalPlaylistOut[]>(
        "/music/providers/spotify/playlists"
      );
      return data;
    },
    enabled,
  });
}

export function useSpotifyPlaylistTracksQuery(playlistId: string | null) {
  return useQuery({
    queryKey: ["music", "spotify-playlist-tracks", playlistId],
    queryFn: async () => {
      const { data } = await apiClient.get<SpotifyTrackOut[]>(
        `/music/providers/spotify/playlists/${encodeURIComponent(playlistId!)}/tracks`
      );
      return data;
    },
    enabled: Boolean(playlistId),
  });
}

export async function getSpotifyPlaybackTokenApi(): Promise<string> {
  const { data } = await apiClient.get<{ access_token: string }>(
    "/music/providers/spotify/token"
  );
  return data.access_token;
}
