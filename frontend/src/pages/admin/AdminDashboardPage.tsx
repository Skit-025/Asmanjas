import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";

import { getErrorMessage } from "../../api/client";
import {
  type AdminUserOut,
  useAdminDashboardQuery,
  useAdminDeleteUserMutation,
  useAdminSuspendUserMutation,
  useAdminUsersQuery,
} from "../../api/dashboard";
import {
  CURATED_COLLECTIONS,
  CURATED_GENRES,
  STANDALONE_GENRE_PLAYLISTS,
  useAdminDeleteMusicMutation,
  useAdminMusicListQuery,
  useAdminUpdateMusicMutation,
  useAdminUploadMusicMutation,
} from "../../api/music";
import {
  type PendingCoverChangeItemOut,
  useApproveCoverChangeMutation,
  useApproveThemeChangeMutation,
  usePendingCoverChangesQuery,
  usePendingPublicationsQuery,
  usePendingThemeChangesQuery,
  useRejectCoverChangeMutation,
  useRejectThemeChangeMutation,
} from "../../api/publishing";
import { CoverCropModal } from "../../components/common/CoverCropModal";
import { getBookPageTheme } from "../../data/pageThemes";
import {
  useAdminDeleteReportedTargetMutation,
  useAdminDismissReportMutation,
  useAdminReportsQuery,
} from "../../api/reviews";
import { Button } from "../../components/common/Button";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

const PAGE_SIZE = 10;

