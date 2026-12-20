﻿﻿import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Youtube from "@tiptap/extension-youtube";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { TextStyle } from "@tiptap/extension-text-style";
import { FontFamily } from "@tiptap/extension-font-family";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { useRef, useState, useEffect } from "react";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Play as YoutubeIcon,
  Link as LinkIcon,
  Undo,
  Redo,
  Table as TableIcon,
  Plus,
  Minus,
  Highlighter,
  Subscript as SubIcon,
  Superscript as SupIcon,
  IndentIncrease,
  IndentDecrease,
} from "lucide-react";

// ── FontSize extension ───────────────────────────────────────────────────────
const FontSize = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle", "listItem"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el) => el.style.fontSize || null,
            renderHTML: (attrs) =>
              attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (size) =>
        ({ chain }) =>
          chain()
            .setMark("textStyle", { fontSize: size })
            .updateAttributes("listItem", { fontSize: size })
            .run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain()
            .setMark("textStyle", { fontSize: null })
            .updateAttributes("listItem", { fontSize: null })
            .run(),
    };
  },
});

// ── ListStyleType extension ──────────────────────────────────────────────────
const ListStyleType = Extension.create({
  name: "listStyleType",
  addGlobalAttributes() {
    return [
      {
        types: ["orderedList", "bulletList"],
        attributes: {
          listStyleType: {
            default: null,
            parseHTML: (el) =>
              el.style.listStyleType ||
              el.getAttribute("data-list-style") ||
              null,
            renderHTML: (attrs) =>
              attrs.listStyleType
                ? {
                    style: `list-style-type: ${attrs.listStyleType}`,
                    "data-list-style": attrs.listStyleType,
                  }
                : {},
          },
        },
      },
      {
        types: ["listItem"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el) => el.style.fontFamily || null,
            renderHTML: (attrs) =>
              attrs.fontFamily
                ? { style: `font-family: ${attrs.fontFamily}` }
                : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setListStyleType:
        (type) =>
        ({ commands }) => {
          return (
            commands.updateAttributes("orderedList", { listStyleType: type }) ||
            commands.updateAttributes("bulletList", { listStyleType: type })
          );
        },
    };
  },
});

// ── Indent extension ─────────────────────────────────────────────────────────
const INDENT_STEP = 2;
const INDENT_MAX = 20;

const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading", "listItem", "taskItem"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => {
              const val = el.style.paddingLeft;
              if (!val) return 0;
              return parseFloat(val) || 0;
            },
            renderHTML: (attrs) =>
              attrs.indent > 0
                ? { style: `padding-left: ${attrs.indent}em` }
                : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      indent:
        () =>
        ({ tr, state, dispatch }) => {
          const { selection } = state;
          const { from, to } = selection;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (
              ["paragraph", "heading", "listItem", "taskItem"].includes(
                node.type.name
              )
            ) {
              const current = node.attrs.indent || 0;
              const next = Math.min(current + INDENT_STEP, INDENT_MAX);
              if (next !== current && dispatch) {
                tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  indent: next,
                });
              }
            }
          });
          if (dispatch) dispatch(tr);
          return true;
        },
      outdent:
        () =>
        ({ tr, state, dispatch }) => {
          const { selection } = state;
          const { from, to } = selection;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (
              ["paragraph", "heading", "listItem", "taskItem"].includes(
                node.type.name
              )
            ) {
              const current = node.attrs.indent || 0;
              const next = Math.max(current - INDENT_STEP, 0);
              if (next !== current && dispatch) {
                tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  indent: next,
                });
              }
            }
          });
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

// ── ListKeymap extension ─────────────────────────────────────────────────────
const ListKeymap = Extension.create({
  name: "listKeymap",
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.isActive("table")) return false;
        if (editor.isActive("listItem")) {
          return editor.commands.sinkListItem("listItem");
        }
        return editor.commands.indent();
      },
      "Shift-Tab": ({ editor }) => {
        if (editor.isActive("table")) return false;
        if (editor.isActive("listItem")) {
          return editor.commands.liftListItem("listItem");
        }
        return editor.commands.outdent();
      },
      "Shift-Enter": ({ editor }) => {
        if (editor.isActive("table")) return false;
        if (editor.isActive("listItem")) {
          const { state } = editor;
          const { $from } = state.selection;
          const node = $from.node($from.depth);
          if (node && node.textContent === "") {
            return editor.commands.liftListItem("listItem");
          }
          return editor.chain().splitListItem("listItem").liftListItem("listItem").run();
        }
        return editor.commands.setHardBreak();
      },
    };
  },
});

