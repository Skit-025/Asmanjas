export const COVER_WIDTH = 500;
export const COVER_HEIGHT = 700;

/**
 * Center-crop and resize any uploaded image file to the fixed 500x700 (5:7)
 * book cover dimensions before uploading.
 */
export async function resizeImageToFixedCover(
  file: File,
  targetWidth = COVER_WIDTH,
  targetHeight = COVER_HEIGHT
): Promise<{ blob: Blob; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read selected image."));
      el.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable.");
    }

    const srcRatio = img.width / img.height;
    const dstRatio = targetWidth / targetHeight;

    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;

    if (srcRatio > dstRatio) {
      // Source is wider than 5:7 -> crop sides
      sw = Math.round(img.height * dstRatio);
      sx = Math.round((img.width - sw) / 2);
    } else if (srcRatio < dstRatio) {
      // Source is taller than 5:7 -> crop top/bottom
      sh = Math.round(img.width / dstRatio);
      sy = Math.round((img.height - sh) / 2);
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Failed to process cover image."));
        },
        "image/jpeg",
        0.9
      );
    });

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