export function AdminDashboardPage() {
  const [page, setPage] = useState(1);
  const [userSearch, setUserSearch] = useState("");
  const [userToDelete, setUserToDelete] = useState<AdminUserOut | null>(null);
  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();

  const dashQuery = useAdminDashboardQuery();
  const usersQuery = useAdminUsersQuery(userSearch, 1, 50);
  const suspendUser = useAdminSuspendUserMutation();
  const deleteUser = useAdminDeleteUserMutation();
  const pendingQuery = usePendingPublicationsQuery(page, PAGE_SIZE);
  const pendingThemeChangesQuery = usePendingThemeChangesQuery();
  const approveThemeChange = useApproveThemeChangeMutation();
  const rejectThemeChange = useRejectThemeChangeMutation();
  const pendingCoverChangesQuery = usePendingCoverChangesQuery();
  const approveCoverChange = useApproveCoverChangeMutation();
  const rejectCoverChange = useRejectCoverChangeMutation();
  const [cropCoverTarget, setCropCoverTarget] =
    useState<PendingCoverChangeItemOut | null>(null);
  const reportsQuery = useAdminReportsQuery();
  const deleteReported = useAdminDeleteReportedTargetMutation();
  const dismissReport = useAdminDismissReportMutation();

  const adminMusicQuery = useAdminMusicListQuery();
  const uploadAdminMusic = useAdminUploadMusicMutation();
  const updateAdminMusic = useAdminUpdateMusicMutation();
  const deleteAdminMusic = useAdminDeleteMusicMutation();

  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicCover, setMusicCover] = useState<File | null>(null);
  const [musicTitle, setMusicTitle] = useState("");
  const [musicArtist, setMusicArtist] = useState("");
  const [musicCollection, setMusicCollection] = useState<string>(
    CURATED_COLLECTIONS[0]
  );
  const [musicGenre, setMusicGenre] = useState<string>(CURATED_GENRES[0]);
  const [musicDesc, setMusicDesc] = useState("");
  const [musicLicense, setMusicLicense] = useState("CC0 / Public Domain");
  const [musicAllowAdd, setMusicAllowAdd] = useState(true);

  const handleUploadAdminTrack = (e: FormEvent) => {
    e.preventDefault();
    if (!musicFile) {
      showToast("Please select an audio file.", "warning");
      return;
    }
    const form = new FormData();
    form.append("file", musicFile);
    form.append("title", musicTitle.trim() || musicFile.name.replace(/\.[^.]+$/, ""));
    form.append("artist", musicArtist.trim());
    form.append("collection", musicCollection);
    form.append("genre", musicGenre);
    form.append("description", musicDesc.trim());
    form.append("license_info", musicLicense.trim() || "CC0 / Public Domain");
    form.append("allow_library_add", String(musicAllowAdd));
    form.append("publication_status", "published");
    if (musicCover) {
      form.append("cover", musicCover);
    }
    uploadAdminMusic.mutate(form, {
      onSuccess: () => {
        showToast("Track published to Admin's Choice.", "success");
        setMusicFile(null);
        setMusicCover(null);
        setMusicTitle("");
        setMusicArtist("");
        setMusicDesc("");
      },
      onError: (err) => showToast(getErrorMessage(err), "error"),
    });
  };

  if (dashQuery.isLoading || pendingQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading admin queue..." />
      </div>
    );
  }

  if (dashQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load admin dashboard"
          description={getErrorMessage(dashQuery.error)}
          action={
            <Button onClick={() => void dashQuery.refetch()}>Retry</Button>
          }
        />
      </div>
    );
  }

  const dash = dashQuery.data;
  const pending = pendingQuery.data;
  const totalPages = pending
    ? Math.max(1, Math.ceil(pending.total / pending.page_size))
    : 1;

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Editorial Review
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
          Admin Dashboard
        </h1>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <p className="text-xs font-medium text-ink-muted">Pending Review</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-warning">
            {dash?.pending_count ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <p className="text-xs font-medium text-ink-muted">Approved</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-success">
            {dash?.approved_count ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <p className="text-xs font-medium text-ink-muted">Rejected</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-danger">
            {dash?.rejected_count ?? 0}
          </p>
        </div>
      </div>

      {/* Pending Queue (Oldest First) */}
      <section aria-label="Pending publication queue">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Pending Queue (Oldest First)
          </h2>
          {pending ? (
            <span className="text-xs text-ink-muted">
              {pending.total} waiting
            </span>
          ) : null}
        </div>

        {pendingQuery.isError ? (
          <EmptyState
            title="Could not load pending queue"
            description={getErrorMessage(pendingQuery.error)}
            action={
              <Button onClick={() => void pendingQuery.refetch()}>Retry</Button>
            }
          />
        ) : !pending || pending.items.length === 0 ? (
          <EmptyState
            title="No pending submissions"
            description="All submitted books have been reviewed."
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
              {pending.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {item.book_title}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      By {item.author_name}
                      {item.genre ? ` · ${item.genre}` : ""} · Submitted{" "}
                      {new Date(item.submitted_at).toLocaleString()}
                    </p>
                  </div>
                  <Link to={`/admin/reviews/${item.id}`}>
                    <Button size="sm">Review submission</Button>
                  </Link>
                </div>
              ))}
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between pt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-ink-muted">
                  Page {page} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Pending Post-Publish Page Theme Changes */}
      <section aria-label="Pending page theme changes" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Page Theme Change Requests
            </h2>
            <p className="text-xs text-ink-muted">
              Authors of published books can request up to 2 page-theme updates with admin approval.
            </p>
          </div>
          {pendingThemeChangesQuery.data ? (
            <span className="text-xs text-ink-muted">
              {pendingThemeChangesQuery.data.length} pending
            </span>
          ) : null}
        </div>

        {pendingThemeChangesQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner label="Loading theme change requests..." />
          </div>
        ) : !pendingThemeChangesQuery.data ||
          pendingThemeChangesQuery.data.length === 0 ? (
          <EmptyState
            title="No pending theme changes"
            description="No published books are awaiting page theme approval."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {pendingThemeChangesQuery.data.map((req) => (
              <div key={req.request_id} className="space-y-3 p-5 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-base font-semibold text-ink">
                        {req.title}
                      </span>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-ink-muted">
                        Change #{req.theme_change_count + 1} of 2
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      By <strong className="text-ink">{req.author_name}</strong>{" "}
                      · {req.genre || "General"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      loading={approveThemeChange.isPending}
                      onClick={() =>
                        approveThemeChange.mutate(req.request_id, {
                          onSuccess: () =>
                            showToast("Page theme update approved!", "success"),
                          onError: (err) =>
                            showToast(getErrorMessage(err), "error"),
                        })
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={rejectThemeChange.isPending}
                      onClick={() =>
                        rejectThemeChange.mutate(
                          {
                            requestId: req.request_id,
                            reason: "Declined by admin",
                          },
                          {
                            onSuccess: () =>
                              showToast("Theme change declined.", "info"),
                            onError: (err) =>
                              showToast(getErrorMessage(err), "error"),
                          }
                        )
                      }
                    >
                      Reject
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {req.proposed_themes.map((r, idx) => {
                    const t = getBookPageTheme(r.theme_id);
                    return (
                      <span
                        key={r.id || idx}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs"
                        style={{
                          background: t.bgStyle,
                          color: t.textColor,
                          borderColor: t.borderColor,
                        }}
                      >
                        <strong>
                          pp. {r.start_page}–{r.end_page}:
                        </strong>{" "}
                        {t.name}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending Post-Publish Cover Changes */}
      <section aria-label="Pending cover changes" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Cover Change Requests
            </h2>
            <p className="text-xs text-ink-muted">
              Review new covers submitted by authors, optionally cut/fit to 5:7, and publish.
            </p>
          </div>
          {pendingCoverChangesQuery.data ? (
            <span className="text-xs text-ink-muted">
              {pendingCoverChangesQuery.data.length} pending
            </span>
          ) : null}
        </div>

        {pendingCoverChangesQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner label="Loading cover change requests..." />
          </div>
        ) : !pendingCoverChangesQuery.data ||
          pendingCoverChangesQuery.data.length === 0 ? (
          <EmptyState
            title="No pending cover changes"
            description="No books are awaiting cover approval."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {pendingCoverChangesQuery.data.map((req) => (
              <div key={req.request_id} className="space-y-3 p-5 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="flex items-center gap-2">
                      {req.current_cover_url ? (
                        <img
                          src={req.current_cover_url}
                          alt="Current cover"
                          className="h-20 w-14 rounded border border-border object-cover opacity-70"
                          title="Current Cover"
                        />
                      ) : null}
                      <span className="text-xs text-ink-muted">→</span>
                      <img
                        src={req.proposed_cover_url}
                        alt="Proposed cover"
                        className="h-24 w-16 rounded border-2 border-accent object-cover shadow-sm"
                        title="Proposed Cover"
                      />
                    </div>
                    <div>
                      <p className="font-serif text-base font-semibold text-ink">
                        {req.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        By <strong className="text-ink">{req.author_name}</strong>{" "}
                        · {req.genre || "General"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setCropCoverTarget(req)}
                    >
                      ✂ Cut &amp; Publish
                    </Button>
                    <Button
                      size="sm"
                      loading={approveCoverChange.isPending}
                      onClick={() =>
                        approveCoverChange.mutate(
                          { requestId: req.request_id },
                          {
                            onSuccess: () =>
                              showToast(
                                "New cover approved & published!",
                                "success"
                              ),
                            onError: (err) =>
                              showToast(getErrorMessage(err), "error"),
                          }
                        )
                      }
                    >
                      Approve As-Is
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={rejectCoverChange.isPending}
                      onClick={() =>
                        rejectCoverChange.mutate(
                          {
                            requestId: req.request_id,
                            reason: "Declined by admin",
                          },
                          {
                            onSuccess: () =>
                              showToast("Cover change declined.", "info"),
                            onError: (err) =>
                              showToast(getErrorMessage(err), "error"),
                          }
                        )
                      }
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CoverCropModal
        open={Boolean(cropCoverTarget)}
        initialCoverUrl={cropCoverTarget?.proposed_cover_url ?? ""}
        confirmLabel="Cut & Publish Cover"
        title={`Cut & Publish Cover — ${cropCoverTarget?.title ?? ""}`}
        onConfirm={async (croppedUrl) => {
          if (!cropCoverTarget) return;
          await approveCoverChange.mutateAsync({
            requestId: cropCoverTarget.request_id,
            coverUrl: croppedUrl,
          });
          showToast("Cropped cover approved & published!", "success");
        }}
        onClose={() => setCropCoverTarget(null)}
      />

      {/* Reported Reviews & Comments */}
      <section aria-label="Reported reviews and comments" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Reported Reviews & Comments
            </h2>
            <p className="text-xs text-ink-muted">
              Review user reports and remove offending content or dismiss false flags.
            </p>
          </div>
          {reportsQuery.data ? (
            <span className="text-xs text-ink-muted">
              {reportsQuery.data.length} open
            </span>
          ) : null}
        </div>

        {reportsQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner label="Loading reports..." />
          </div>
        ) : reportsQuery.isError ? (
          <EmptyState
            title="Could not load reports"
            description={getErrorMessage(reportsQuery.error)}
            action={
              <Button onClick={() => void reportsQuery.refetch()}>Retry</Button>
            }
          />
        ) : !reportsQuery.data || reportsQuery.data.length === 0 ? (
          <EmptyState
            title="No open reports"
            description="No reviews or comments are currently flagged for moderation."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {reportsQuery.data.map((rep) => (
              <div key={rep.id} className="space-y-3 p-5 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-warning">
                        {rep.target_type}
                      </span>
                      {rep.book_title ? (
                        <span className="font-serif text-sm font-semibold text-ink">
                          {rep.book_title}
                        </span>
                      ) : null}
                      {rep.target_rating !== null && rep.target_rating !== undefined ? (
                        <span className="text-xs text-warning">
                          {"★".repeat(rep.target_rating)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Reported by <strong className="text-ink">{rep.reporter_name}</strong>{" "}
                      · Reason: <span className="text-ink">{rep.reason}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={dismissReport.isPending}
                      onClick={() =>
                        dismissReport.mutate(rep.id, {
                          onSuccess: () => showToast("Report dismissed.", "info"),
                          onError: (err) =>
                            showToast(getErrorMessage(err), "error"),
                        })
                      }
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={deleteReported.isPending}
                      onClick={() =>
                        deleteReported.mutate(rep.id, {
                          onSuccess: () =>
                            showToast("Reported content removed.", "success"),
                          onError: (err) =>
                            showToast(getErrorMessage(err), "error"),
                        })
                      }
                    >
                      Delete {rep.target_type}
                    </Button>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-bg p-3 text-sm text-ink">
                  {rep.target_text ? (
                    <p className="whitespace-pre-wrap">{rep.target_text}</p>
                  ) : (
                    <p className="italic text-ink-muted">
                      (Content already deleted or empty)
                    </p>
                  )}
                  {rep.target_author_name ? (
                    <p className="mt-1 text-xs text-ink-muted">
                      Posted by {rep.target_author_name}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Admin's Choice Music Catalogue */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-ink">
            Admin&apos;s Choice Music Catalogue
          </h2>
          <p className="text-sm text-ink-muted">
            Upload, publish, unpublish, or remove curated tracks for Studio authors.
          </p>
        </div>

        <form
          onSubmit={handleUploadAdminTrack}
          className="grid gap-3 rounded-xl border border-border bg-surface p-5 shadow-sm sm:grid-cols-2"
        >
          <div>
            <label className="block text-xs font-medium text-ink">
              Audio File (MP3, WAV, M4A, OGG, FLAC)
            </label>
            <input
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setMusicFile(f);
                if (f && !musicTitle.trim()) {
                  setMusicTitle(f.name.replace(/\.[^.]+$/, ""));
                }
              }}
              className="mt-1 block w-full text-xs text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink">
              Cover Artwork (optional)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setMusicCover(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-ink"
            />
          </div>
          <input
            type="text"
            value={musicTitle}
            onChange={(e) => setMusicTitle(e.target.value)}
            placeholder="Track title"
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
          <input
            type="text"
            value={musicArtist}
            onChange={(e) => setMusicArtist(e.target.value)}
            placeholder="Artist name"
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
          <select
            value={musicCollection}
            onChange={(e) => setMusicCollection(e.target.value)}
            aria-label="Curated collection"
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          >
            {[...CURATED_COLLECTIONS, ...STANDALONE_GENRE_PLAYLISTS].map((col) => (
              <option key={col} value={col}>
                {col}
              </option>
            ))}
          </select>
          <select
            value={musicGenre}
            onChange={(e) => setMusicGenre(e.target.value)}
            aria-label="Curated genre"
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          >
            {CURATED_GENRES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={musicLicense}
            onChange={(e) => setMusicLicense(e.target.value)}
            placeholder="License (e.g. CC0 / Public Domain)"
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
          />
          <input
            type="text"
            value={musicDesc}
            onChange={(e) => setMusicDesc(e.target.value)}
            placeholder="Short description..."
            className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink sm:col-span-2"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={musicAllowAdd}
                onChange={(e) => setMusicAllowAdd(e.target.checked)}
              />
              Allow users to add to My Library
            </label>
            <Button type="submit" loading={uploadAdminMusic.isPending}>
              Upload &amp; Publish Track
            </Button>
          </div>
        </form>

        {(adminMusicQuery.data?.items ?? []).length > 0 ? (
          <div className="space-y-2.5">
            {adminMusicQuery.data?.items.map((tr) => (
              <div
                key={tr.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-serif text-sm font-semibold text-ink">
                    {tr.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {tr.artist || "Asmanjas"} · {tr.genre} ·{" "}
                    {tr.publication_status}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      updateAdminMusic.mutate({
                        trackId: tr.id,
                        payload: {
                          publication_status:
                            tr.publication_status === "published"
                              ? "unpublished"
                              : "published",
                        },
                      })
                    }
                  >
                    {tr.publication_status === "published"
                      ? "Unpublish"
                      : "Publish"}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      deleteAdminMusic.mutate(tr.id, {
                        onSuccess: () => showToast("Track removed.", "info"),
                      })
                    }
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* User Management */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">
              User Management
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Suspend or permanently delete user accounts.
            </p>
          </div>
          <input
            type="search"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search users by name or email..."
            className="w-full max-w-xs rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        {usersQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner label="Loading users..." />
          </div>
        ) : (usersQuery.data?.items ?? []).length === 0 ? (
          <EmptyState
            title="No matching users"
            description="No user accounts matched your search."
          />
        ) : (
          <div className="space-y-2.5">
            {usersQuery.data?.items.map((u) => {
              const isSelf = currentAdmin?.id === u.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-serif text-sm font-semibold text-ink">
                        {u.name}
                      </p>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                        {u.role}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          u.is_suspended
                            ? "bg-danger/15 text-danger"
                            : "bg-success/15 text-success"
                        }`}
                      >
                        {u.is_suspended ? "Suspended" : "Active"}
                      </span>
                    </div>
                    <p className="truncate text-xs text-ink-muted">
                      {u.email} · Joined{" "}
                      {new Date(u.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isSelf || suspendUser.isPending}
                      onClick={() =>
                        suspendUser.mutate(
                          { userId: u.id, suspended: !u.is_suspended },
                          {
                            onSuccess: () =>
                              showToast(
                                u.is_suspended
                                  ? `${u.name} unsuspended.`
                                  : `${u.name} suspended.`,
                                "info"
                              ),
                            onError: (err) =>
                              showToast(getErrorMessage(err), "error"),
                          }
                        )
                      }
                    >
                      {u.is_suspended ? "Unsuspend" : "Suspend"}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={isSelf || deleteUser.isPending}
                      onClick={() => setUserToDelete(u)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(userToDelete)}
        title="Delete user account"
        message={`Permanently delete ${userToDelete?.name ?? "this user"} (${userToDelete?.email ?? ""}) and all of their data? This cannot be undone.`}
        confirmLabel="Delete user"
        danger
        loading={deleteUser.isPending}
        onClose={() => setUserToDelete(null)}
        onConfirm={() => {
          if (!userToDelete) return;
          deleteUser.mutate(userToDelete.id, {
            onSuccess: () => {
              showToast(`${userToDelete.name} deleted.`, "info");
              setUserToDelete(null);
            },
            onError: (err) => showToast(getErrorMessage(err), "error"),
          });
        }}
      />
    </div>
  );
}
