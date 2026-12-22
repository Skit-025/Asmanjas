import { useEffect, useState } from "react";

import { uploadBookCoverApi } from "../../api/books";
import { getErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { COVER_HEIGHT, COVER_WIDTH } from "../../utils/coverImage";
import { Button } from "./Button";
import { Modal } from "./Modal";

export interface CoverCropModalProps {
  open: boolean;
  initialCoverUrl: string;
  confirmLabel?: string;
  title?: string;
  onConfirm: (newCoverUrl: string) => Promise<void> | void;
  onClose: () => void;
}

export function CoverCropModal({
  open,
  initialCoverUrl,
  confirmLabel = "Cut & Apply Cover",
  title = "Cut & Fit Book Cover (500×700)",
  onConfirm,
  onClose,
}: CoverCropModalProps) {
  const { showToast } = useToast();
  const [sourceUrl, setSourceUrl] = useState(initialCoverUrl);
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(50);
  const [offsetY, setOffsetY] = useState(50);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceUrl(initialCoverUrl);
    setZoom(1);
    setOffsetX(50);
    setOffsetY(50);
    return () => {
      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
        setLocalObjectUrl(null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCoverUrl]);

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    const objUrl = URL.createObjectURL(file);
    setLocalObjectUrl(objUrl);
    setSourceUrl(objUrl);
    setZoom(1);
    setOffsetX(50);
    setOffsetY(50);
  };

  const handleCutAndSave = async () => {
    if (!sourceUrl) {
      showToast("No cover image loaded.", "warning");
      return;
    }
    setSaving(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(
            new Error(
              "Could not read cover image for cropping (CORS or invalid URL). You can upload a local file instead."
            )
          );
        el.src = sourceUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = COVER_WIDTH;
      canvas.height = COVER_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");

      const dstRatio = COVER_WIDTH / COVER_HEIGHT;
      const srcRatio = img.width / img.height;

      // Base cover-fit crop size
      let baseW = img.width;
      let baseH = img.height;
      if (srcRatio > dstRatio) {
        baseW = img.height * dstRatio;
      } else {
        baseH = img.width / dstRatio;
      }

      const cropW = baseW / zoom;
      const cropH = baseH / zoom;
      const maxX = Math.max(0, img.width - cropW);
      const maxY = Math.max(0, img.height - cropH);
      const sx = (offsetX / 100) * maxX;
      const sy = (offsetY / 100) * maxY;

      ctx.drawImage(
        img,
        sx,
        sy,
        cropW,
        cropH,
        0,
        0,
        COVER_WIDTH,
        COVER_HEIGHT
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error("Failed to render cropped cover."));
          },
          "image/jpeg",
          0.92
        );
      });

      const uploaded = await uploadBookCoverApi(blob);
      await onConfirm(uploaded.cover_url);
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="Adjust zoom and focal position inside the 5:7 book cover frame, then cut & publish."
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          {/* 5:7 Cover Preview Frame */}
          <div className="relative h-[280px] w-[200px] shrink-0 overflow-hidden rounded-xl border-2 border-accent bg-surface-muted shadow-md">
            {sourceUrl ? (
              <img
                src={sourceUrl}
                alt="Cover crop preview"
                className="h-full w-full object-cover transition-transform duration-75"
                style={{
                  objectPosition: `${offsetX}% ${offsetY}%`,
                  transform: `scale(${zoom})`,
                  transformOrigin: `${offsetX}% ${offsetY}%`,
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                No cover
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 border border-white/25" />
          </div>

          {/* Crop Controls */}
          <div className="w-full flex-1 space-y-3">
            <div>
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Zoom</span>
                <span className="font-medium text-ink">{zoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={2.5}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="mt-1 w-full accent-accent"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Horizontal Cut</span>
                <span className="font-medium text-ink">{offsetX}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="mt-1 w-full accent-accent"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Vertical Cut</span>
                <span className="font-medium text-ink">{offsetY}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="mt-1 w-full accent-accent"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="cursor-pointer rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent">
                Upload Replacement File
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffsetX(50);
                  setOffsetY(50);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                Reset Center
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" loading={saving} onClick={handleCutAndSave}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
