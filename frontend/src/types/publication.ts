import type { ApiSchemas } from "./api";

export type PublicationRequestOut = ApiSchemas["PublicationRequestOut"];
export type PendingPublicationItemOut =
  ApiSchemas["PendingPublicationItemOut"];
export type PaginatedPendingPublicationsOut =
  ApiSchemas["PaginatedPendingPublicationsOut"];
export type PublicationDetailOut = ApiSchemas["PublicationDetailOut"] & {
  audiobook_enabled?: boolean;
  audiobook_voice_id?: string;
  audiobook_language?: string;
  bg_music_track_id?: string | null;
  bg_music_source?: string;
  bg_music_title?: string;
  bg_music_volume?: number;
};
export type PublishedEditionOut = ApiSchemas["PublishedEditionOut"];
export type PublicationRejectRequest = ApiSchemas["PublicationRejectRequest"];
