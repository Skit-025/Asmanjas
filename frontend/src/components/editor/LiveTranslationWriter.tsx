import { useEffect, useMemo, useRef, useState } from "react";
import type { TiptapJson } from "../../hooks/useAutosave";

interface LiveTranslationWriterProps {
  chapterId: string;
  content: TiptapJson | null | undefined;
  stage: string;
  fontFamily?: string;
}

interface TextBlock {
  kind: "h1" | "h2" | "h3" | "blockquote" | "p";
  text: string;
}

function extractNodeText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const obj = node as Record<string, unknown>;
  if (obj.type === "text" && typeof obj.text === "string") {
    return obj.text;
  }
  if (Array.isArray(obj.content)) {
    return obj.content.map(extractNodeText).join("");
  }
  return "";
}

function extractBlocks(content: TiptapJson | null | undefined): TextBlock[] {
  if (!content || !Array.isArray(content.content)) return [];
  const blocks: TextBlock[] = [];
  for (const node of content.content) {
    if (!node || typeof node !== "object") continue;
    const obj = node as Record<string, unknown>;
    const text = extractNodeText(obj).trim();
    if (!text) continue;
    let kind: TextBlock["kind"] = "p";
    if (obj.type === "heading") {
      const attrs = (obj.attrs ?? {}) as Record<string, unknown>;
      const level = Number(attrs.level ?? 2);
      if (level === 1) kind = "h1";
      else if (level === 3) kind = "h3";
      else kind = "h2";
    } else if (obj.type === "blockquote") {
      kind = "blockquote";
    }
    blocks.push({ kind, text });
  }
  return blocks;
}

function PenNibCursor() {
  return (
    <span
      className="ml-1 inline-flex items-center align-middle"
      aria-hidden="true"
    >
      <span className="inline-block h-4 w-0.5 animate-pulse bg-accent" />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="-mt-3 ml-0.5 h-5 w-5 animate-bounce text-accent drop-shadow-sm"
        style={{ animationDuration: "0.75s" }}
      >
        <path
          d="M12 2L17 9L14.5 20L12 22L9.5 20L7 9L12 2Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="11" r="1.4" fill="currentColor" />
        <path
          d="M12 2V9.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function LiveTranslationWriter({
  chapterId,
  content,
  stage,
  fontFamily,
}: LiveTranslationWriterProps) {
  const blocks = useMemo(() => extractBlocks(content), [content]);
  const totalChars = useMemo(
    () => blocks.reduce((sum, b) => sum + b.text.length, 0),
    [blocks]
  );

  const [revealedChars, setRevealedChars] = useState(0);
  const cursorRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setRevealedChars(0);
  }, [chapterId]);

  useEffect(() => {
    if (revealedChars >= totalChars) return;
    const timer = window.setInterval(() => {
      setRevealedChars((prev) => {
        const remaining = totalChars - prev;
        if (remaining <= 0) return prev;
        // Write smoothly line-by-line; speed up gently when a large batch arrives
        const step = remaining > 500 ? 8 : remaining > 160 ? 4 : 2;
        return Math.min(totalChars, prev + step);
      });
    }, 22);
    return () => window.clearInterval(timer);
  }, [totalChars, revealedChars]);

  useEffect(() => {
    cursorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [revealedChars]);

  let offset = 0;

  return (
    <div
      className="relative min-h-[420px] rounded-xl border border-accent/30 bg-surface/60 p-5 shadow-sm sm:p-7"
      style={fontFamily ? { fontFamily } : undefined}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3 text-xs">
        <div className="flex items-center gap-2 font-medium text-accent">
          <span className="inline-block h-2.5 w-2.5 animate-ping rounded-full bg-accent" />
          <span>✒️ Live Writing in Hindi...</span>
        </div>
        <span className="text-ink-muted">{stage}</span>
      </div>

      {blocks.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-8 text-sm text-ink-muted">
          <div className="flex items-center gap-2 font-serif text-base text-ink">
            <span>Translating this chapter line by line</span>
            <PenNibCursor />
          </div>
          <div className="mt-2 w-full max-w-md space-y-2.5">
            <div className="h-3 w-11/12 animate-pulse rounded-full bg-accent/15" />
            <div className="h-3 w-4/5 animate-pulse rounded-full bg-accent/10" />
            <div className="h-3 w-2/3 animate-pulse rounded-full bg-accent/10" />
          </div>
        </div>
      ) : (
        <div className="space-y-4 leading-relaxed text-ink">
          {blocks.map((block, index) => {
            const start = offset;
            const end = start + block.text.length;
            offset = end;

            if (revealedChars <= start) {
              return null;
            }

            const isWritingThisBlock = revealedChars < end;
            const visibleText = isWritingThisBlock
              ? block.text.slice(0, revealedChars - start)
              : block.text;
            const showCursor =
              isWritingThisBlock ||
              (revealedChars === totalChars && index === blocks.length - 1);

            const cursorEl = showCursor ? (
              <span ref={cursorRef}>
                <PenNibCursor />
              </span>
            ) : null;

            if (block.kind === "h1") {
              return (
                <h1 key={index} className="font-serif text-3xl font-bold text-ink">
                  {visibleText}
                  {cursorEl}
                </h1>
              );
            }
            if (block.kind === "h2") {
              return (
                <h2 key={index} className="font-serif text-2xl font-semibold text-ink">
                  {visibleText}
                  {cursorEl}
                </h2>
              );
            }
            if (block.kind === "h3") {
              return (
                <h3 key={index} className="font-serif text-xl font-semibold text-ink">
                  {visibleText}
                  {cursorEl}
                </h3>
              );
            }
            if (block.kind === "blockquote") {
              return (
                <blockquote
                  key={index}
                  className="border-l-2 border-accent pl-4 italic text-ink-muted"
                >
                  {visibleText}
                  {cursorEl}
                </blockquote>
              );
            }
            return (
              <p key={index} className="font-serif text-[17px] leading-8 text-ink">
                {visibleText}
                {cursorEl}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
