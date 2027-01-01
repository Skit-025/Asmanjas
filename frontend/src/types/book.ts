import type { ApiSchemas } from "./api";
import type { PageThemeRange } from "../data/pageThemes";

export type BookOut = ApiSchemas["BookOut"] & {
  page_themes?: PageThemeRange[];
  theme_change_count?: number;
  pending_theme_change?: boolean;
  pending_cover_change?: boolean;
  language?: string;
  source_book_id?: string | null;
};
export type BookDetailOut = ApiSchemas["BookDetailOut"] & {
  page_themes?: PageThemeRange[];
  theme_change_count?: number;
  pending_theme_change?: boolean;
  pending_cover_change?: boolean;
  language?: string;
  source_book_id?: string | null;
};
export type BookCreateRequest = ApiSchemas["BookCreateRequest"] & {
  page_themes?: PageThemeRange[];
};
export type BookUpdateRequest = ApiSchemas["BookUpdateRequest"] & {
  page_themes?: PageThemeRange[];
};
export type DashboardRecentBookOut = ApiSchemas["DashboardRecentBookOut"];
export type UserDashboardOut = ApiSchemas["UserDashboardOut"];
export type AdminDashboardOut = ApiSchemas["AdminDashboardOut"];

export type BookStatus = "draft" | "pending_review" | "published" | "rejected";
