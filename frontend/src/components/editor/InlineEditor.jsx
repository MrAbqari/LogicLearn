/**
 * InlineEditor — editor teks inline ringan untuk pilihan jawaban.
 * - Tidak ada toolbar — cukup shortcut keyboard
 * - Ctrl+B = Bold, Ctrl+I = Italic, Ctrl+U = Underline
 * - Paste rich text dari luar langsung masuk dengan formatting
 * - Single-line by default (Enter diabaikan)
 * - Output: HTML string (kompatibel dengan SoalContent renderer)
 */
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { Extension } from "@tiptap/core";

// Extension untuk blokir Enter (single-line mode)
const NoEnter = Extension.create({
  name: "noEnter",
  addKeyboardShortcuts() {
    return {
      Enter: () => true, // return true = intercept, jangan proses
    };
  },
});

export default function InlineEditor({
  value,
  onChange,
  placeholder = "Tulis teks...",
  className = "",
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Nonaktifkan fitur yang tidak diperlukan untuk inline
        heading: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        hardBreak: false,
      }),
      Underline,
      NoEnter,
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: {
        class: `focus:outline-none text-sm text-slate-800 dark:text-slate-100 min-w-0 ${className}`,
        "data-placeholder": placeholder,
        spellcheck: "false",
      },
    },
  });

  if (!editor) return null;

  return (
    <EditorContent
      editor={editor}
      className="w-full"
    />
  );
}
