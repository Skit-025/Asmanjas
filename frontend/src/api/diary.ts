import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";

export interface DiaryEntryOut {
  id: string;
  title: string;
  entry_date: string;
  mood: string;
  tags: string[];
  content: Record<string, unknown>;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface DiaryEntryCreateRequest {
  title?: string;
  entry_date?: string;
  mood?: string;
  tags?: string[];
  content?: Record<string, unknown>;
}

export interface DiaryEntryUpdateRequest {
  title?: string;
  entry_date?: string;
  mood?: string;
  tags?: string[];
  content?: Record<string, unknown>;
}

export async function listDiaryEntriesApi(params?: {
  q?: string;
  tag?: string;
  from_date?: string;
  to_date?: string;
}): Promise<DiaryEntryOut[]> {
  const { data } = await apiClient.get<DiaryEntryOut[]>("/diary", { params });
  return data;
}

export async function createDiaryEntryApi(
  payload: DiaryEntryCreateRequest
): Promise<DiaryEntryOut> {
  const { data } = await apiClient.post<DiaryEntryOut>("/diary", payload);
  return data;
}

export async function updateDiaryEntryApi(
  entryId: string,
  payload: DiaryEntryUpdateRequest
): Promise<DiaryEntryOut> {
  const { data } = await apiClient.patch<DiaryEntryOut>(
    `/diary/${entryId}`,
    payload
  );
  return data;
}

export async function autosaveDiaryContentApi(
  entryId: string,
  content: Record<string, unknown>
): Promise<{ word_count: number; updated_at: string }> {
  const { data } = await apiClient.put<{ word_count: number; updated_at: string }>(
    `/diary/${entryId}/content`,
    { content }
  );
  return data;
}

export async function deleteDiaryEntryApi(entryId: string): Promise<void> {
  await apiClient.delete(`/diary/${entryId}`);
}

export function useDiaryEntriesQuery(params?: {
  q?: string;
  tag?: string;
  from_date?: string;
  to_date?: string;
}) {
  return useQuery({
    queryKey: ["diary", params?.q ?? "", params?.tag ?? "", params?.from_date ?? "", params?.to_date ?? ""],
    queryFn: () => listDiaryEntriesApi(params),
  });
}

export function useCreateDiaryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createDiaryEntryApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diary"] });
    },
  });
}

export function useUpdateDiaryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      entryId,
      payload,
    }: {
      entryId: string;
      payload: DiaryEntryUpdateRequest;
    }) => updateDiaryEntryApi(entryId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diary"] });
    },
  });
}

export function useDeleteDiaryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteDiaryEntryApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diary"] });
    },
  });
}
