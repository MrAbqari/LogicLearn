import { useEditor, EditorContent } from "@tiptap/react";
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
import api from "../../lib/axios";
import toast from "react-hot-toast";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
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

// ── Custom FontSize extension ─────────────────────────────────────────────────
const FontSize = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [
      {
        // Apply fontSize ke textStyle (inline) DAN ke listItem (agar ::marker ikut)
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
          // Set ke textStyle (teks) DAN ke listItem jika sedang di dalam list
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

// ── Custom ListStyleType extension ───────────────────────────────────────────
// Menambahkan atribut listStyleType ke orderedList dan bulletList
// sehingga guru bisa memilih: 1,2,3 / a,b,c / A,B,C / i,ii,iii / I,II,III / disc / circle / square
// Juga menyimpan fontFamily di listItem agar ::marker ikut ter-affect
const ListStyleType = Extension.create({
  name: "listStyleType",
  addGlobalAttributes() {
    return [
      {
        types: ["orderedList", "bulletList"],
        attributes: {
          listStyleType: {
            default: null,
            parseHTML: (el) => el.style.listStyleType || el.getAttribute("data-list-style") || null,
            renderHTML: (attrs) =>
              attrs.listStyleType
                ? { style: `list-style-type: ${attrs.listStyleType}`, "data-list-style": attrs.listStyleType }
                : {},
          },
        },
      },
      // fontFamily di listItem — agar marker ikut font terpilih
      {
        types: ["listItem"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el) => el.style.fontFamily || null,
            renderHTML: (attrs) =>
              attrs.fontFamily ? { style: `font-family: ${attrs.fontFamily}` } : {},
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

// ── Custom Indent extension (Tab / Shift+Tab) ────────────────────────────────
// Menggunakan padding-left pada paragraph/heading/list item.
// Setiap level = 2em indent. Maks 10 level.
const INDENT_STEP = 2;  // em
const INDENT_MAX  = 20; // em (10 level)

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
            if (["paragraph", "heading", "listItem", "taskItem"].includes(node.type.name)) {
              const current = node.attrs.indent || 0;
              const next = Math.min(current + INDENT_STEP, INDENT_MAX);
              if (next !== current && dispatch) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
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
            if (["paragraph", "heading", "listItem", "taskItem"].includes(node.type.name)) {
              const current = node.attrs.indent || 0;
              const next = Math.max(current - INDENT_STEP, 0);
              if (next !== current && dispatch) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              }
            }
          });
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      // Tab dan Shift-Tab ditangani oleh ListKeymap agar urutan prioritas benar
      // (list → tabel → paragraf). Tidak ada handler Tab di sini.
    };
  },
});

// ── Custom List keyboard shortcuts ───────────────────────────────────────────
// Mengatur perilaku keyboard di dalam list:
//   Shift+Enter  → baris baru dalam item yang sama (<br>), tidak buat item baru
//   Enter        → item list baru (default Tiptap, tidak diubah)
//   Enter di item kosong → keluar dari list, jadi paragraf biasa (seperti Word)
const ListKeymap = Extension.create({
  name: "listKeymap",
  priority: 200,
  addKeyboardShortcuts() {
    return {
      // Tab: list → sub-point | tabel → pindah cell | paragraf → indent
      Tab: ({ editor }) => {
        if (editor.isActive("table")) return false;
        if (editor.isActive("listItem")) {
          return editor.commands.sinkListItem("listItem");
        }
        return editor.commands.indent();
      },
      // Shift+Tab: list → naik level | paragraf → outdent
      "Shift-Tab": ({ editor }) => {
        if (editor.isActive("table")) return false;
        if (editor.isActive("listItem")) {
          return editor.commands.liftListItem("listItem");
        }
        return editor.commands.outdent();
      },
      // Shift+Enter: baris baru dalam item yang sama (BUKAN item baru)
      // Hanya berlaku di luar list — di dalam list, Enter sudah buat item baru
      "Shift-Enter": ({ editor }) => {
        if (editor.isActive("table")) return false;
        // Di dalam list: Shift+Enter = keluar dari list (seperti Word: Enter 2x)
        if (editor.isActive("listItem")) {
          const { state } = editor;
          const { $from } = state.selection;
          const node = $from.node($from.depth);
          // Jika item kosong → lift keluar dari list
          if (node && node.textContent === "") {
            return editor.commands.liftListItem("listItem");
          }
          // Jika item tidak kosong → buat item baru lalu lift (keluar dari list)
          return editor.chain()
            .splitListItem("listItem")
            .liftListItem("listItem")
            .run();
        }
        // Di luar list → hard break biasa
        return editor.commands.setHardBreak();
      },
    };
  },
});

// ── Custom TextIndent extension (indent baris pertama saja) ──────────────────
// Berbeda dari Indent (padding-left seluruh paragraf),
// TextIndent hanya menjorokkan baris pertama via text-indent CSS.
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
              attrs.textIndent ? { style: `text-indent: ${attrs.textIndent}` } : {},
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
          const current = editor.getAttributes("paragraph").textIndent ||
                          editor.getAttributes("heading").textIndent;
          // Toggle: jika sudah ada → hapus, jika belum → set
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
// Extends @tiptap/extension-image dengan atribut width/height + handle resize.
// ── Custom Pseudocode Node untuk RichEditor ──────────────────────────────────
const PseudocodeBlock = Node.create({
  name: "pseudocodeBlock",
  group: "block",
  content: "text*",   // text* saja — whitespace:"pre" akan handle newline sebagai text
  marks: "",
  code: true,
  defining: true,
  isolating: true,    // mencegah selection/operasi dari luar masuk ke dalam blok
  whitespace: "pre",  // preserve \n sebagai teks, tidak dikonversi ke hardBreak
  addAttributes() {
    return {};
  },
  parseHTML() {
    return [
      {
        tag: 'pre[data-type="pseudocode"]',
        priority: 51,  // lebih tinggi dari codeBlock default (50)
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-type": "pseudocode",
        style: "background:#1e293b;color:#4ade80;font-family:monospace;font-size:0.875rem;padding:1rem;border-radius:0.5rem;overflow-x:auto;white-space:pre-wrap;line-height:1.6;",
      }),
      0,
    ];
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        // Sisipkan 2 spasi
        return this.editor.commands.insertContent("  ");
      },
      "Shift-Tab": () => {
        // Hapus 2 spasi di awal baris jika ada
        const { state, dispatch } = this.editor.view;
        const { selection } = state;
        const { $from } = selection;
        const lineStart = $from.start();
        const textBefore = state.doc.textBetween(lineStart, $from.pos);
        if (textBefore.endsWith("  ")) {
          if (dispatch) {
            const tr = state.tr.delete($from.pos - 2, $from.pos);
            dispatch(tr);
          }
          return true;
        }
        return false;
      },
      Enter: ({ editor }) => {
        // Enter dalam pseudocode: baris baru dalam blok
        // Hanya aktif jika kursor benar-benar di dalam pseudocodeBlock
        if (!editor.isActive("pseudocodeBlock")) return false;
        return editor.commands.insertContent("\n");
      },
    };
  },
});

