import type { components } from "./generated";

export type ApiSchemas = components["schemas"];

export interface BackendErrorDetail {
  code: string;
  message: string;
}

export interface BackendErrorResponse {
  error: BackendErrorDetail;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code: string,
    retryAfter?: number
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
