import { apiClient } from "./client";

export interface ReverbVoiceOption {
  id: string;
  label: string;
  preset: string;
}

export const REVERB_VOICE_OPTIONS: ReverbVoiceOption[] = [
  { id: "female_narrator", label: "Female · narrator", preset: "en_female_narrator" },
  { id: "female_whisper", label: "Female · whisper", preset: "en_female_whisper" },
  { id: "male_angry", label: "Male · angry", preset: "en_male_angry" },
  { id: "male_narrator_1", label: "Male · narrator 1", preset: "en_male_narrator_1" },
  { id: "male_narrator_2", label: "Male · narrator 2", preset: "en_male_narrator_2" },
];

export const SPEECHIFY_HINDI_VOICE_OPTIONS: ReverbVoiceOption[] = [
  { id: "mihika", label: "Mihika (Hindi · Female)", preset: "mihika" },
  { id: "kathan", label: "Kathan (Hindi · Male)", preset: "kathan" },
];

export function getVoiceLabel(voiceId: string): string {
  return (
    REVERB_VOICE_OPTIONS.find((v) => v.id === voiceId)?.label ??
    SPEECHIFY_HINDI_VOICE_OPTIONS.find((v) => v.id === voiceId)?.label ??
    voiceId
  );
}

export function getVoiceChoiceOwnerLabel(choiceBy?: string): string {
  return choiceBy === "admin" ? "Admin's Choice" : "Author's Choice";
}

export interface AudiobookChapterOut {
  id: string;
  chapter_number: number;
  title: string;
  duration_seconds: number;
  content?: unknown;
}

export interface AudiobookDetailOut {
  id: string;
  book_id: string;
  owner_id?: string;
  title: string;
  author_name: string;
  voice_id: string;
  voice_choice_by?: string;
  language: string;
  status: string;
  total_duration_seconds: number;
  average_rating?: number | null;
  rating_count?: number;
  my_rating?: number | null;
  my_sentiment?: string | null;
  cover_url?: string;
  genre?: string;
  description?: string;
  tags?: string[];
  pregen_progress?: number;
  bg_music_track_id?: string | null;
  bg_music_source?: string;
  bg_music_title?: string;
  bg_music_volume?: number;
  chapters: AudiobookChapterOut[];
}

export interface AudiobookRecommendationOut {
  audiobook: Omit<AudiobookDetailOut, "chapters">;
  genre: string;
  reason: string;
}

export async function rateAudiobookApi(
  audiobookId: string,
  payload: { rating: number; feedback_text?: string }
): Promise<{
  audiobook_id: string;
  average_rating: number | null;
  rating_count: number;
  my_rating: number;
  sentiment: string;
}> {
  const { data } = await apiClient.post(`/audiobooks/${audiobookId}/rate`, payload);
  return data;
}

export async function getAudiobookRecommendationsApi(
  audiobookId: string,
  sentiment?: "positive" | "negative"
): Promise<AudiobookRecommendationOut[]> {
  const { data } = await apiClient.get<AudiobookRecommendationOut[]>(
    `/audiobooks/${audiobookId}/recommendations`,
    { params: sentiment ? { sentiment } : undefined }
  );
  return data;
}

export async function setBookListeningWithCloneApi(params: {
  bookId: string;
  refAudio: File | Blob;
  refText: string;
  language?: string;
}): Promise<{
  audiobook: Omit<AudiobookDetailOut, "chapters">;
  clone_session_id: string;
  expires_at: string;
}> {
  const form = new FormData();
  form.append("ref_text", params.refText);
  form.append("language", params.language ?? "en");
  const filename =
    params.refAudio instanceof File ? params.refAudio.name : "sample.webm";
  form.append("ref_audio", params.refAudio, filename);
  const { data } = await apiClient.post(
    `/audiobooks/books/${params.bookId}/listening-clone`,
    form,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 180000 }
  );
  return data;
}

export interface CloneSessionOut {
  clone_session_id: string;
  expires_at: string;
  chapter_number: number;
}

export async function getAudiobookByBookApi(
  bookId: string
): Promise<AudiobookDetailOut | null> {
  try {
    const { data } = await apiClient.get<AudiobookDetailOut>(
      `/audiobooks/by-book/${bookId}`
    );
    return data;
  } catch {
    return null;
  }
}

