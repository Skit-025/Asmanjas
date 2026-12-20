import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type {
  BookCreateRequest,
  BookDetailOut,
  BookOut,
  BookUpdateRequest,
} from "../types/book";

export async function createBookApi(
  payload: BookCreateRequest
): Promise<BookOut> {
  const { data } = await apiClient.post<BookOut>("/books", payload);
  return data;
}

export async function listMyBooksApi(): Promise<BookOut[]> {
  const { data } = await apiClient.get<BookOut[]>("/books/my");
  return data;
}

export async function getBookApi(bookId: string): Promise<BookDetailOut> {
  const { data } = await apiClient.get<BookDetailOut>(`/books/${bookId}`);
  return data;
}

export async function updateBookApi(
  bookId: string,
  payload: BookUpdateRequest
): Promise<BookOut> {
  const { data } = await apiClient.patch<BookOut>(`/books/${bookId}`, payload);
  return data;
}

export async function deleteBookApi(bookId: string): Promise<void> {
  await apiClient.delete(`/books/${bookId}`);
}

export async function confirmDeleteBookApi(
  bookId: string,
  password: string
): Promise<void> {
  await apiClient.post(`/books/${bookId}/confirm-delete`, { password });
}

export async function uploadBookCoverApi(file: Blob): Promise<{
  cover_url: string;
  provider: string;
  width: number;
  height: number;
}> {
  const form = new FormData();
  form.append("file", file, "cover.jpg");
  const { data } = await apiClient.post<{
    cover_url: string;
    provider: string;
    width: number;
    height: number;
  }>("/books/cover-upload", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export function useMyBooksQuery() {
  return useQuery({
    queryKey: ["books", "my"],
    queryFn: listMyBooksApi,
  });
}

export function useBookQuery(bookId: string | undefined) {
  return useQuery({
    queryKey: ["books", bookId],
    queryFn: () => getBookApi(bookId!),
    enabled: Boolean(bookId),
  });
}

export function useCreateBookMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBookApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function useUpdateBookMutation(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BookUpdateRequest) => updateBookApi(bookId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", bookId] });
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "me"] });
    },
  });
}

export function useDeleteBookMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBookApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function useConfirmDeleteBookMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookId, password }: { bookId: string; password: string }) =>
      confirmDeleteBookApi(bookId, password),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["books", "my"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}
