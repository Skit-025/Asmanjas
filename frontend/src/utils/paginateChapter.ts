import type { TiptapJson } from "../hooks/useAutosave";

export interface ReaderBlock {
  kind: "heading" | "paragraph" | "blockquote";
  level?: number;
  text: string;
}

export interface BookPage {
  pageNumber: number; // 1-based within chapter
  isChapterStart: boolean;
  blocks: ReaderBlock[];
  wordCount: number;
}

export const WORDS_PER_BOOK_PAGE = 210;

function extractText(node: Record<string, unknown>): string {
  if (typeof node.text === "string") {
    return node.text;
  }
  const content = node.content;
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map((child) =>
      child && typeof child === "object"
        ? extractText(child as Record<string, unknown>)
        : ""
    )
    .join("");
}

function extractBlocks(doc: TiptapJson): ReaderBlock[] {
  const rawNodes = Array.isArray((doc as { content?: unknown[] }).content)
    ? ((doc as { content: Record<string, unknown>[] }).content ?? [])
    : [];

  const blocks: ReaderBlock[] = [];

  for (const node of rawNodes) {
    if (!node || typeof node !== "object") continue;
    const type = String(node.type ?? "paragraph");

    if (type === "heading") {
      const text = extractText(node).trim();
      if (text) {
        const attrs = (node.attrs as Record<string, unknown> | undefined) ?? {};
        const level = typeof attrs.level === "number" ? attrs.level : 2;
        blocks.push({ kind: "heading", level, text });
      }
    } else if (type === "blockquote") {
      const text = extractText(node).trim();
      if (text) {
        blocks.push({ kind: "blockquote", text });
      }
    } else if (type === "bulletList" || type === "orderedList") {
      const items = Array.isArray(node.content) ? node.content : [];
      items.forEach((item, idx) => {
        if (item && typeof item === "object") {
          const text = extractText(item as Record<string, unknown>).trim();
          if (text) {
            const prefix = type === "orderedList" ? `${idx + 1}. ` : "• ";
            blocks.push({ kind: "paragraph", text: `${prefix}${text}` });
          }
        }
      });
    } else {
      const text = extractText(node).trim();
      if (text) {
        blocks.push({ kind: "paragraph", text });
      }
    }
  }

  return blocks;
}

function splitTextByWords(text: string, maxWords: number): [string, string] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return [text, ""];
  }
  const head = words.slice(0, maxWords).join(" ");
  const tail = words.slice(maxWords).join(" ");
  return [head, tail];
}

/**
 * Paginates a chapter's Tiptap JSON into pages of approximately `wordsPerPage` words,
 * splitting long paragraphs cleanly across page boundaries.
 */
export function paginateChapterContent(
  doc: TiptapJson,
  wordsPerPage: number = WORDS_PER_BOOK_PAGE
): BookPage[] {
  const blocks = extractBlocks(doc);
  if (blocks.length === 0) {
    return [
      {
        pageNumber: 1,
        isChapterStart: true,
        blocks: [],
        wordCount: 0,
      },
    ];
  }

  const pages: BookPage[] = [];
  let currentBlocks: ReaderBlock[] = [];
  let currentWords = 0;

  // Reserve a small visual allowance on Page 1 for the Chapter title header
  const firstPageBudget = Math.max(120, Math.round(wordsPerPage * 0.72));

  const getBudget = () => (pages.length === 0 ? firstPageBudget : wordsPerPage);

  const flushPage = () => {
    pages.push({
      pageNumber: pages.length + 1,
      isChapterStart: pages.length === 0,
      blocks: currentBlocks,
      wordCount: currentWords,
    });
    currentBlocks = [];
    currentWords = 0;
  };

  for (const block of blocks) {
    let remainingText = block.text;

    while (remainingText) {
      const budget = getBudget();
      const spaceLeft = budget - currentWords;
      const wordsInBlock = remainingText.split(/\s+/).filter(Boolean).length;

      if (block.kind === "heading") {
        // Keep headings with following text if near the bottom of a page
        if (spaceLeft < 40 && currentBlocks.length > 0) {
          flushPage();
        }
        currentBlocks.push(block);
        currentWords += wordsInBlock;
        remainingText = "";
      } else if (wordsInBlock <= spaceLeft) {
        currentBlocks.push({ ...block, text: remainingText });
        currentWords += wordsInBlock;
        remainingText = "";
      } else if (spaceLeft >= 35) {
        const [head, tail] = splitTextByWords(remainingText, spaceLeft);
        currentBlocks.push({ ...block, text: head });
        currentWords += head.split(/\s+/).filter(Boolean).length;
        flushPage();
        remainingText = tail;
      } else {
        if (currentBlocks.length > 0) {
          flushPage();
        } else {
          const [head, tail] = splitTextByWords(remainingText, budget);
          currentBlocks.push({ ...block, text: head });
          currentWords += head.split(/\s+/).filter(Boolean).length;
          flushPage();
          remainingText = tail;
        }
      }
    }
  }

  if (currentBlocks.length > 0) {
    flushPage();
  }

  return pages;
}

export interface ChapterPageSpan {
  chapterId: string;
  position: number;
  title: string;
  wordCount: number;
  pageCount: number;
  startPage: number;
  endPage: number;
  prevEndedAt: number;
}

export function estimateChapterPageRanges(
  chapters: Array<{ id: string; position: number; title: string; word_count: number }>,
  activeChapterId?: string,
  liveWordCount?: number
): { spans: ChapterPageSpan[]; totalPages: number } {
  const firstPageBudget = Math.max(120, Math.round(WORDS_PER_BOOK_PAGE * 0.72));
  let runningTotal = 0;
  const spans: ChapterPageSpan[] = chapters.map((ch) => {
    const words =
      ch.id === activeChapterId && typeof liveWordCount === "number"
        ? liveWordCount
        : ch.word_count || 0;
    const pageCount =
      words <= firstPageBudget
        ? 1
        : 1 + Math.ceil((words - firstPageBudget) / WORDS_PER_BOOK_PAGE);
    const prevEndedAt = runningTotal;
    const startPage = runningTotal + 1;
    const endPage = runningTotal + pageCount;
    runningTotal = endPage;
    return {
      chapterId: ch.id,
      position: ch.position,
      title: ch.title,
      wordCount: words,
      pageCount,
      startPage,
      endPage,
      prevEndedAt,
    };
  });
  return { spans, totalPages: runningTotal };
}
