import { useEffect, useRef, useState, FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { getVoiceLabel, previewAudiobookNarrationApi } from "../../api/audiobooks";
import { useDeleteBookMutation } from "../../api/books";
import { apiClient, getErrorMessage } from "../../api/client";
import {
  useApprovePublicationMutation,
  usePublicationDetailQuery,
  useRejectPublicationMutation,
} from "../../api/publishing";
import { VoiceSelectorPanel } from "../../components/audiobooks/VoiceSelectorPanel";
import { Button } from "../../components/common/Button";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { CoverCropModal } from "../../components/common/CoverCropModal";
import { EmptyState } from "../../components/common/EmptyState";
import { Modal } from "../../components/common/Modal";
import { Spinner } from "../../components/common/Spinner";
import { StatusBadge } from "../../components/common/StatusBadge";
import { TiptapEditor } from "../../components/editor/TiptapEditor";
import { useToast } from "../../context/ToastContext";
import type { TiptapJson } from "../../hooks/useAutosave";
import { ApiClientError } from "../../types/api";

const MAX_REASON_CHARS = 2000;

export function AdminReviewPage() {
  const { requestId = "" } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const detailQuery = usePublicationDetailQuery(requestId);
  const approveMutation = useApprovePublicationMutation(requestId);
  const rejectMutation = useRejectPublicationMutation(requestId);
  const deleteBook = useDeleteBookMutation();

  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [deleteBookConfirmOpen, setDeleteBookConfirmOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [adminAbEnabled, setAdminAbEnabled] = useState(false);
  const [adminAbVoice, setAdminAbVoice] = useState("female_narrator");
  const [adminBgVolume, setAdminBgVolume] = useState(0.25);
  const [adminPreviewLoading, setAdminPreviewLoading] = useState(false);
  const [adminPreviewUrl, setAdminPreviewUrl] = useState<string | null>(null);
  const [adminBgUrl, setAdminBgUrl] = useState<string | null>(null);
  const adminBgAudioRef = useRef<HTMLAudioElement | null>(null);
  const [adminCoverUrl, setAdminCoverUrl] = useState("");
  const [coverCropOpen, setCoverCropOpen] = useState(false);

  useEffect(() => {
    if (detailQuery.data) {
      setAdminAbEnabled(Boolean(detailQuery.data.audiobook_enabled));
      setAdminAbVoice(detailQuery.data.audiobook_voice_id || "female_narrator");
      setAdminBgVolume(
        typeof detailQuery.data.bg_music_volume === "number"
          ? detailQuery.data.bg_music_volume
          : 0.25
      );
      setAdminCoverUrl(detailQuery.data.cover_url || "");
    }
  }, [detailQuery.data]);

  if (detailQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading submission..." />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load submission"
          description={
            detailQuery.isError
              ? getErrorMessage(detailQuery.error)
              : "Submission not found."
          }
          action={
            <Link to="/admin">
              <Button>Back to Admin Queue</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const detail = detailQuery.data;
  const chapters = detail.chapters;
  const activeChapter = chapters[selectedChapterIdx] ?? chapters[0] ?? null;
  const isPending = detail.status === "pending";

  const handleReviewError = (err: unknown) => {
    if (err instanceof ApiClientError && err.status === 409) {
      showToast(
        "This submission was already reviewed. Refreshing details.",
        "warning"
      );
      void detailQuery.refetch();
      return;
    }
    showToast(getErrorMessage(err), "error");
  };

  const handleAdminPreviewMix = async () => {
    if (!detail) return;
    setAdminPreviewLoading(true);
    try {
      const sampleText = `Welcome to ${detail.title}. This is a preview of the narration and background music mix.`;
      const narPromise = previewAudiobookNarrationApi({
        text: sampleText,
        voiceId: adminAbVoice,
        language: detail.audiobook_language || "en",
      });
      const bgPromise = detail.bg_music_track_id
        ? apiClient
            .get<Blob>(`/admin/publications/${requestId}/bg-music`, {
              responseType: "blob",
            })
            .then((res) => res.data)
        : Promise.resolve(null);

      const [narBlob, bgBlob] = await Promise.all([narPromise, bgPromise]);
      if (adminPreviewUrl) URL.revokeObjectURL(adminPreviewUrl);
      setAdminPreviewUrl(URL.createObjectURL(narBlob));
      if (bgBlob) {
        if (adminBgUrl) URL.revokeObjectURL(adminBgUrl);
        setAdminBgUrl(URL.createObjectURL(bgBlob));
      }
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setAdminPreviewLoading(false);
    }
  };

  const handleConfirmApprove = () => {
    approveMutation.mutate(
      {
        audiobook_enabled: adminAbEnabled,
        audiobook_voice_id: adminAbVoice,
        audiobook_language: detail.audiobook_language || "en",
        cover_url:
          adminCoverUrl && adminCoverUrl !== detail.cover_url
            ? adminCoverUrl
            : undefined,
        bg_music_volume: detail.bg_music_track_id ? adminBgVolume : undefined,
      },
      {
        onSuccess: () => {
          setApproveConfirmOpen(false);
          showToast("Book approved and published to the library.", "success");
          navigate("/admin", { replace: true });
        },
        onError: (err) => {
          setApproveConfirmOpen(false);
          handleReviewError(err);
        },
      }
    );
  };

  const handleSubmitReject = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      return;
    }
    rejectMutation.mutate(
      { reason: trimmed },
      {
        onSuccess: () => {
          setRejectModalOpen(false);
          setRejectReason("");
          showToast("Submission rejected with feedback.", "info");
          navigate("/admin", { replace: true });
        },
        onError: (err) => {
          setRejectModalOpen(false);
          handleReviewError(err);
        },
      }
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <Link
            to="/admin"
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            ← Back to Admin Queue
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-3xl font-semibold text-ink">
              {detail.title}
            </h1>
            <StatusBadge status={detail.status} />
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            By <span className="font-medium text-ink">{detail.author_name}</span>
            {detail.genre ? ` · ${detail.genre}` : ""} · Submitted{" "}
            {new Date(detail.submitted_at).toLocaleString()}
          </p>
          {detail.description ? (
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-ink-muted">
              {detail.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isPending ? (
            <>
              <Button
                variant="danger"
                onClick={() => setRejectModalOpen(true)}
              >
                Reject
              </Button>
              <Button onClick={() => setApproveConfirmOpen(true)}>
                Approve & Publish
              </Button>
            </>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => setDeleteBookConfirmOpen(true)}
          >
            Delete Book
          </Button>
        </div>
      </div>

      {detail.author_note || adminCoverUrl || detail.cover_url ? (
        <div className="flex flex-wrap items-start gap-5 rounded-xl border border-border bg-surface p-5 shadow-sm">
          {adminCoverUrl || detail.cover_url ? (
            <div className="flex flex-col items-center gap-2">
              <img
                src={adminCoverUrl || detail.cover_url}
                alt={`${detail.title} cover`}
                className="aspect-[5/7] w-28 shrink-0 rounded-lg border border-border object-cover shadow-sm"
              />
              {isPending ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setCoverCropOpen(true)}
                >
                  ✂ Cut Cover
                </Button>
              ) : null}
            </div>
          ) : null}
          {detail.author_note ? (
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                Author&apos;s Note for Admin
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                {detail.author_note}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {!isPending && detail.reason ? (
        <div className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <strong>Rejection reason:</strong> {detail.reason}
        </div>
      ) : null}

      {/* Reader-style Chapter Review */}
      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <aside className="rounded-xl border border-border bg-surface p-3">
          <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Chapters ({chapters.length})
          </h2>
          <ul className="space-y-1">
            {chapters.map((ch, idx) => (
              <li key={ch.id}>
                <button
                  type="button"
                  onClick={() => setSelectedChapterIdx(idx)}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                    idx === selectedChapterIdx
                      ? "bg-accent/10 font-medium text-accent"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {ch.position}. {ch.title}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="rounded-xl border border-border bg-surface p-6 sm:p-8">
          {activeChapter ? (
            <>
              <div className="border-b border-border pb-4">
                <p className="text-xs uppercase tracking-wider text-ink-muted">
                  Chapter {activeChapter.position} · {activeChapter.word_count}{" "}
                  {activeChapter.word_count === 1 ? "word" : "words"}
                </p>
                <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
                  {activeChapter.title}
                </h3>
              </div>

              <TiptapEditor
                chapterId={activeChapter.id}
                initialContent={activeChapter.content as TiptapJson}
                isLocked
                onContentChange={() => {}}
              />

              <div className="mt-4 flex justify-between border-t border-border pt-4">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={selectedChapterIdx <= 0}
                  onClick={() =>
                    setSelectedChapterIdx((idx) => Math.max(0, idx - 1))
                  }
                >
                  ← Previous chapter
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={selectedChapterIdx >= chapters.length - 1}
                  onClick={() =>
                    setSelectedChapterIdx((idx) =>
                      Math.min(chapters.length - 1, idx + 1)
                    )
                  }
                >
                  Next chapter →
                </Button>
              </div>
            </>
          ) : (
            <EmptyState title="No chapters in this submission" />
          )}
        </section>
      </div>

      <Modal
        open={approveConfirmOpen}
        onClose={() => {
          if (!approveMutation.isPending) {
            setApproveConfirmOpen(false);
          }
        }}
        title="Approve & publish book"
        description={`Approve "${detail.title}"? This creates an immutable published edition in the public library.`}
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">
                  Enable Audiobook Listening
                </p>
                <p className="text-xs text-ink-muted">
                  {detail.audiobook_enabled
                    ? `Author's Choice: ${getVoiceLabel(detail.audiobook_voice_id || "female_narrator")}`
                    : "Author did not enable audiobook. As admin, you can enable it with Admin's Choice."}
                </p>
              </div>
              <input
                type="checkbox"
                checked={adminAbEnabled}
                onChange={(e) => setAdminAbEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
            </label>

            {adminAbEnabled ? (
              <div className="space-y-3">
                <VoiceSelectorPanel
                  selectedVoice={adminAbVoice}
                  onSelectVoice={setAdminAbVoice}
                  language={detail.audiobook_language || "en"}
                  allowClone={false}
                  isCloneMode={false}
                  onToggleCloneMode={() => {}}
                  refAudio={null}
                  onChangeRefAudio={() => {}}
                  refText=""
                  onChangeRefText={() => {}}
                />
                {detail.bg_music_track_id ? (
                  <div className="space-y-2 rounded-lg border border-border bg-bg p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">
                        ♪ Background Music: {detail.bg_music_title || "Uploaded Track"}
                      </span>
                      <span className="font-semibold text-accent">
                        {Math.round(adminBgVolume * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-ink-muted">
                        Volume Soundbar:
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(adminBgVolume * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100;
                          setAdminBgVolume(v);
                          if (adminBgAudioRef.current) {
                            adminBgAudioRef.current.volume = v;
                          }
                        }}
                        className="h-1.5 flex-1 cursor-pointer accent-[var(--color-accent)]"
                      />
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={adminPreviewLoading}
                    onClick={() => void handleAdminPreviewMix()}
                  >
                    {detail.bg_music_track_id
                      ? "Preview Mix (Narration + Background)"
                      : "Preview Narration"}
                  </Button>
                  <audio ref={adminBgAudioRef} src={adminBgUrl ?? undefined} loop className="hidden" />
                  {adminPreviewUrl ? (
                    <audio
                      controls
                      src={adminPreviewUrl}
                      onPlay={() => {
                        const bg = adminBgAudioRef.current;
                        if (bg && adminBgUrl) {
                          bg.volume = adminBgVolume;
                          void bg.play().catch(() => {});
                        }
                      }}
                      onPause={() => {
                        adminBgAudioRef.current?.pause();
                      }}
                      onEnded={() => {
                        adminBgAudioRef.current?.pause();
                      }}
                      className="h-9 max-w-full flex-1"
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setApproveConfirmOpen(false)}
              disabled={approveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              loading={approveMutation.isPending}
              onClick={handleConfirmApprove}
            >
              Approve &amp; Publish
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={rejectModalOpen}
        onClose={() => {
          if (!rejectMutation.isPending) {
            setRejectModalOpen(false);
          }
        }}
        title="Reject submission"
        description="Provide clear feedback so the author can revise and resubmit."
      >
        <form onSubmit={handleSubmitReject} className="space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="reject-reason"
                className="block text-sm font-medium text-ink"
              >
                Reason (required)
              </label>
              <span className="text-xs text-ink-muted">
                {rejectReason.length} / {MAX_REASON_CHARS}
              </span>
            </div>
            <textarea
              id="reject-reason"
              rows={4}
              maxLength={MAX_REASON_CHARS}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain what needs to be revised..."
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={rejectMutation.isPending}
              onClick={() => setRejectModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={!rejectReason.trim()}
              loading={rejectMutation.isPending}
            >
              Reject submission
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteBookConfirmOpen}
        onClose={() => setDeleteBookConfirmOpen(false)}
        onConfirm={() => {
          deleteBook.mutate(detail.book_id, {
            onSuccess: () => {
              setDeleteBookConfirmOpen(false);
              showToast(`"${detail.title}" deleted.`, "success");
              navigate("/admin", { replace: true });
            },
            onError: (err) => {
              showToast(getErrorMessage(err), "error");
            },
          });
        }}
        title="Delete book (Admin)"
        message={`Permanently delete "${detail.title}" by ${detail.author_name}? This cannot be undone.`}
        confirmLabel="Delete book"
        danger
        loading={deleteBook.isPending}
      />

      <CoverCropModal
        open={coverCropOpen}
        initialCoverUrl={adminCoverUrl || detail.cover_url}
        confirmLabel="Cut & Use Cover"
        onConfirm={(croppedUrl) => {
          setAdminCoverUrl(croppedUrl);
          showToast(
            "Cover cropped! Click 'Approve & Publish' to publish with this cover.",
            "success"
          );
        }}
        onClose={() => setCoverCropOpen(false)}
      />
    </div>
  );
}