export async function previewAudiobookNarrationApi(params: {
  text: string;
  voiceId: string;
  language?: string;
  refAudio?: File | Blob | null;
  refText?: string;
}): Promise<Blob> {
  const form = new FormData();
  form.append("text", params.text);
  form.append("voice_id", params.voiceId);
  form.append("language", params.language ?? "en");
  if (params.refAudio) {
    const filename =
      params.refAudio instanceof File ? params.refAudio.name : "sample.webm";
    form.append("ref_audio", params.refAudio, filename);
    form.append("ref_text", params.refText ?? "");
  }
  const { data } = await apiClient.post<Blob>("/audiobooks/preview", form, {
    headers: { "Content-Type": "multipart/form-data" },
    responseType: "blob",
    timeout: 120000,
  });
  return data;
}

export interface CloneProgressOut {
  percent: number;
  stage: string;
}

export async function getCloneProgressApi(
  progressId: string
): Promise<CloneProgressOut> {
  const { data } = await apiClient.get<CloneProgressOut>(
    `/audiobooks/clone-progress/${encodeURIComponent(progressId)}`
  );
  return data;
}

export async function createAudiobookCloneSessionApi(params: {
  audiobookId: string;
  chapterNumber: number;
  pageIndex?: number;
  text?: string;
  refAudio: File | Blob;
  refText: string;
  language?: string;
  progressId?: string | null;
}): Promise<CloneSessionOut> {
  const form = new FormData();
  form.append("chapter_number", String(params.chapterNumber));
  if (typeof params.pageIndex === "number") {
    form.append("page_index", String(params.pageIndex));
  }
  if (params.text !== undefined) {
    form.append("text", params.text);
  }
  form.append("ref_text", params.refText);
  form.append("language", params.language ?? "en");
  if (params.progressId) {
    form.append("progress_id", params.progressId);
  }
  const filename =
    params.refAudio instanceof File ? params.refAudio.name : "voice-sample.wav";
  form.append("ref_audio", params.refAudio, filename);

  const { data } = await apiClient.post<CloneSessionOut>(
    `/audiobooks/${params.audiobookId}/clone-session`,
    form,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 600000,
    }
  );
  return data;
}

export async function fetchAudiobookPageAudioApi(params: {
  audiobookId: string;
  chapterNumber: number;
  pageIndex: number;
  text: string;
  voiceId?: string | null;
  cloneSessionId?: string | null;
  progressId?: string | null;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { data } = await apiClient.post<Blob>(
    `/audiobooks/${params.audiobookId}/page-audio`,
    {
      chapter_number: params.chapterNumber,
      page_index: params.pageIndex,
      text: params.text,
      voice_id: params.voiceId ?? null,
      clone_session_id: params.cloneSessionId ?? null,
      progress_id: params.progressId ?? null,
    },
    {
      responseType: "blob",
      timeout: 600000,
      signal: params.signal,
    }
  );
  return data;
}

export function getAudiobookBgMusicUrl(audiobookId: string): string {
  const base = (apiClient.defaults.baseURL || "http://localhost:8000/api/v1").replace(/\/$/, "");
  return `${base}/audiobooks/${audiobookId}/bg-music`;
}

export async function setBookListeningApi(
  bookId: string,
  payload: {
    voice_id: string;
    language?: string;
    bg_music_track_id?: string | null;
    bg_music_source?: string;
    bg_music_title?: string;
    bg_music_volume?: number;
  }
): Promise<AudiobookDetailOut> {
  const { data } = await apiClient.post<AudiobookDetailOut>(
    `/audiobooks/books/${bookId}/listening`,
    {
      voice_id: payload.voice_id,
      language: payload.language ?? "en",
      bg_music_track_id: payload.bg_music_track_id ?? null,
      bg_music_source: payload.bg_music_source ?? "",
      bg_music_title: payload.bg_music_title ?? "",
      bg_music_volume: payload.bg_music_volume ?? 0.25,
    },
    { timeout: 180000 }
  );
  return data;
}

export async function disableBookListeningApi(bookId: string): Promise<void> {
  await apiClient.delete(`/audiobooks/books/${bookId}/listening`);
}
