import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "./client";
import type { AdminDashboardOut, UserDashboardOut } from "../types/book";

export interface AdminUserOut {
  id: string;
  name: string;
  email: string;
  role: string;
  is_suspended: boolean;
  created_at: string;
}

export interface PaginatedAdminUsersOut {
  items: AdminUserOut[];
  total: number;
  page: number;
  page_size: number;
}

export async function getMyDashboardApi(): Promise<UserDashboardOut> {
  const { data } = await apiClient.get<UserDashboardOut>("/dashboard/me");
  return data;
}

export async function getAdminDashboardApi(): Promise<AdminDashboardOut> {
  const { data } = await apiClient.get<AdminDashboardOut>("/admin/dashboard");
  return data;
}

export function useMyDashboardQuery() {
  return useQuery({
    queryKey: ["dashboard", "me"],
    queryFn: getMyDashboardApi,
  });
}

export function useAdminDashboardQuery() {
  return useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: getAdminDashboardApi,
  });
}

export function useAdminUsersQuery(q = "", page = 1, pageSize = 20) {
  return useQuery({
    queryKey: ["admin", "users", { q, page, pageSize }],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedAdminUsersOut>(
        "/admin/users",
        {
          params: { q: q.trim() || undefined, page, page_size: pageSize },
        }
      );
      return data;
    },
  });
}

export function useAdminSuspendUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      suspended,
    }: {
      userId: string;
      suspended: boolean;
    }) => {
      const { data } = await apiClient.patch<AdminUserOut>(
        `/admin/users/${userId}/suspend`,
        { suspended }
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });
}

export function useAdminDeleteUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await apiClient.delete(`/admin/users/${userId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
    },
  });
}
