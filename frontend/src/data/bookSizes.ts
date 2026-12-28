export interface BookSizeOption {
  id: string;
  label: string;
  widthIn: number;
  heightIn: number;
  categories: readonly string[];
  subtitle: string;
}

export const DEFAULT_BOOK_SIZE = "5.5 x 8.5";

export const BOOK_SIZE_OPTIONS: readonly BookSizeOption[] = [
  {
    id: "4.25 x 6.87",
    label: "4.25 × 6.87 in",
    widthIn: 4.25,
    heightIn: 6.87,
    categories: ["Fiction"],
    subtitle: "Compact pocket paperback",
  },
  {
    id: "5 x 8",
    label: "5 × 8 in",
    widthIn: 5,
    heightIn: 8,
    categories: ["Fiction"],
    subtitle: "Slim literary paperback",
  },
  {
    id: "5.25 x 8",
    label: "5.25 × 8 in",
    widthIn: 5.25,
    heightIn: 8,
    categories: ["Fiction", "Memoir"],
    subtitle: "Standard trade & memoir",
  },
  {
    id: "5.5 x 8.5",
    label: "5.5 × 8.5 in",
    widthIn: 5.5,
    heightIn: 8.5,
    categories: ["Fiction", "Non-fiction", "Memoir"],
    subtitle: "Classic digest trade",
  },
  {
    id: "6 x 9",
    label: "6 × 9 in",
    widthIn: 6,
    heightIn: 9,
    categories: ["Fiction", "Textbooks", "Non-fiction"],
    subtitle: "Standard hardcover & trade",
  },
  {
    id: "7.5 x 7.5",
    label: "7.5 × 7.5 in",
    widthIn: 7.5,
    heightIn: 7.5,
    categories: ["Children's"],
    subtitle: "Square picture book",
  },
  {
    id: "7 x 10",
    label: "7 × 10 in",
    widthIn: 7,
    heightIn: 10,
    categories: ["Children's", "Textbooks", "Non-fiction"],
    subtitle: "Large-format illustrated & study",
  },
  {
    id: "10 x 8",
    label: "10 × 8 in",
    widthIn: 10,
    heightIn: 8,
    categories: ["Children's"],
    subtitle: "Wide landscape storybook",
  },
  {
    id: "8.5 x 11",
    label: "8.5 × 11 in",
    widthIn: 8.5,
    heightIn: 11,
    categories: ["Textbooks"],
    subtitle: "Full textbook & workbook",
  },
];

export function getBookSizeOption(sizeId?: string | null): BookSizeOption {
  const clean = (sizeId || DEFAULT_BOOK_SIZE).trim();
  return (
    BOOK_SIZE_OPTIONS.find((opt) => opt.id === clean) ??
    BOOK_SIZE_OPTIONS.find((opt) => opt.id === DEFAULT_BOOK_SIZE)!
  );
}

/**
 * Compute proportional container dimensions for the 2-page spread and single-page sheet
 * based on the chosen trim size in Book reference.webp.
 */
export function getReaderLayoutMetrics(sizeId?: string | null, isFullscreen = false) {
  const opt = getBookSizeOption(sizeId);
  const ratio = opt.widthIn / opt.heightIn; // single page width/height

  // Base single-page height in px (scaled cleanly for viewport)
  const baseHeight = isFullscreen ? 680 : 600;
  // Clamp height slightly for wide landscape (10x8) so 2-page spread fits comfortably
  const pageHeightPx =
    ratio >= 1.15
      ? isFullscreen
        ? 520
        : 450
      : ratio >= 0.95
      ? isFullscreen
        ? 600
        : 530
      : baseHeight;

  const spreadWidthPx = Math.round(pageHeightPx * ratio * 2);
  const maxSpreadWidth = isFullscreen ? 1400 : 1240;
  const clampedSpreadWidth = Math.min(maxSpreadWidth, Math.max(660, spreadWidthPx));

  return {
    option: opt,
    spreadMaxWidthPx: clampedSpreadWidth,
    pageHeightPx,
    singlePageAspect: `${opt.widthIn} / ${opt.heightIn}`,
  };
}