// ── TextIndent extension ─────────────────────────────────────────────────────
const TEXT_INDENT_SIZE = "2em";

const TextIndent = Extension.create({
  name: "textIndent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          textIndent: {
            default: null,
            parseHTML: (el) => el.style.textIndent || null,
            renderHTML: (attrs) =>
              attrs.textIndent
                ? { style: `text-indent: ${attrs.textIndent}` }
                : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setTextIndent:
        () =>
        ({ commands, editor }) => {
          const current =
            editor.getAttributes("paragraph").textIndent ||
            editor.getAttributes("heading").textIndent;
          if (current) {
            return commands.updateAttributes(
              editor.isActive("heading") ? "heading" : "paragraph",
              { textIndent: null }
            );
          }
          return commands.updateAttributes(
            editor.isActive("heading") ? "heading" : "paragraph",
            { textIndent: TEXT_INDENT_SIZE }
          );
        },
    };
  },
});

// ── PseudocodeBlock extension ────────────────────────────────────────────────
const PseudocodeBlock = Node.create({
  name: "pseudocodeBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  isolating: true,
  whitespace: "pre",
  addAttributes() {
    return {};
  },
  parseHTML() {
    return [
      {
        tag: 'pre[data-type="pseudocode"]',
        priority: 51,
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-type": "pseudocode",
        style:
          "background:#1e293b;color:#4ade80;font-family:monospace;font-size:0.875rem;padding:1rem;border-radius:0.5rem;overflow-x:auto;white-space:pre-wrap;line-height:1.6;",
      }),
      0,
    ];
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (!editor.isActive("pseudocodeBlock")) return false;
        return editor.commands.insertContent("  ");
      },
      Enter: ({ editor }) => {
        if (!editor.isActive("pseudocodeBlock")) return false;
        return editor.commands.insertContent("\n");
      },
    };
  },
});

// ── ResizableImage extension ─────────────────────────────────────────────────
// ── ResizableImage ───────────────────────────────────────────────────────────
// Extends Tiptap v3 Image:
// - Tambah attr "align" (kiri/tengah/kanan) — disimpan sebagai data-align di HTML
// - Resize pakai built-in ResizableNodeView (resize:{enabled:true})
//   width/height disimpan sebagai NUMBER (pixel) oleh base extension — jangan ubah
// - directions dibatasi ke ["bottom-right"] saja agar hanya 1 handle
const ResizableImage = Image.extend({
  name: "resizableImage",
  addAttributes() {
    return {
      ...this.parent?.(),   // src, alt, title, width(number), height(number)
      align: {
        default: "left",
        parseHTML: (el) => el.getAttribute("data-align") || "left",
        renderHTML: (attrs) => {
          const align = attrs.align || "left";
          // Simpan di data-align DAN inline style margin
          // agar: (1) NodeView CSS bisa baca, (2) sisi siswa langsung render
          const margin =
            align === "center" ? "margin-left:auto;margin-right:auto;display:block;"
            : align === "right" ? "margin-left:auto;margin-right:0;display:block;"
            :                     "margin-left:0;margin-right:auto;display:block;";
          return { "data-align": align, style: margin };
        },
      },
    };
  },
});

const ToolbarBtn = ({ onClick, active, title, children }) => (
  <button
    type="button"
    onMouseDown={(e) => {
      e.preventDefault();
      onClick();
    }}
    title={title}
    className={`p-1.5 rounded transition-colors ${
      active
        ? "bg-primary-100 text-primary-700"
        : "text-slate-600 hover:bg-slate-100"
    }`}
  >
    {children}
  </button>
);

// ── Constants ────────────────────────────────────────────────────────────────
const FONT_SIZES = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64,
  72,
];