const ResizableImage = Image.extend({
  name: "resizableImage",
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => el.getAttribute("width") || el.style.width || null,
        renderHTML: (attrs) => {
          if (!attrs.width) return {};
          // Simpan baik sebagai attribute maupun style agar kompatibel
          return { width: attrs.width, style: `width: ${attrs.width}; max-width: 100%;` };
        },
      },
      height: {
        default: null,
        parseHTML: (el) => el.getAttribute("height") || el.style.height || null,
        renderHTML: (attrs) => {
          if (!attrs.height) return {};
          return { height: attrs.height };
        },
      },
      align: {
        default: "left",
        parseHTML: (el) => el.getAttribute("data-align") || "left",
        renderHTML: (attrs) => ({
          "data-align": attrs.align || "left",
        }),
      },
    };
  },
  // React NodeView untuk resize handle
  addNodeView() {
    return ({ node, updateAttributes, selected }) => {
      // Outer container — mengatur posisi horizontal (kiri/tengah/kanan)
      const outer = document.createElement("div");
      const applyAlign = (align) => {
        outer.style.cssText = `
          display: block;
          width: 100%;
          margin: 0.25rem 0;
          text-align: ${align || "left"};
        `;
      };
      applyAlign(node.attrs.align);

      const wrapper = document.createElement("div");
      wrapper.style.cssText = "display: inline-block; position: relative; max-width: 100%; vertical-align: bottom;";
      if (selected) wrapper.style.outline = "2px solid #6366f1";

      const img = document.createElement("img");
      img.src = node.attrs.src;
      img.alt = node.attrs.alt || "";
      if (node.attrs.width) {
        img.style.width = node.attrs.width;
        img.style.maxWidth = "100%";
      }
      if (node.attrs.height) img.style.height = node.attrs.height;
      img.style.display = "block";
      img.draggable = false;

      // Tombol alignment — muncul saat gambar dipilih (selected)
      const alignBar = document.createElement("div");
      alignBar.style.cssText = `
        position: absolute; top: -32px; left: 50%; transform: translateX(-50%);
        display: none; background: #1e293b; border-radius: 6px; padding: 2px 4px;
        gap: 2px; align-items: center; box-shadow: 0 2px 8px rgba(0,0,0,0.4);
        z-index: 10; white-space: nowrap;
      `;
      const makeAlignBtn = (label, alignVal, icon) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.title = label;
        btn.innerHTML = icon;
        btn.style.cssText = `
          background: none; border: none; color: #94a3b8; cursor: pointer;
          padding: 3px 6px; border-radius: 4px; font-size: 13px; line-height: 1;
        `;
        btn.addEventListener("mouseenter", () => { btn.style.background = "#334155"; btn.style.color = "#fff"; });
        btn.addEventListener("mouseleave", () => { btn.style.background = "none"; btn.style.color = "#94a3b8"; });
        btn.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          updateAttributes({ align: alignVal });
          applyAlign(alignVal);
          // Update active indicator
          alignBar.querySelectorAll("button").forEach(b => { b.style.color = "#94a3b8"; b.style.background = "none"; });
          btn.style.color = "#6366f1";
        });
        return btn;
      };
      alignBar.appendChild(makeAlignBtn("Rata kiri", "left", "⬛◻◻"));
      alignBar.appendChild(makeAlignBtn("Rata tengah", "center", "◻⬛◻"));
      alignBar.appendChild(makeAlignBtn("Rata kanan", "right", "◻◻⬛"));

      // Handle resize (pojok kanan bawah)
      const handle = document.createElement("div");
      handle.style.cssText = `
        position: absolute; bottom: -4px; right: -4px;
        width: 12px; height: 12px; background: #6366f1; border-radius: 2px;
        cursor: se-resize; opacity: 0; transition: opacity 0.15s;
        border: 2px solid white; box-shadow: 0 1px 3px rgba(0,0,0,0.3);
      `;
      wrapper.appendChild(alignBar);
      wrapper.appendChild(img);
      wrapper.appendChild(handle);
      outer.appendChild(wrapper);

      wrapper.addEventListener("mouseenter", () => { handle.style.opacity = "1"; });
      wrapper.addEventListener("mouseleave", () => { handle.style.opacity = "0"; });

      let startX, startY, startW, startH;

      const onMouseMove = (e) => {
        const dw = e.clientX - startX;
        const dh = e.clientY - startY;
        const newW = Math.max(40, startW + dw);
        // Proporsional jika tidak ada height eksplisit
        const ratio = startH / startW;
        const newH = startH ? Math.round(newW * ratio) : null;
        img.style.width = newW + "px";
        img.style.maxWidth = "100%";
        if (newH) img.style.height = newH + "px";
      };

      const onMouseUp = () => {
        const w = img.style.width;
        const h = img.style.height;
        updateAttributes({ width: w || null, height: h || null });
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      };

      handle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation(); // cegah Tiptap/editor drag handler ikut aktif
        startX = e.clientX;
        startY = e.clientY;
        startW = img.offsetWidth || 300;
        startH = img.offsetHeight || 200;
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
      });

      return {
        dom: outer,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false;
          img.src = updatedNode.attrs.src;
          if (updatedNode.attrs.width) {
            img.style.width = updatedNode.attrs.width;
            img.style.maxWidth = "100%";
          }
          if (updatedNode.attrs.height) img.style.height = updatedNode.attrs.height;
          // Update alignment
          applyAlign(updatedNode.attrs.align);
          // Tampilkan/sembunyikan alignBar saat selected berubah
          if (updatedNode.attrs.align !== undefined) {
            wrapper.style.outline = selected ? "2px solid #6366f1" : "";
            alignBar.style.display = selected ? "flex" : "none";
          }
          return true;
        },
        destroy() {},
      };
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
    className={`p-1.5 rounded transition-colors ${active ? "bg-primary-100 text-primary-700" : "text-slate-600 hover:bg-slate-100"}`}
  >
    {children}
  </button>
);

