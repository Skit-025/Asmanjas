import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { ApiSchemas } from "../types/api";

export type ReviewCreateRequest = ApiSchemas["ReviewCreateRequest"];
export type ReviewUpdateRequest = ApiSchemas["ReviewUpdateRequest"];
export type ReviewOut = ApiSchemas["ReviewOut"];
export type PaginatedReviewsOut = ApiSchemas["PaginatedReviewsOut"];
export type AdminReportItemOut = ApiSchemas["AdminReportItemOut"];

export async function createReviewApi(
  bookId: string,
  payload: ReviewCreateRequest
): Promise<ReviewOut> {
  const { data } = await apiClient.post<ReviewOut>(
    `/books/${bookId}/reviews`,
    payload
  );
  return data;
}

export async function updateReviewApi(
  reviewId: string,
  payload: ReviewUpdateRequest
): Promise<ReviewOut> {
  const { data } = await apiClient.patch<ReviewOut>(
    `/reviews/${reviewId}`,
    payload
  );
  return data;
}

export async function deleteReviewApi(reviewId: string): Promise<void> {
  await apiClient.delete(`/reviews/${reviewId}`);
}

export async function reportReviewApi(
  reviewId: string,
  reason: string
): Promise<void> {
  await apiClient.post("/reports", {
    target_type: "review",
    target_id: reviewId,
    reason,
  });
}

export async function listAdminReportsApi(): Promise<AdminReportItemOut[]> {
  const { data } = await apiClient.get<AdminReportItemOut[]>("/admin/reports");
  return data;
}

export async function deleteReportedTargetApi(reportId: string): Promise<void> {
  await apiClient.delete(`/admin/reports/${reportId}/target`);
}

export async function dismissReportApi(reportId: string): Promise<void> {
  await apiClient.post(`/admin/reports/${reportId}/dismiss`);
}

export async function listBookReviewsApi(
  bookId: string,
  page = 1,
  pageSize = 10
): Promise<PaginatedReviewsOut> {
  const { data } = await apiClient.get<PaginatedReviewsOut>(
    `/library/books/${bookId}/reviews`,
    { params: { page, page_size: pageSize } }
  );
  return data;
}

export function useBookReviewsQuery(
  bookId: string | undefined,
  page = 1,
  pageSize = 10
) {
  return useQuery({
    queryKey: ["library", "reviews", bookId, page, pageSize],
    queryFn: () => listBookReviewsApi(bookId!, page, pageSize),
    enabled: Boolean(bookId),
  });
}

export function useCreateReviewMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReviewCreateRequest) =>
      createReviewApi(bookId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["library", "reviews", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "book", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "books"],
      });
    },
  });
}

export function useUpdateReviewMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      reviewId,
      payload,
    }: {
      reviewId: string;
      payload: ReviewUpdateRequest;
    }) => updateReviewApi(reviewId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["library", "reviews", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "book", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "books"],
      });
    },
  });
}

export function useDeleteReviewMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reviewId: string) => deleteReviewApi(reviewId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["library", "reviews", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "book", bookId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["library", "books"],
      });
    },
  });
}

export function useReportReviewMutation() {
  return useMutation({
    mutationFn: ({ reviewId, reason }: { reviewId: string; reason: string }) =>
      reportReviewApi(reviewId, reason),
  });
}

export function useAdminReportsQuery() {
  return useQuery({
    queryKey: ["admin", "reports"],
    queryFn: listAdminReportsApi,
  });
}

export function useAdminDeleteReportedTargetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) => deleteReportedTargetApi(reportId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useAdminDismissReportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) => dismissReportApi(reportId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
    },
  });
}
