import { useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";

import { getErrorMessage } from "../../api/client";
import { uploadPersonalMusicApi } from "../../api/music";
import { useToast } from "../../context/ToastContext";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";

export interface MusicUploadDialogProps {
  open: boolean;
  onClose: () => void;
}

export function MusicUploadDialog({ open, onClose }: MusicUploadDialogProps) {
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [album, setAlbum] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const reset = () => {
    setAudioFile(null);
    setCoverFile(null);
    setTitle("");
    setArtist("");
    setAlbum("");
    setRightsConfirmed(false);
    setProgress(0);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      showToast("Please select an audio file to upload.", "warning");
      return;
    }
    if (!rightsConfirmed) {
      showToast(
        "Please confirm you have the rights to upload and use this audio.",
        "warning"
      );
      return;
    }

    const form = new FormData();
    form.append("file", audioFile);
    form.append("title", title.trim() || audioFile.name.replace(/\.[^.]+$/, ""));
    form.append("artist", artist.trim());
    form.append("album", album.trim());
    form.append("rights_confirmed", "true");
    if (coverFile) {
      form.append("cover", coverFile);
    }

    setUploading(true);
    setProgress(0);
    try {
      await uploadPersonalMusicApi(form, setProgress);
      await qc.invalidateQueries({ queryKey: ["music", "library"] });
      showToast("Track uploaded to My Library.", "success");
      reset();
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!uploading) {
          reset();
          onClose();
        }
      }}
      title="Upload Personal Music"
      description="Your uploaded tracks stay private to your account. Supported: MP3, WAV, M4A/AAC, OGG, FLAC (max 25 MB)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="upload-audio-file"
            className="block text-sm font-medium text-ink"
          >
            Audio File
          </label>
          <input
            id="upload-audio-file"
            type="file"
            accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setAudioFile(f);
              if (f && !title.trim()) {
                setTitle(f.name.replace(/\.[^.]+$/, ""));
              }
            }}
            className="mt-1 block w-full text-xs text-ink file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-muted file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="upload-track-title"
              className="block text-sm font-medium text-ink"
            >
              Title
            </label>
            <input
              id="upload-track-title"
              type="text"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Track title"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="upload-track-artist"
              className="block text-sm font-medium text-ink"
            >
              Artist
            </label>
            <input
              id="upload-track-artist"
              type="text"
              maxLength={120}
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="Artist name"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="upload-track-album"
              className="block text-sm font-medium text-ink"
            >
              Album (optional)
            </label>
            <input
              id="upload-track-album"
              type="text"
              maxLength={160}
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder="Album"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="upload-track-cover"
              className="block text-sm font-medium text-ink"
            >
              Cover Art (optional)
            </label>
            <input
              id="upload-track-cover"
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-ink file:mr-2 file:rounded-lg file:border file:border-border file:bg-surface-muted file:px-2.5 file:py-1.5 file:text-xs"
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-muted p-3 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={rightsConfirmed}
            onChange={(e) => setRightsConfirmed(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            I confirm that I own the copyright or have a valid license to upload and listen to this audio privately in Asmanjas.
          </span>
        </label>

        {uploading ? (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-ink-muted">
              <span>Uploading &amp; verifying audio...</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={uploading}
            onClick={() => {
              reset();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" loading={uploading}>
            Upload Track
          </Button>
        </div>
      </form>
    </Modal>
  );
}
