import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

import { ApiClientError, BackendErrorResponse } from "../types/api";

const TOKEN_STORAGE_KEY = "asmanjas_access_token";
const CURATED_UNLOCK_KEY = "asmanjas_curated_unlock_token";

let unauthorizedHandler: (() => void) | null = null;

export function getCuratedUnlockToken(): string | null {
  try {
    return window.sessionStorage.getItem(CURATED_UNLOCK_KEY);
  } catch {
    return null;
  }
}

export function setCuratedUnlockToken(token: string): void {
  try {
    window.sessionStorage.setItem(CURATED_UNLOCK_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

export function clearCuratedUnlockToken(): void {
  try {
    window.sessionStorage.removeItem(CURATED_UNLOCK_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearAuthToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  clearCuratedUnlockToken();
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function normalizeAxiosError(error: AxiosError<unknown>): ApiClientError {
  if (error.response) {
    const status = error.response.status;
    const data = error.response.data;
    const retryHeader = error.response.headers?.["retry-after"];
    const retryAfter =
      typeof retryHeader === "string" && /^\d+$/.test(retryHeader)
        ? Number.parseInt(retryHeader, 10)
        : undefined;

    if (
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof (data as BackendErrorResponse).error === "object" &&
      (data as BackendErrorResponse).error !== null
    ) {
      const errObj = (data as BackendErrorResponse).error;
      return new ApiClientError(
        errObj.message || "Request failed",
        status,
        errObj.code || `http_${status}`,
        retryAfter
      );
    }

    return new ApiClientError(
      error.message || "Request failed",
      status,
      `http_${status}`,
      retryAfter
    );
  }

  if (error.request) {
    return new ApiClientError(
      "Unable to reach the server. Please check your connection.",
      0,
      "network_error"
    );
  }

  return new ApiClientError(
    error.message || "Unexpected request error",
    0,
    "client_error"
  );
}

const baseURL =
  import.meta.env.VITE_API_URL?.trim() || "http://localhost:8000/api/v1";

export const apiClient = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const unlockToken = getCuratedUnlockToken();
  if (unlockToken) {
    config.headers["X-Curated-Unlock-Token"] = unlockToken;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<unknown>) => {
    const normalized = normalizeAxiosError(error);
    const requestUrl = error.config?.url ?? "";
    const isAuthAttempt =
      requestUrl.includes("/auth/login") || requestUrl.includes("/auth/register");

    if (normalized.status === 401 && !isAuthAttempt) {
      clearAuthToken();
      if (unauthorizedHandler) {
        unauthorizedHandler();
      } else if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }

    return Promise.reject(normalized);
  }
);

function humanizeErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  if (/^query\.sort\b/i.test(trimmed) || /^sort:/i.test(trimmed)) {
    return "Please select a valid sort option (Top rated, Newest, Oldest, Title A–Z, or Title Z–A).";
  }
  return trimmed.replace(/^(query|body|path)\./i, "");
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return humanizeErrorMessage(error.message);
  }
  if (error instanceof Error) {
    return humanizeErrorMessage(error.message);
  }
  return "Something went wrong. Please try again.";
}