const FONT_FAMILIES = [
  { label: "Default", value: "" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Times New Roman", value: "'Times New Roman', serif" },
  { label: "Courier New", value: "'Courier New', monospace" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', sans-serif" },
  { label: "Comic Sans", value: "'Comic Sans MS', cursive" },
  { label: "Impact", value: "Impact, sans-serif" },
];

const COLORS = [
  "#000000", "#374151", "#6b7280", "#9ca3af", "#d1d5db", "#ffffff",
  "#dc2626", "#ea580c", "#d97706", "#65a30d", "#16a34a", "#0891b2",
  "#2563eb", "#7c3aed", "#c026d3", "#db2777", "#f43f5e", "#0d9488",
];

const HIGHLIGHT_COLORS = [
  "#fef08a", "#bbf7d0", "#bfdbfe", "#fecaca", "#e9d5ff", "#fed7aa",
  "#f0fdf4", "#eff6ff", "#fef2f2", "#faf5ff", "#fff7ed", "#f0f9ff",
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function getActiveFontFamily(editor) {
  if (!editor) return "";
  const attrs = editor.getAttributes("textStyle");
  return attrs.fontFamily || "";
}

function getActiveFontSize(editor) {
  if (!editor) return "";
  const attrs = editor.getAttributes("textStyle");
  if (attrs.fontSize) return parseInt(attrs.fontSize) || "";
  const liAttrs = editor.getAttributes("listItem");
  if (liAttrs.fontSize) return parseInt(liAttrs.fontSize) || "";
  return "";
}

// ── RichEditor component ─────────────────────────────────────────────────────
export default function RichEditor({
  value,
  onChange,
  placeholder = "Tulis konten di sini...",
}) {
  const fileInputRef = useRef();
  const [customSize, setCustomSize] = useState("");
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        listItem: {
          content: "paragraph (bulletList | orderedList)?",
        },
      }),
      Underline,
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      ResizableImage.configure({
        inline: false,
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ["bottom-right"],   // 1 handle saja di kanan bawah
        },
      }),
      Link.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          target: "_blank",
          rel: "noopener noreferrer",
        },
      }),
      Youtube.configure({ width: "100%", height: 360 }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Indent,
      ListKeymap,
      TextIndent,
      ListStyleType,
      PseudocodeBlock,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: {
        class:
          "prose prose-slate max-w-none min-h-[200px] px-4 py-3 focus:outline-none text-slate-800",
      },
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = editor.getHTML();
    if (current !== value && value !== undefined) {
      editor.commands.setContent(value || "", false);
    }
  }, [value, editor]);

  // Track if image is selected for align toolbar
  const [imgSelected, setImgSelected] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const handler = () => setImgSelected(editor.isActive("resizableImage"));
    editor.on("selectionUpdate", handler);
    editor.on("transaction", handler);
    return () => {
      editor.off("selectionUpdate", handler);
      editor.off("transaction", handler);
    };
  }, [editor]);

  const setImageAlign = (align) => {
    // 1. Update node attrs (persisten ke HTML/DB)
    editor.chain().focus().updateAttributes("resizableImage", { align }).run();
    // 2. Langsung update container DOM yang terpilih untuk feedback visual instan
    requestAnimationFrame(() => {
      const { state, view } = editor;
      const { from } = state.selection;
      const domNode = view.nodeDOM(from);
      if (!domNode) return;
      // domNode adalah container div dari NodeView
      const container = domNode instanceof HTMLElement
        ? domNode
        : domNode.parentElement;
      if (!container) return;
      container.style.justifyContent =
        align === "center" ? "center"
        : align === "right" ? "flex-end"
        : "flex-start";
      const img = container.querySelector("img");
      if (img) img.setAttribute("data-align", align);
    });
  };
  const currentImageAlign = editor.getAttributes("resizableImage").align || "left";

  if (!editor) return null;

  const applyFontSize = (size) => {
    if (size) {
      editor
        .chain()
        .focus()
        .setFontSize(size + "px")
        .updateAttributes("listItem", { fontSize: size + "px" })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .unsetFontSize()
        .updateAttributes("listItem", { fontSize: null })
        .run();
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      editor.chain().focus().setImage({ src: ev.target.result }).run();
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleYoutube = () => {
    const url = prompt("Masukkan URL YouTube:");
    if (url) editor.commands.setYoutubeVideo({ src: url });
  };

  const handleLink = () => {
    const url = prompt("Masukkan URL link:");
    if (url) editor.chain().focus().setLink({ href: url }).run();
  };

  const isInTable = editor.isActive("table");
  const isInList =
    editor.isActive("bulletList") || editor.isActive("orderedList");

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar row 1 */}
      <div className="flex flex-wrap gap-0.5 p-2 border-b border-slate-100 bg-slate-50">
        <ToolbarBtn
          onClick={() => editor.chain().focus().undo().run()}
          title="Undo"
        >
          <Undo size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().redo().run()}
          title="Redo"
        >
          <Redo size={15} />
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        <select
          className="text-xs border border-slate-200 rounded px-1.5 py-1 text-slate-600 bg-white focus:outline-none max-w-[110px]"
          value={getActiveFontFamily(editor)}
          onChange={(e) => {
            const val = e.target.value;
            if (val) {
              editor
                .chain()
                .focus()
                .setFontFamily(val)
                .updateAttributes("listItem", { fontFamily: val })
                .run();
            } else {
              editor
                .chain()
                .focus()
                .unsetFontFamily()
                .updateAttributes("listItem", { fontFamily: null })
                .run();
            }
          }}
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-0.5">
          <select
            className="text-xs border border-slate-200 rounded-l px-1 py-1 text-slate-600 bg-white focus:outline-none w-14"
            value={getActiveFontSize(editor)}
            onChange={(e) => applyFontSize(e.target.value)}
          >
            <option value="">Size</option>
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="6"
            max="200"
            placeholder="px"
            value={customSize}
            onChange={(e) => setCustomSize(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && customSize) {
                applyFontSize(customSize);
                setCustomSize("");
              }
            }}
            className="text-xs border border-l-0 border-slate-200 rounded-r px-1 py-1 w-12 focus:outline-none text-slate-600"
          />
        </div>

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }
          active={editor.isActive("heading", { level: 2 })}
          title="Heading 2"
        >
          <Heading2 size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 3 }).run()
          }
          active={editor.isActive("heading", { level: 3 })}
          title="Heading 3"
        >
          <Heading3 size={15} />
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive("bold")}
          title="Bold"
        >
          <Bold size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive("italic")}
          title="Italic"
        >
          <Italic size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={editor.isActive("underline")}
          title="Underline"
        >
          <UnderlineIcon size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive("strike")}
          title="Strikethrough"
        >
          <span className="text-xs font-bold line-through">S</span>
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleSubscript().run()}
          active={editor.isActive("subscript")}
          title="Subscript"
        >
          <SubIcon size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
          active={editor.isActive("superscript")}
          title="Superscript"
        >
          <SupIcon size={15} />
        </ToolbarBtn>
      </div>

      {/* Toolbar row 2 */}
      <div className="flex flex-wrap gap-0.5 p-2 border-b border-slate-200 bg-slate-50">
        {/* Text color picker */}
        <div className="relative">
          <button
            type="button"
            title="Warna teks"
            onMouseDown={(e) => {
              e.preventDefault();
              setShowColorPicker((p) => !p);
              setShowHighlightPicker(false);
            }}
            className="p-1.5 rounded hover:bg-slate-100 flex flex-col items-center"
          >
            <span className="text-xs font-bold text-slate-700">A</span>
            <span
              className="w-4 h-1 rounded-sm mt-0.5"
              style={{
                backgroundColor:
                  editor.getAttributes("textStyle").color || "#000",
              }}
            />
          </button>
          {showColorPicker && (
            <div className="absolute top-9 left-0 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-52">
              <p className="text-xs text-slate-500 mb-2">Warna Teks</p>
              <div className="grid grid-cols-6 gap-1.5 mb-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      editor.chain().focus().setColor(c).run();
                      setShowColorPicker(false);
                    }}
                    className="w-6 h-6 rounded border border-slate-200 hover:scale-110 transition-transform"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor.chain().focus().unsetColor().run();
                  setShowColorPicker(false);
                }}
                className="text-xs text-slate-500 hover:text-slate-700 w-full text-center"
              >
                Reset warna
              </button>
            </div>
          )}
        </div>

        {/* Highlight picker */}
        <div className="relative">
          <button
            type="button"
            title="Highlight"
            onMouseDown={(e) => {
              e.preventDefault();
              setShowHighlightPicker((p) => !p);
              setShowColorPicker(false);
            }}
            className="p-1.5 rounded hover:bg-slate-100"
          >
            <Highlighter size={15} className="text-slate-600" />
          </button>
          {showHighlightPicker && (
            <div className="absolute top-9 left-0 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-52">
              <p className="text-xs text-slate-500 mb-2">Warna Highlight</p>
              <div className="grid grid-cols-6 gap-1.5 mb-2">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      editor.chain().focus().setHighlight({ color: c }).run();
                      setShowHighlightPicker(false);
                    }}
                    className="w-6 h-6 rounded border border-slate-200 hover:scale-110 transition-transform"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor.chain().focus().unsetHighlight().run();
                  setShowHighlightPicker(false);
                }}
                className="text-xs text-slate-500 hover:text-slate-700 w-full text-center"
              >
                Hapus highlight
              </button>
            </div>
          )}
        </div>

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextAlign("left").run()}
          active={editor.isActive({ textAlign: "left" })}
          title="Rata kiri"
        >
          <AlignLeft size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextAlign("center").run()}
          active={editor.isActive({ textAlign: "center" })}
          title="Rata tengah"
        >
          <AlignCenter size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextAlign("right").run()}
          active={editor.isActive({ textAlign: "right" })}
          title="Rata kanan"
        >
          <AlignRight size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextAlign("justify").run()}
          active={editor.isActive({ textAlign: "justify" })}
          title="Justify"
        >
          <AlignJustify size={15} />
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
          title="Bullet list"
        >
          <List size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
          title="Numbered list"
        >
          <ListOrdered size={15} />
        </ToolbarBtn>

        {isInList && (
          <select
            className="text-xs border border-slate-200 rounded px-1 py-1 text-slate-600 bg-white focus:outline-none"
            title="Jenis Daftar"
            value={
              editor.getAttributes("orderedList").listStyleType ||
              editor.getAttributes("bulletList").listStyleType ||
              (editor.isActive("orderedList") ? "decimal" : "disc")
            }
            onChange={(e) => {
              editor.chain().focus().setListStyleType(e.target.value).run();
            }}
          >
            <option value="disc">&#8226; Default</option>
            <option value="disc">&#8226; Disc</option>
            <option value="circle">&#9675; Circle</option>
            <option value="square">&#9632; Square</option>
            <option value="decimal">1. Decimal</option>
            <option value="lower-alpha">a. Lower Alpha</option>
            <option value="upper-alpha">A. Upper Alpha</option>
            <option value="lower-roman">i. Lower Roman</option>
            <option value="upper-roman">I. Upper Roman</option>
          </select>
        )}

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().indent().run()}
          title="Indent paragraf"
        >
          <IndentIncrease size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().outdent().run()}
          title="Outdent paragraf"
        >
          <IndentDecrease size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextIndent().run()}
          active={
            !!(
              editor.getAttributes("paragraph").textIndent ||
              editor.getAttributes("heading").textIndent
            )
          }
          title="Indent baris pertama"
        >
          <span className="text-[11px] font-mono leading-none">&#182;&#8594;</span>
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          title="Insert tabel"
        >
          <TableIcon size={15} />
        </ToolbarBtn>
        {isInTable && (
          <>
            <ToolbarBtn
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              title="Tambah kolom kanan"
            >
              <Plus size={15} />
            </ToolbarBtn>
            <ToolbarBtn
              onClick={() => editor.chain().focus().deleteColumn().run()}
              title="Hapus kolom"
            >
              <Minus size={15} />
            </ToolbarBtn>
            <ToolbarBtn
              onClick={() => editor.chain().focus().addRowAfter().run()}
              title="Tambah baris"
            >
              <span className="text-xs font-bold">+R</span>
            </ToolbarBtn>
            <ToolbarBtn
              onClick={() => editor.chain().focus().deleteRow().run()}
              title="Hapus baris"
            >
              <span className="text-xs font-bold">-R</span>
            </ToolbarBtn>
            <ToolbarBtn
              onClick={() => editor.chain().focus().deleteTable().run()}
              title="Hapus tabel"
            >
              <span className="text-xs font-bold text-red-500">&#10005;T</span>
            </ToolbarBtn>
          </>
        )}

        <div className="w-px bg-slate-200 mx-1" />

        <ToolbarBtn
          onClick={() => fileInputRef.current.click()}
          title="Upload gambar"
        >
          <ImageIcon size={15} />
        </ToolbarBtn>
        <ToolbarBtn onClick={handleYoutube} title="Embed YouTube">
          <YoutubeIcon size={15} />
        </ToolbarBtn>
        <ToolbarBtn onClick={handleLink} title="Tambah link">
          <LinkIcon size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => {
            editor
              .chain()
              .focus()
              .insertContent({
                type: "pseudocodeBlock",
                content: [
                  {
                    type: "text",
                    text: "PROGRAM NamaProgram\nDEKLARASI\n  \nALGORITMA\n  ",
                  },
                ],
              })
              .run();
          }}
          active={editor.isActive("pseudocodeBlock")}
          title="Sisipkan blok pseudocode"
        >
          <span className="text-[11px] font-mono font-bold leading-none">PS</span>
        </ToolbarBtn>
      </div>

      {/* Image align bar — muncul saat gambar dipilih */}
      {imgSelected && (
        <div className="flex items-center gap-1 px-2 py-1 border-b border-slate-100 bg-slate-50">
          <span className="text-[10px] text-slate-400 mr-1">Posisi gambar:</span>
          {[
            { align: "left",   icon: <AlignLeft   size={13} />, label: "Kiri"   },
            { align: "center", icon: <AlignCenter size={13} />, label: "Tengah" },
            { align: "right",  icon: <AlignRight  size={13} />, label: "Kanan"  },
          ].map(({ align, icon, label }) => (
            <button
              key={align}
              type="button"
              title={`Gambar rata ${label}`}
              onMouseDown={(e) => { e.preventDefault(); setImageAlign(align); }}
              className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                currentImageAlign === align
                  ? "bg-primary-100 text-primary-700 font-medium"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageUpload}
      />
    </div>
  );
}