const FONT_SIZES = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64, 72,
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

// ── Helper: baca font family & size aktif dari state editor ─────────────────
// Lebih akurat dari editor.getAttributes() karena juga mendeteksi style dari
// teks yang di-paste (inline style di <span>) bukan hanya mark yang kita set.
function getActiveFontFamily(editor) {
  if (!editor) return "";
  // 1. Cek mark textStyle di posisi kursor
  const attrs = editor.getAttributes("textStyle");
  if (attrs.fontFamily) return attrs.fontFamily;
  // 2. Cek lewat ProseMirror state — iterasi marks di posisi kursor
  try {
    const { state } = editor;
    const { from, empty } = state.selection;
    const pos = empty ? from : from;
    const resolved = state.doc.resolve(pos);
    const marks = resolved.marks();
    for (const mark of marks) {
      if (mark.type.name === "textStyle" && mark.attrs.fontFamily) {
        return mark.attrs.fontFamily;
      }
    }
    // 3. Jika ada selection (blok), cek di posisi pertama selection
    if (!state.selection.empty) {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
        if (node.isText) {
          for (const mark of node.marks) {
            if (mark.type.name === "textStyle" && mark.attrs.fontFamily) {
              return mark.attrs.fontFamily;
            }
          }
        }
      });
    }
  } catch {}
  return "";
}

