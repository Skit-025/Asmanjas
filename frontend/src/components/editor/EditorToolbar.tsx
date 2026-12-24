import type { Editor } from "@tiptap/react";

export interface EditorToolbarProps {
  editor: Editor | null;
  isLocked: boolean;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  aiEnabled: boolean;
  canUseHindiAi?: boolean;
  aiLoadingMode?: "grammar" | "improve" | "hindi_translate" | "hindi_enhance" | null;
  onAiAction?: (mode: "grammar" | "improve" | "hindi_translate" | "hindi_enhance") => void;
}

interface ToolbarBtnProps {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  title?: string;
}

function ToolbarButton({
  active = false,
  disabled = false,
  onClick,
  label,
  title,
}: ToolbarBtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-pressed={active}
      className={`rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? "bg-accent text-accent-ink"
          : "text-ink-muted hover:bg-surface-muted hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}

export function EditorToolbar({
  editor,
  isLocked,
  focusMode,
  onToggleFocusMode,
  aiEnabled,
  canUseHindiAi = false,
  aiLoadingMode = null,
  onAiAction,
}: EditorToolbarProps) {
  const disabled = !editor || isLocked;
  const aiDisabled = disabled || !aiEnabled || aiLoadingMode !== null;
  const aiTitle = !aiEnabled
    ? "AI assistance is disabled in your settings"
    : "Select text or place cursor in a paragraph";

  return (
    <div
      role="toolbar"
      aria-label="Formatting toolbar"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2"
    >
      <div className="flex flex-wrap items-center gap-1">
        <ToolbarButton
          label="P"
          title="Paragraph"
          active={Boolean(editor?.isActive("paragraph"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().setParagraph().run()}
        />
        <ToolbarButton
          label="H1"
          title="Heading 1 (Ctrl+Alt+1)"
          active={Boolean(editor?.isActive("heading", { level: 1 }))}
          disabled={disabled}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 1 }).run()
          }
        />
        <ToolbarButton
          label="H2"
          title="Heading 2 (Ctrl+Alt+2)"
          active={Boolean(editor?.isActive("heading", { level: 2 }))}
          disabled={disabled}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        />
        <ToolbarButton
          label="H3"
          title="Heading 3 (Ctrl+Alt+3)"
          active={Boolean(editor?.isActive("heading", { level: 3 }))}
          disabled={disabled}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
        />

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <ToolbarButton
          label="B"
          title="Bold (Ctrl+B)"
          active={Boolean(editor?.isActive("bold"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          label="I"
          title="Italic (Ctrl+I)"
          active={Boolean(editor?.isActive("italic"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          label="U"
          title="Underline (Ctrl+U)"
          active={Boolean(editor?.isActive("underline"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        />

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <ToolbarButton
          label="• List"
          title="Bullet list"
          active={Boolean(editor?.isActive("bulletList"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          label="1. List"
          title="Ordered list"
          active={Boolean(editor?.isActive("orderedList"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <ToolbarButton
          label="“ Quote"
          title="Blockquote"
          active={Boolean(editor?.isActive("blockquote"))}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        />

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <ToolbarButton
          label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={disabled || !editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        />
        <ToolbarButton
          label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          disabled={disabled || !editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        />
      </div>

      <div className="flex items-center gap-1">
        {onAiAction ? (
          <>
            <ToolbarButton
              label={aiLoadingMode === "grammar" ? "Checking..." : "Fix grammar"}
              active={aiLoadingMode === "grammar"}
              title={aiTitle}
              disabled={aiDisabled}
              onClick={() => onAiAction("grammar")}
            />
            <ToolbarButton
              label={aiLoadingMode === "improve" ? "Improving..." : "Improve"}
              active={aiLoadingMode === "improve"}
              title={aiTitle}
              disabled={aiDisabled}
              onClick={() => onAiAction("improve")}
            />
            {canUseHindiAi ? (
              <>
                <ToolbarButton
                  label={
                    aiLoadingMode === "hindi_translate"
                      ? "Converting..."
                      : "Convert to Hindi"
                  }
                  active={aiLoadingMode === "hindi_translate"}
                  title={
                    aiEnabled
                      ? "Convert selection or current paragraph to Hindi"
                      : aiTitle
                  }
                  disabled={aiDisabled}
                  onClick={() => onAiAction("hindi_translate")}
                />
                <ToolbarButton
                  label={
                    aiLoadingMode === "hindi_enhance"
                      ? "Enhancing..."
                      : "Enhance Hindi"
                  }
                  active={aiLoadingMode === "hindi_enhance"}
                  title={
                    aiEnabled
                      ? "Enhance selected Hindi text or current paragraph"
                      : aiTitle
                  }
                  disabled={aiDisabled}
                  onClick={() => onAiAction("hindi_enhance")}
                />
              </>
            ) : null}
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          </>
        ) : null}
        <ToolbarButton
          label={focusMode ? "Exit Focus" : "Focus Mode"}
          title="Toggle distraction-free focus mode"
          active={focusMode}
          onClick={onToggleFocusMode}
        />
      </div>
    </div>
  );
}
