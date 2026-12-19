import { apiClient } from "./client";
import type {
  CompleteGoogleSignupRequest,
  LoginRequest,
  PublicUserOut,
  RegisterRequest,
  TokenResponse,
  UserOut,
  UserSettingsUpdateRequest,
  UserUpdateRequest,
} from "../types/user";

export async function loginApi(payload: LoginRequest): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>("/auth/login", payload);
  return data;
}

export async function registerApi(
  payload: RegisterRequest
): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>(
    "/auth/register",
    payload
  );
  return data;
}

export async function completeGoogleSignupApi(
  payload: CompleteGoogleSignupRequest
): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>(
    "/auth/google/complete-signup",
    payload
  );
  return data;
}

export async function getMeApi(): Promise<UserOut> {
  const { data } = await apiClient.get<UserOut>("/auth/me");
  return data;
}

export async function updateProfileApi(
  payload: UserUpdateRequest
): Promise<UserOut> {
  const { data } = await apiClient.patch<UserOut>("/users/me", payload);
  return data;
}

export async function updateSettingsApi(
  payload: UserSettingsUpdateRequest
): Promise<UserOut> {
  const { data } = await apiClient.patch<UserOut>(
    "/users/me/settings",
    payload
  );
  return data;
}

export async function getPublicUserApi(
  userId: string
): Promise<PublicUserOut> {
  const { data } = await apiClient.get<PublicUserOut>(`/users/${userId}`);
  return data;
}

import { useMutation } from "@tanstack/react-query";

export function useUpdateProfileMutation() {
  return useMutation({
    mutationFn: updateProfileApi,
  });
}

export function useToggleAiMutation() {
  return useMutation({
    mutationFn: updateSettingsApi,
  });
}
