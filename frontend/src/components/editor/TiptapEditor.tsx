import Placeholder from "@tiptap/extension-placeholder";
import { Editor, EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect } from "react";

import type { TiptapJson } from "../../hooks/useAutosave";

export interface TiptapEditorProps {
  chapterId: string;
  initialContent: TiptapJson;
  isLocked: boolean;
  onContentChange: (json: TiptapJson, wordCount: number) => void;
  onWordCountInit?: (wordCount: number) => void;
  onEditorReady?: (editor: Editor | null) => void;
}

const EMPTY_DOC: TiptapJson = { type: "doc", content: [] };

function countWordsFromText(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function TiptapEditor({
  chapterId,
  initialContent,
  isLocked,
  onContentChange,
  onWordCountInit,
  onEditorReady,
}: TiptapEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: "Begin writing your chapter here...",
      }),
    ],
    content: initialContent && Object.keys(initialContent).length > 0 ? initialContent : EMPTY_DOC,
    editable: !isLocked,
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as TiptapJson;
      const words = countWordsFromText(ed.getText());
      onContentChange(json, words);
    },
  });

  useEffect(() => {
    onEditorReady?.(editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(!isLocked);
  }, [editor, isLocked]);

  // Reload content when switching chapters
  useEffect(() => {
    if (!editor) {
      return;
    }
    const doc =
      initialContent && Object.keys(initialContent).length > 0
        ? initialContent
        : EMPTY_DOC;
    editor.commands.setContent(doc, { emitUpdate: false });
    onWordCountInit?.(countWordsFromText(editor.getText()));
    // Only reset editor content when chapterId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, chapterId]);

  return (
    <div className="tiptap-editor mx-auto w-full max-w-prose py-6">
      <EditorContent editor={editor} />
    </div>
  );
}