function getActiveFontSize(editor) {
  if (!editor) return "";
  // 1. Cek mark textStyle
  const attrs = editor.getAttributes("textStyle");
  if (attrs.fontSize) return parseInt(attrs.fontSize) || "";
  // 2. Cek listItem (font di marker)
  const liAttrs = editor.getAttributes("listItem");
  if (liAttrs.fontSize) return parseInt(liAttrs.fontSize) || "";
  // 3. Cek lewat ProseMirror state
  try {
    const { state } = editor;
    const { from, empty } = state.selection;
    const resolved = state.doc.resolve(empty ? from : from);
    for (const mark of resolved.marks()) {
      if (mark.type.name === "textStyle" && mark.attrs.fontSize) {
        return parseInt(mark.attrs.fontSize) || "";
      }
    }
    // Cek di node text dalam selection
    if (!state.selection.empty) {
      let found = "";
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
        if (node.isText && !found) {
          for (const mark of node.marks) {
            if (mark.type.name === "textStyle" && mark.attrs.fontSize) {
              found = parseInt(mark.attrs.fontSize) || "";
              return false;
            }
          }
        }
      });
      if (found) return found;
    }
  } catch {}
  return "";
}

export default function RichEditor({
  value,
  onChange,
  placeholder = "Tulis konten di sini...",
}) {
  const fileInputRef = useRef();
  const [customSize, setCustomSize] = useState("");
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);

  const COLORS = [
    "#000000",
    "#374151",
    "#6b7280",
    "#9ca3af",
    "#d1d5db",
    "#ffffff",
    "#dc2626",
    "#ea580c",
    "#d97706",
    "#65a30d",
    "#16a34a",
    "#0891b2",
    "#2563eb",
    "#7c3aed",
    "#c026d3",
    "#db2777",
    "#f43f5e",
    "#0d9488",
  ];

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // listItem dengan konten yang mendukung nested list (sub-point)
        // tapi tidak membolehkan multi-paragraph dalam satu item
        // "paragraph (bulletList | orderedList)?" artinya:
        //   - wajib 1 paragraph sebagai konten teks
        //   - boleh diikuti 1 nested list (opsional) untuk sub-point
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
      ResizableImage.configure({ inline: false, allowBase64: true }),
      Link.configure({
        openOnClick: false,  // di editor tidak langsung buka (guru perlu edit)
        autolink: false,     // TIDAK otomatis konversi teks jadi link (draw.io tetap teks)
        HTMLAttributes: {
          target: "_blank",        // buka di tab baru
          rel: "noopener noreferrer",
          class: "lms-link",       // class untuk styling tambahan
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

  if (!editor) return null;

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Simpan sebagai base64 dulu — upload ke Cloudinary saat Save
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

  const applyFontSize = (size) => {
    if (size) {
      editor.chain().focus()
        .setFontSize(size + "px")
        .updateAttributes("listItem", { fontSize: size + "px" })
        .run();
    } else {
      editor.chain().focus()
        .unsetFontSize()
        .updateAttributes("listItem", { fontSize: null })
        .run();
    }
  };

  const isInTable = editor.isActive("table");

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar baris 1 */}
      <div className="flex flex-wrap gap-0.5 p-2 border-b border-slate-100 bg-slate-50">
        {/* Undo/Redo */}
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

        {/* Font Family */}
        <select
          className="text-xs border border-slate-200 rounded px-1.5 py-1 text-slate-600 bg-white focus:outline-none max-w-[110px]"
          value={getActiveFontFamily(editor)}
          onChange={(e) => {
            const val = e.target.value;
            if (val) {
              editor.chain().focus()
                .setFontFamily(val)
                .updateAttributes("listItem", { fontFamily: val })
                .run();
            } else {
              editor.chain().focus()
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

        {/* Font Size — dropdown + input manual */}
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

        {/* Heading */}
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

        {/* Format */}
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

      {/* Toolbar baris 2 */}
      <div className="flex flex-wrap gap-0.5 p-2 border-b border-slate-200 bg-slate-50">
        {/* Warna teks */}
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

        {/* Highlight */}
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
                {[
                  "#fef08a",
                  "#bbf7d0",
                  "#bfdbfe",
                  "#fecaca",
                  "#e9d5ff",
                  "#fed7aa",
                  "#f0fdf4",
                  "#eff6ff",
                  "#fef2f2",
                  "#faf5ff",
                  "#fff7ed",
                  "#f0f9ff",
                ].map((c) => (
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

        {/* Align */}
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
          <span className="text-xs font-bold">≡</span>
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        {/* List */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
          title="Bullet list (•) — Enter: item baru | Shift+Enter: baris baru | Enter di item kosong: keluar list"
        >
          <List size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
          title="Numbered list (1, 2, 3) — Enter: item baru | Shift+Enter: baris baru | Enter di item kosong: keluar list"
        >
          <ListOrdered size={15} />
        </ToolbarBtn>

        {/* Jenis list — tampil saat salah satu list aktif */}
        {(editor.isActive("orderedList") || editor.isActive("bulletList")) && (
          <select
            className="text-xs border border-slate-200 rounded px-1 py-1 text-slate-600 bg-white focus:outline-none"
            title="Jenis penomoran / bullet"
            value={
              editor.getAttributes("orderedList").listStyleType ||
              editor.getAttributes("bulletList").listStyleType ||
              (editor.isActive("orderedList") ? "decimal" : "disc")
            }
            onChange={e => {
              editor.chain().focus().setListStyleType(e.target.value).run();
            }}
          >
            {/* Ordered */}
            <option value="decimal">1, 2, 3</option>
            <option value="lower-alpha">a, b, c</option>
            <option value="upper-alpha">A, B, C</option>
            <option value="lower-roman">i, ii, iii</option>
            <option value="upper-roman">I, II, III</option>
            {/* Bullet */}
            <option value="disc">● Disc</option>
            <option value="circle">○ Circle</option>
            <option value="square">■ Square</option>
          </select>
        )}

        <div className="w-px bg-slate-200 mx-1" />

        {/* Indent / Outdent — seluruh paragraf bergeser */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().indent().run()}
          title="Indent paragraf (Tab) — seluruh paragraf bergeser"
        >
          <IndentIncrease size={15} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor.chain().focus().outdent().run()}
          title="Outdent paragraf (Shift+Tab)"
        >
          <IndentDecrease size={15} />
        </ToolbarBtn>
        {/* Text Indent — hanya baris pertama menjorok */}
        <ToolbarBtn
          onClick={() => editor.chain().focus().setTextIndent().run()}
          active={!!(
            editor.getAttributes("paragraph").textIndent ||
            editor.getAttributes("heading").textIndent
          )}
          title="Indent baris pertama — hanya baris pertama menjorok ke dalam"
        >
          <span className="text-[11px] font-mono leading-none">¶→</span>
        </ToolbarBtn>

        <div className="w-px bg-slate-200 mx-1" />

        {/* Tabel */}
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
              <span className="text-xs font-bold text-red-500">✕T</span>
            </ToolbarBtn>
          </>
        )}

        <div className="w-px bg-slate-200 mx-1" />

        {/* Media */}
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
            editor.chain().focus().insertContent({
              type: "pseudocodeBlock",
              content: [{ type: "text", text: "PROGRAM NamaProgram\nDEKLARASI\n  \nALGORITMA\n  " }],
            }).run();
          }}
          active={editor.isActive("pseudocodeBlock")}
          title="Sisipkan blok pseudocode (Tab = indentasi)"
        >
          <span className="text-[11px] font-mono font-bold leading-none">PS</span>
        </ToolbarBtn>
      </div>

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
