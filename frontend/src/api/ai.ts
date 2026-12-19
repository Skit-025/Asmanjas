import { useMutation } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { ApiSchemas } from "../types/api";

export type AiTextRequest = ApiSchemas["AiTextRequest"];
export type AiTextResponse = ApiSchemas["AiTextResponse"];
export type AiMode =
  | "grammar"
  | "improve"
  | "hindi_translate"
  | "hindi_enhance"
  | "fix_transcript";

export const AI_MAX_INPUT_CHARS = 5000;

export async function aiGrammarApi(
  payload: AiTextRequest
): Promise<AiTextResponse> {
  const { data } = await apiClient.post<AiTextResponse>("/ai/grammar", payload, {
    timeout: 90000,
  });
  return data;
}

export async function aiImproveApi(
  payload: AiTextRequest
): Promise<AiTextResponse> {
  const { data } = await apiClient.post<AiTextResponse>("/ai/improve", payload, {
    timeout: 90000,
  });
  return data;
}

export async function aiFixTranscriptApi(
  payload: AiTextRequest
): Promise<AiTextResponse> {
  const { data } = await apiClient.post<AiTextResponse>(
    "/ai/fix-transcript",
    payload,
    { timeout: 90000 }
  );
  return data;
}

export async function aiHindiTranslateApi(
  payload: AiTextRequest
): Promise<AiTextResponse> {
  const { data } = await apiClient.post<AiTextResponse>(
    "/ai/hindi-translate",
    payload,
    { timeout: 90000 }
  );
  return data;
}

export async function aiHindiEnhanceApi(
  payload: AiTextRequest
): Promise<AiTextResponse> {
  const { data } = await apiClient.post<AiTextResponse>(
    "/ai/hindi-enhance",
    payload,
    { timeout: 90000 }
  );
  return data;
}

export function useAiGrammarMutation() {
  return useMutation({
    mutationFn: aiGrammarApi,
  });
}

export function useAiImproveMutation() {
  return useMutation({
    mutationFn: aiImproveApi,
  });
}

export function useAiFixTranscriptMutation() {
  return useMutation({
    mutationFn: aiFixTranscriptApi,
  });
}

export function useAiHindiTranslateMutation() {
  return useMutation({
    mutationFn: aiHindiTranslateApi,
  });
}

export function useAiHindiEnhanceMutation() {
  return useMutation({
    mutationFn: aiHindiEnhanceApi,
  });
}
