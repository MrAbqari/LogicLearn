import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, Save, Send,
  Plus, Trash2, CheckCircle, Clock, FileText, X,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Bold as BoldIcon, Italic as ItalicIcon, Underline as UnderlineIcon, List, ListOrdered } from "lucide-react";

// ─── RichEditor ringan untuk jawaban siswa LKPD ──────────────────────────────
// Versi lebih ringan dari RichEditor guru: tanpa gambar/video/tabel/YouTube
// Mendukung: bold, italic, underline, list, pseudocode (Tab indent), link
const PseudocodeBlockJawaban = Node.create({
  name: "pseudocodeBlockJawaban",
  group: "block",
  content: "text*",
  code: true,
  defining: true,
  isolating: true,
  whitespace: "pre",
  parseHTML() {
    return [{ tag: "pre", getAttrs: (el) => el.getAttribute && el.getAttribute("data-type") === "pseudocode" ? {} : false }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["pre", mergeAttributes(HTMLAttributes, { "data-type": "pseudocode",
      style: "background:#1e293b;color:#4ade80;font-family:monospace;font-size:0.875rem;padding:1rem;border-radius:0.5rem;overflow-x:auto;white-space:pre-wrap;line-height:1.6;" }), 0];
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => { if (!editor.isActive("pseudocodeBlockJawaban")) return false; return editor.commands.insertContent("  "); },
      Enter: ({ editor }) => { if (!editor.isActive("pseudocodeBlockJawaban")) return false; return editor.commands.insertContent("\n"); },
    };
  },
});

function RichEditorJawaban({ value, onChange, placeholder }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ listItem: { content: "paragraph (bulletList|orderedList)?" } }),
      Underline,
      TextStyle,
      Color,
      PseudocodeBlockJawaban,
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: { attributes: { class: "prose prose-slate dark:prose-invert prose-sm max-w-none min-h-[120px] px-4 py-3 focus:outline-none text-slate-800 dark:text-slate-100", "data-placeholder": placeholder } },
  });

  if (!editor) return null;
  return (
    <div>
      {/* Mini toolbar */}
      <div className="flex flex-wrap gap-0.5 p-1.5 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50">
        {[
          { fn: () => editor.chain().focus().toggleBold().run(), active: editor.isActive("bold"), icon: <BoldIcon size={13} />, title: "Bold" },
          { fn: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive("italic"), icon: <ItalicIcon size={13} />, title: "Italic" },
          { fn: () => editor.chain().focus().toggleUnderline().run(), active: editor.isActive("underline"), icon: <UnderlineIcon size={13} />, title: "Underline" },
          { fn: () => editor.chain().focus().toggleBulletList().run(), active: editor.isActive("bulletList"), icon: <List size={13} />, title: "Bullet list" },
          { fn: () => editor.chain().focus().toggleOrderedList().run(), active: editor.isActive("orderedList"), icon: <ListOrdered size={13} />, title: "Numbered list" },
        ].map((b, i) => (
          <button key={i} type="button" onMouseDown={e => { e.preventDefault(); b.fn(); }} title={b.title}
            className={`p-1.5 rounded transition-colors ${b.active ? "bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-600"}`}>
            {b.icon}
          </button>
        ))}
        <button type="button" title="Sisipkan pseudocode"
          onMouseDown={e => { e.preventDefault();
            editor.chain().focus().insertContent({ type: "pseudocodeBlockJawaban", content: [{ type: "text", text: "PROGRAM ...\nDEKLARASI\n  \nALGORITMA\n  " }] }).run();
          }}
          className={`p-1.5 rounded transition-colors text-[11px] font-mono font-bold ${editor.isActive("pseudocodeBlockJawaban") ? "bg-primary-100 text-primary-700" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-600"}`}>
          PS
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

// ─── Helper: Pseudocode Textarea dengan Tab-indentasi ────────────────────────
function PseudocodeTextarea({ value, onChange, disabled, placeholder }) {
  const ref = useRef(null);
  // Simpan posisi kursor yang diinginkan setelah Tab
  const cursorPosRef = useRef(null);

  // Setelah React commit, kembalikan posisi kursor jika ada
  useEffect(() => {
    if (cursorPosRef.current !== null && ref.current) {
      const pos = cursorPosRef.current;
      ref.current.selectionStart = pos;
      ref.current.selectionEnd   = pos;
      cursorPosRef.current = null;
    }
  });

  const handleKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const el = ref.current;
      if (!el) return;
      const start = el.selectionStart;
      const end   = el.selectionEnd;
      const spaces = "  "; // 2 spasi sebagai indentasi
      const newVal = value.slice(0, start) + spaces + value.slice(end);
      cursorPosRef.current = start + spaces.length;
      onChange(newVal);
    }
  };

  return (
    <textarea
      ref={ref}
      className="w-full bg-slate-900 text-green-400 font-mono text-sm p-4 min-h-[200px] resize-y outline-none border-0 leading-relaxed"
      placeholder={placeholder || "PROGRAM NamaProgram\nDEKLARASI\n  A, B : integer\nALGORITMA\n  ..."}
      value={value || ""}
      onChange={e => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      spellCheck={false}
    />
  );
}

// ─── Helper: draf lokal (fallback autosave) ──────────────────────────────────
const draftKey = (sesiId) => `draft_lkpd_sesi_${sesiId}`;
function writeLocalDraft(sesiId, jawaban) {
  if (!sesiId) return;
  try {
    localStorage.setItem(draftKey(sesiId), JSON.stringify({ saved_at: Date.now(), jawaban }));
  } catch { /* storage penuh — abaikan */ }
}
function readLocalDraft(sesiId) {
  try {
    const raw = localStorage.getItem(draftKey(sesiId));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function clearLocalDraft(sesiId) {
  try { localStorage.removeItem(draftKey(sesiId)); } catch { /* noop */ }
}
// Merge draf lokal di atas data server — draf lokal selalu dianggap lebih baru
function mergeDraft(sesiId, serverJawaban) {
  const draft = readLocalDraft(sesiId);
  if (!draft || !draft.jawaban) return { jawaban: serverJawaban || {}, dariDraft: false };
  return { jawaban: { ...(serverJawaban || {}), ...draft.jawaban }, dariDraft: true };
}

// ─── Countdown tenggat ────────────────────────────────────────────────────────
function TenggatCountdown({ tenggatAt, setelahTenggat }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  if (!tenggatAt) return null;

  const target = new Date(tenggatAt).getTime();
  if (isNaN(target)) return null;
  const selisih = target - now;

  if (selisih <= 0) {
    return (
      <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
        ⚠️ Tenggat sudah lewat{setelahTenggat === "tutup" ? " — LKPD tidak dapat dikumpulkan" : ""}
      </p>
    );
  }

  const menit = Math.floor(selisih / 60000);
  const hari  = Math.floor(menit / 1440);
  const jam   = Math.floor((menit % 1440) / 60);
  const mnt   = menit % 60;
  const teks = hari > 0
    ? `${hari} hari ${jam} jam lagi`
    : jam > 0
      ? `${jam} jam ${mnt} menit lagi`
      : `${mnt} menit lagi`;

  return (
    <p className={`text-xs font-medium mt-1 ${menit < 60 ? "text-red-500 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
      ⏳ Tenggat: {teks}
    </p>
  );
}

// ─── Blok: Teks Instruksi (read-only) ────────────────────────────────────────
function BlokTeksInstruksi({ blok }) {
  return (
    <div className="card p-5 border-blue-100 dark:border-blue-800 select-none"
      onCopy={e => e.preventDefault()}
      onContextMenu={e => e.preventDefault()}
    >
      <div className="text-xs font-semibold text-blue-500 uppercase mb-3 tracking-wide flex items-center gap-1.5">
        📋 Instruksi
      </div>
      {blok.konten ? (
        <div className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed"
          dangerouslySetInnerHTML={{ __html: blok.konten }} />
      ) : (
        <p className="text-slate-400 italic text-sm">{blok.meta?.label || "Baca instruksi berikut."}</p>
      )}
    </div>
  );
}

// ─── Blok: Soal — RichEditor + tipe jawaban ───────────────────────────────────
// Soal menggunakan RichEditor untuk pertanyaan panjang + pilihan tipe jawaban
function BlokSoal({ blok, nilai, onChange, disabled }) {
  const tipeJawaban = blok.meta?.tipe_jawaban || "isian_panjang";
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef();

  const handleUploadFlowchart = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await api.post("/upload/image", form, { headers: { "Content-Type": "multipart/form-data" } });
      onChange(res.data.url);
      toast.success("Gambar berhasil diunggah");
    } catch { toast.error("Gagal mengunggah gambar"); }
    finally { setUploading(false); }
  };

  return (
    <div className="card overflow-hidden">
      {/* Konten soal: multi-blok (teks + pseudocode + gambar) atau konten tunggal */}
      {(blok.meta?.soal_bloks?.length > 0) ? (
        <div className="p-5 border-b border-slate-100 dark:border-slate-700 select-none bg-slate-50/50 dark:bg-slate-800/50"
          onCopy={e => e.preventDefault()} onContextMenu={e => e.preventDefault()}>
          <div className="text-xs font-semibold text-slate-500 uppercase mb-3 tracking-wide">Soal</div>
          <div className="space-y-3">
            {blok.meta.soal_bloks.map((sb, si) => {
              if (sb.tipe === "teks") {
                return sb.konten ? (
                  <div key={si} className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: sb.konten }} />
                ) : null;
              }
              if (sb.tipe === "pseudocode") {
                return (
                  <div key={si} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
                    <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
                      <span className="text-xs text-slate-400 font-mono">Pseudocode</span>
                      <div className="flex gap-1 ml-auto">
                        {["bg-red-500","bg-yellow-400","bg-green-500"].map((c,i) => (
                          <div key={i} className={`w-2.5 h-2.5 rounded-full ${c}`} />
                        ))}
                      </div>
                    </div>
                    <pre className="bg-slate-900 text-green-400 font-mono text-sm p-4 whitespace-pre-wrap leading-relaxed overflow-x-auto select-none"
                      onCopy={e => e.preventDefault()}>
                      {sb.konten || ""}
                    </pre>
                  </div>
                );
              }
              if (sb.tipe === "gambar") {
                const src = sb.url || sb.konten;
                return src ? (
                  <div key={si} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
                    <img src={src} alt="" className="max-w-full max-h-80 object-contain mx-auto block" />
                  </div>
                ) : null;
              }
              return null;
            })}
          </div>
        </div>
      ) : blok.konten ? (
        /* Backward compat: soal dengan konten teks tunggal */
        <div className="p-5 border-b border-slate-100 dark:border-slate-700 select-none bg-slate-50/50 dark:bg-slate-800/50"
          onCopy={e => e.preventDefault()} onContextMenu={e => e.preventDefault()}>
          <div className="text-xs font-semibold text-slate-500 uppercase mb-2 tracking-wide">Soal</div>
          <div className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed"
            dangerouslySetInnerHTML={{ __html: blok.konten }} />
        </div>
      ) : null}

      {/* Contoh pseudocode referensi terpisah (opsional) */}
      {blok.meta?.contoh_pseudocode && (
        <div className="p-5 border-b border-slate-100 dark:border-slate-700">
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
            <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
              <span className="text-xs text-slate-400 font-mono">Contoh Pseudocode</span>
              <span className="text-[10px] text-slate-500 ml-2">hanya contoh</span>
              <div className="flex gap-1 ml-auto">
                {["bg-red-500","bg-yellow-400","bg-green-500"].map((c,i) => (
                  <div key={i} className={`w-2.5 h-2.5 rounded-full ${c}`} />
                ))}
              </div>
            </div>
            <pre className="bg-slate-900 text-green-400 font-mono text-sm p-4 whitespace-pre-wrap leading-relaxed select-none"
              onCopy={e => e.preventDefault()}>{blok.meta.contoh_pseudocode}</pre>
          </div>
        </div>
      )}

      {/* Area jawaban */}
      <div className="p-5">
        {blok.meta?.label && (
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-3">
            {blok.meta.label}
          </label>
        )}

        {/* Isian singkat */}
        {tipeJawaban === "isian_singkat" && (
          <input type="text" className="input w-full"
            placeholder="Tulis jawaban singkat di sini..."
            value={nilai || ""} onChange={e => onChange(e.target.value)} disabled={disabled} />
        )}

        {/* Isian panjang → RichEditor agar bisa format, list, pseudocode, dsb. */}
        {tipeJawaban === "isian_panjang" && (
          <div className="border border-slate-200 dark:border-slate-600 rounded-xl overflow-hidden">
            {disabled ? (
              // Read-only: render HTML
              nilai ? (
                <div className="prose prose-slate dark:prose-invert prose-sm max-w-none p-4 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: nilai }} />
              ) : (
                <p className="p-4 text-slate-400 italic text-sm">Tidak ada jawaban</p>
              )
            ) : (
              // Editable: RichEditor
              <RichEditorJawaban
                value={nilai || ""}
                onChange={onChange}
                placeholder="Tulis jawabanmu di sini... (bisa bold, list, pseudocode, dsb.)"
              />
            )}
          </div>
        )}

        {/* Pseudocode */}
        {tipeJawaban === "pseudocode" && (
          <>
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
              <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
                <span className="text-xs text-slate-400 font-mono">Pseudocode</span>
                <span className="text-[10px] text-slate-500 ml-2">Tab = indentasi</span>
                <div className="flex gap-1 ml-auto">
                  {["bg-red-500","bg-yellow-400","bg-green-500"].map((c,i) => (
                    <div key={i} className={`w-2.5 h-2.5 rounded-full ${c}`} />
                  ))}
                </div>
              </div>
              <PseudocodeTextarea
                value={nilai || ""} onChange={onChange} disabled={disabled}
                placeholder={blok.meta?.placeholder || "PROGRAM NamaProgram\nDEKLARASI\n  A, B : integer\nALGORITMA\n  ..."}
              />
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              💡 Struktur: <code className="bg-slate-100 dark:bg-slate-700 px-1 rounded">PROGRAM → DEKLARASI → ALGORITMA</code>
              {" "} · Gunakan <kbd className="bg-slate-200 dark:bg-slate-600 px-1 rounded text-[10px]">Tab</kbd> untuk menjorok
            </p>
          </>
        )}

        {/* Upload flowchart */}
        {tipeJawaban === "flowchart" && (
          <>
            {nilai ? (
              <div className="relative group">
                <img src={nilai} alt="Flowchart" className="max-w-full rounded-xl border border-slate-200 dark:border-slate-600" />
                {!disabled && (
                  <button onClick={() => onChange("")}
                    className="absolute top-2 right-2 p-1.5 bg-red-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ) : (
              <button onClick={() => !disabled && fileRef.current?.click()}
                disabled={disabled || uploading}
                className="w-full border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl p-8 text-center hover:border-cyan-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                {uploading ? <LoadingSpinner size="sm" /> : (
                  <><div className="text-4xl mb-2">🖼️</div>
                  <p className="text-sm text-slate-500">Klik untuk unggah gambar flowchart</p>
                  <p className="text-xs text-slate-400 mt-1">JPG, PNG, atau gambar hasil foto</p></>
                )}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUploadFlowchart} />
            <p className="text-xs text-slate-400 mt-1.5">
              💡 Simbol: <span className="font-medium">oval</span>=Mulai/Selesai, <span className="font-medium">persegi</span>=Proses, <span className="font-medium">jajar genjang</span>=Input/Output
            </p>
          </>
        )}

        {/* Tabel variabel — skema baru: header + baris_awal + sel_terkunci */}
        {tipeJawaban === "tabel" && (() => {
          // Parse state tabel dari JSON: {kolom, baris, sel_terkunci}
          let tabelState;
          try { tabelState = nilai ? JSON.parse(nilai) : null; } catch { tabelState = null; }

          // Support skema lama (array of objects) dan baru ({kolom, baris, sel_terkunci})
          const isSchemaLama = Array.isArray(tabelState);
          const kolomList = isSchemaLama
            ? kolom
            : (tabelState?.kolom || blok.meta?.kolom || ["Kolom 1", "Kolom 2", "Kolom 3"]);
          const baris = isSchemaLama
            ? tabelState || []
            : (tabelState?.baris || []);
          const selTerkunci = isSchemaLama ? {} : (tabelState?.sel_terkunci || {});
          // Baris awal dari guru (pre-filled)
          const barisAwal = blok.meta?.baris_awal || [];

          // Merge baris awal ke baris jika baris masih kosong
          const finalBaris = baris.length === 0 && barisAwal.length > 0 ? barisAwal.map(r => ({ ...r })) : baris;

          const save = (newKolom, newBaris, newTerkunci) => {
            onChange(JSON.stringify({ kolom: newKolom, baris: newBaris, sel_terkunci: newTerkunci ?? selTerkunci }));
          };

          const updateCell = (ri, col, v) => {
            const newBaris = finalBaris.map((r, i) => i === ri ? { ...r, [col]: v } : r);
            save(kolomList, newBaris, selTerkunci);
          };
          const addRow = () => {
            const newRow = {}; kolomList.forEach(k => newRow[k] = "");
            save(kolomList, [...finalBaris, newRow], selTerkunci);
          };
          const removeRow = (ri) => {
            save(kolomList, finalBaris.filter((_, i) => i !== ri), selTerkunci);
          };
          const addCol = () => {
            const newCol = `Kolom ${kolomList.length + 1}`;
            const newBaris = finalBaris.map(r => ({ ...r, [newCol]: "" }));
            save([...kolomList, newCol], newBaris, selTerkunci);
          };
          const removeCol = (col) => {
            const newKolom = kolomList.filter(k => k !== col);
            const newBaris = finalBaris.map(r => { const nr = { ...r }; delete nr[col]; return nr; });
            const newTerkunci = { ...selTerkunci };
            Object.keys(newTerkunci).forEach(k => { if (k.includes(`:${col}`)) delete newTerkunci[k]; });
            save(newKolom, newBaris, newTerkunci);
          };
          const updateHeader = (oldCol, newCol) => {
            if (!newCol.trim() || kolomList.includes(newCol)) return;
            const newKolom = kolomList.map(k => k === oldCol ? newCol : k);
            const newBaris = finalBaris.map(r => {
              const nr = { ...r };
              if (oldCol in nr) { nr[newCol] = nr[oldCol]; delete nr[oldCol]; }
              return nr;
            });
            save(newKolom, newBaris, selTerkunci);
          };

          return (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-700/50">
                      {kolomList.map((k, ci) => (
                        <th key={ci} className="border border-slate-200 dark:border-slate-600 px-1 py-1 font-medium text-xs text-slate-600 dark:text-slate-300">
                          {disabled ? (
                            <span className="px-2">{k}</span>
                          ) : (
                            <div className="flex items-center gap-1">
                              <input
                                className="w-full bg-transparent text-xs font-medium outline-none px-1 py-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-600"
                                value={k}
                                onChange={e => updateHeader(k, e.target.value)}
                                onBlur={e => updateHeader(k, e.target.value.trim() || k)}
                              />
                              {kolomList.length > 1 && (
                                <button onClick={() => removeCol(k)} className="text-red-400 hover:text-red-600 flex-shrink-0 p-0.5">
                                  <X size={10} />
                                </button>
                              )}
                            </div>
                          )}
                        </th>
                      ))}
                      {!disabled && (
                        <th className="border border-slate-200 dark:border-slate-600 w-16 text-center">
                          <button onClick={addCol} className="text-xs text-teal-600 hover:text-teal-700 font-medium px-1">
                            + Kolom
                          </button>
                        </th>
                      )}
                      {!disabled && <th className="w-7 border border-slate-200 dark:border-slate-600" />}
                    </tr>
                  </thead>
                  <tbody>
                    {finalBaris.length === 0 && (
                      <tr><td colSpan={kolomList.length + 2} className="text-center py-4 text-slate-400 text-xs italic border border-slate-200 dark:border-slate-600">
                        Belum ada baris — klik "+ Tambah Baris"
                      </td></tr>
                    )}
                    {finalBaris.map((row, ri) => (
                      <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        {kolomList.map((k, ci) => {
                          const isTerkunci = selTerkunci[`${ri}:${k}`];
                          return (
                            <td key={ci} className={`border border-slate-200 dark:border-slate-600 p-0 ${isTerkunci ? "bg-slate-50 dark:bg-slate-800/50" : ""}`}>
                              {isTerkunci ? (
                                // Sel terkunci — tampil read-only dengan styling khusus
                                <div className="px-3 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">
                                  {row[k] || "–"}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  value={row[k] || ""}
                                  onChange={e => updateCell(ri, k, e.target.value)}
                                  disabled={disabled}
                                  placeholder="–"
                                  className="w-full px-3 py-2 bg-transparent outline-none text-sm text-slate-700 dark:text-slate-200 disabled:cursor-not-allowed"
                                />
                              )}
                            </td>
                          );
                        })}
                        {!disabled && <td className="border border-slate-200 dark:border-slate-600 w-16" />}
                        {!disabled && (
                          <td className="border border-slate-200 dark:border-slate-600 text-center">
                            <button onClick={() => removeRow(ri)} className="p-1 text-red-400 hover:text-red-600"><Trash2 size={13} /></button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!disabled && (
                <button onClick={addRow} className="mt-2 flex items-center gap-1.5 text-xs text-cyan-600 hover:text-cyan-700 font-medium">
                  <Plus size={13} /> Tambah Baris
                </button>
              )}
              <p className="text-xs text-slate-400 mt-2">💡 Sel abu-abu = diisi guru, tidak bisa diubah.</p>
            </>
          );
        })()}

        {/* Tidak ada jawaban — hanya soal/instruksi */}
        {tipeJawaban === "tidak_ada" && (
          <p className="text-xs text-slate-400 italic">Tidak ada kolom jawaban untuk bagian ini.</p>
        )}
      </div>
    </div>
  );
}

// ─── Backward-compat: Blok lama yang masih ada di DB ─────────────────────────
function BlokLegacy({ blok, nilai, onChange, disabled }) {
  const tipe = blok.tipe;
  if (tipe === "gambar") {
    return (
      <div className="card p-5">
        {blok.konten ? (
          <img src={blok.konten} alt={blok.meta?.keterangan || ""} className="max-w-full rounded-xl" />
        ) : <p className="text-slate-400 text-sm italic">Gambar tidak tersedia</p>}
      </div>
    );
  }
  // Konversi blok lama → BlokSoal dengan meta yang sesuai
  const metaConverted = {
    ...blok.meta,
    tipe_jawaban:
      tipe === "isian_singkat" ? "isian_singkat" :
      tipe === "isian_panjang" ? "isian_panjang" :
      tipe === "pseudocode"    ? "pseudocode" :
      tipe === "flowchart_upload" ? "flowchart" :
      tipe === "tabel_variabel"   ? "tabel" : "isian_panjang",
  };
  return <BlokSoal blok={{ ...blok, tipe: "soal", meta: metaConverted }} nilai={nilai} onChange={onChange} disabled={disabled} />;
}

// ─── Tabel Variabel standalone (backward compat) ─────────────────────────────
function BlokTabelVariabel({ blok, nilai, onChange, disabled }) {
  const metaConverted = { ...blok.meta, tipe_jawaban: "tabel" };
  return <BlokSoal blok={{ ...blok, tipe: "soal", meta: metaConverted }} nilai={nilai} onChange={onChange} disabled={disabled} />;
}

// ─── Komponen Nilai Banner ────────────────────────────────────────────────────
function NilaiBanner({ sesiId, lkpdId }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!lkpdId) return;
    api.get(`/lkpd/${lkpdId}/status`).then(r => setData(r.data)).catch(() => {});
  }, [lkpdId]);
  if (!data || !data.nilai) return null;

  // Rubrik dinamis (baru) atau fallback ke kolom lama
  const rubrikCustom = data.rubrik_custom;
  const hasCustom = rubrikCustom && rubrikCustom.length > 0;
  // Fallback backward compat
  const rubrikLama = [
    data.rubrik_keruntutan  ? { nama: "Keruntutan Berpikir",    nilai: data.rubrik_keruntutan }  : null,
    data.rubrik_argumentasi ? { nama: "Kemampuan Berargumen",   nilai: data.rubrik_argumentasi } : null,
    data.rubrik_kesimpulan  ? { nama: "Penarikan Kesimpulan",   nilai: data.rubrik_kesimpulan }  : null,
  ].filter(Boolean);

  const rubrikTampil = hasCustom ? rubrikCustom.filter(r => r.nilai !== null) : rubrikLama;

  return (
    <div className="card p-5 mb-6 border-green-200 dark:border-green-700">
      <div className="flex items-center gap-3 mb-4">
        <CheckCircle size={22} className="text-green-500 flex-shrink-0" />
        <p className="font-semibold text-green-800 dark:text-green-200">LKPD Sudah Dinilai</p>
      </div>

      {/* Nilai total */}
      <div className="flex items-center gap-4 mb-4">
        <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4 text-center min-w-[80px]">
          <p className="text-3xl font-bold text-green-700 dark:text-green-300">{data.nilai}</p>
          <p className="text-xs text-slate-400 mt-0.5">Nilai Total</p>
        </div>
        {/* Rubrik per kriteria */}
        <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {rubrikTampil.map((r, i) => (
            <div key={i} className="bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5 text-center">
              <p className="text-lg font-bold text-slate-700 dark:text-slate-200">
                {r.nilai}<span className="text-xs font-normal text-slate-400">/4</span>
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5 truncate">{r.nama}</p>
            </div>
          ))}
        </div>
      </div>

      {data.feedback_guru && (
        <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-200 dark:border-blue-700">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1.5">💬 Feedback Guru</p>
          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">{data.feedback_guru}</p>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function LkpdPage() {
  const { lkpdId } = useParams();
  const navigate = useNavigate();

  const [blokList, setBlokList] = useState([]);
  const [sesiId, setSesiId] = useState(null);
  const [status, setStatus] = useState("belum");
  const [jawaban, setJawaban] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tenggat, setTenggat] = useState(null);        // {at, mode}
  const [catatanTelat, setCatatanTelat] = useState(false);
  const [terkunci, setTerkunci] = useState(false);      // tenggat lewat + mode tutup
  const [saveStatus, setSaveStatus] = useState("idle"); // idle | saving | saved | error

  const autoSaveRef = useRef(null);
  const pendingRef  = useRef({});

  const tenggatLewat = !!(tenggat?.at && new Date(tenggat.at).getTime() <= Date.now());
  const kumpulkanDilarang = terkunci || (tenggatLewat && tenggat?.mode !== "telat");

  useEffect(() => {
    const init = async () => {
      try {
        const statusRes = await api.get(`/lkpd/${lkpdId}/status`);
        const st = statusRes.data;
        setStatus(st.status);
        setTenggat(st.tenggat_at ? { at: st.tenggat_at, mode: st.setelah_tenggat || "tutup" } : null);
        setCatatanTelat(!!st.catatan_telat);

        const blokRes = await api.get(`/lkpd/${lkpdId}/blok`);
        setBlokList(blokRes.data);

        // Tenggat lewat + mode tutup → tidak boleh memulai/mengumpulkan
        const lewatTutup = !!st.tenggat_at
          && new Date(st.tenggat_at).getTime() <= Date.now()
          && (st.setelah_tenggat || "tutup") === "tutup";

        const editable = (st.status === "belum" || st.status === "draft") && !lewatTutup;
        if (lewatTutup) setTerkunci(true);
        if (editable) {
          let sid = st.sesi_id;
          if (!sid) {
            const r = await api.post(`/lkpd/${lkpdId}/mulai`);
            sid = r.data.sesi_id;
            setStatus(r.data.status);
          }
          setSesiId(sid);
          if (sid) {
            const jwb = await api.get(`/lkpd/sesi/${sid}/jawaban`);
            // Restore draf lokal jika ada (dianggap lebih baru dari server)
            const merged = mergeDraft(sid, jwb.data.jawaban);
            setJawaban(merged.jawaban);
            if (merged.dariDraft) setSaveStatus("error");
          }
        } else {
          setSesiId(st.sesi_id);
          if (st.sesi_id) {
            const jwb = await api.get(`/lkpd/sesi/${st.sesi_id}/jawaban`);
            setJawaban(jwb.data.jawaban || {});
            if (jwb.data.sesi?.catatan_telat) setCatatanTelat(true);
          }
        }
      } catch (err) {
        toast.error(err.response?.data?.detail || "Gagal memuat LKPD");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [lkpdId]);

  const flushPending = useCallback(async () => {
    const pending = { ...pendingRef.current };
    pendingRef.current = {};
    if (!Object.keys(pending).length || !sesiId) return;
    // Selalu simpan draf lokal sebagai fallback
    writeLocalDraft(sesiId, jawaban);
    setSaveStatus("saving");
    try {
      await Promise.all(
        Object.entries(pending).map(([blok_id, konten]) =>
          api.post(`/lkpd/sesi/${sesiId}/jawab`, { blok_id: parseInt(blok_id), konten })
        )
      );
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }, [sesiId, jawaban]);

  const handleChange = useCallback((blokId, val) => {
    setJawaban(prev => {
      const next = { ...prev, [blokId]: val };
      if (sesiId) writeLocalDraft(sesiId, next);
      return next;
    });
    setSaveStatus("saving");
    pendingRef.current[blokId] = val;
    clearTimeout(autoSaveRef.current);
    autoSaveRef.current = setTimeout(() => { flushPending(); }, 2000);
  }, [sesiId, flushPending]);

  // Simpan draf saat tab ditutup / refresh
  useEffect(() => {
    const onBeforeUnload = () => { if (sesiId) writeLocalDraft(sesiId, jawaban); };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [sesiId, jawaban]);

  const handleSimpan = async () => {
    if (!sesiId) return;
    setSaving(true);
    setSaveStatus("saving");
    clearTimeout(autoSaveRef.current);
    try {
      await Promise.all(
        Object.entries(jawaban).map(([blok_id, konten]) =>
          api.post(`/lkpd/sesi/${sesiId}/jawab`, { blok_id: parseInt(blok_id), konten })
        )
      );
      pendingRef.current = {};
      clearLocalDraft(sesiId);
      setSaveStatus("saved");
      toast.success("Draf tersimpan ✓");
    } catch { setSaveStatus("error"); toast.error("Gagal menyimpan draf"); }
    finally { setSaving(false); }
  };

  const handleKumpulkan = async () => {
    if (!sesiId) return;
    if (kumpulkanDilarang) {
      toast.error("Tenggat sudah lewat — LKPD tidak dapat dikumpulkan");
      return;
    }
    if (!window.confirm("Yakin ingin mengumpulkan LKPD? Jawaban tidak bisa diubah setelah dikumpulkan.")) return;
    setSubmitting(true);
    try {
      await Promise.all(
        Object.entries(jawaban).map(([blok_id, konten]) =>
          api.post(`/lkpd/sesi/${sesiId}/jawab`, { blok_id: parseInt(blok_id), konten })
        )
      );
      const r = await api.post(`/lkpd/sesi/${sesiId}/kumpulkan`);
      setStatus("dikumpulkan");
      setCatatanTelat(!!r.data.catatan_telat);
      clearLocalDraft(sesiId);
      setSaveStatus("idle");
      toast.success("LKPD berhasil dikumpulkan! Menunggu penilaian guru.");
    } catch (err) {
      setSaveStatus("error");
      toast.error(err.response?.data?.detail || "Gagal mengumpulkan LKPD");
    } finally { setSubmitting(false); }
  };

  if (loading) return (
    <div className="flex justify-center items-center min-h-screen dark:bg-slate-900">
      <LoadingSpinner size="lg" />
    </div>
  );

  const isReadOnly = status === "dikumpulkan" || status === "dinilai" || terkunci;

  const statusBadge = {
    draft:       { label: "Draf", color: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
    dikumpulkan: { label: "Menunggu Penilaian", color: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" },
    dinilai:     { label: "Sudah Dinilai", color: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" },
    belum:       { label: "Belum Dimulai", color: "bg-slate-100 text-slate-500" },
  }[status] || { label: status, color: "bg-slate-100 text-slate-600" };

  return (
    <div className="min-h-screen bg-surface dark:bg-slate-900">
      <div className="max-w-3xl mx-auto px-4 py-8 pb-32">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate(-1)}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex-shrink-0">
            <ArrowLeft size={18} className="text-slate-600 dark:text-slate-300" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">E-LKPD</span>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusBadge.color}`}>
                {statusBadge.label}
              </span>
            </div>
            <h1 className="font-bold text-slate-800 dark:text-slate-100 text-lg truncate mt-0.5">
              Lembar Kerja Peserta Didik
            </h1>
            {tenggat && <TenggatCountdown tenggatAt={tenggat.at} setelahTenggat={tenggat.mode} />}
          </div>
        </div>

        {/* Banner terlambat */}
        {catatanTelat && (
          <div className="mb-4 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700">
            <p className="text-xs font-medium text-red-600 dark:text-red-300">⏰ Dikumpulkan terlambat</p>
          </div>
        )}

        {/* Banner terkunci karena tenggat */}
        {kumpulkanDilarang && status !== "dikumpulkan" && status !== "dinilai" && (
          <div className="card p-4 mb-6 border-red-200 dark:border-red-700 bg-red-50 dark:bg-red-900/20">
            <p className="text-sm font-medium text-red-700 dark:text-red-300">Tenggat sudah lewat</p>
            <p className="text-xs text-red-500 dark:text-red-400 mt-0.5">
              LKPD tidak dapat dikumpulkan{tenggat?.mode === "telat" ? "" : " (mode tutup)"}. Hubungi guru bila ada keterangan lebih lanjut.
            </p>
          </div>
        )}

        {/* Banner dikumpulkan */}
        {status === "dikumpulkan" && (
          <div className="card p-4 mb-6 border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20">
            <div className="flex items-center gap-3">
              <Clock size={20} className="text-amber-500 flex-shrink-0" />
              <div>
                <p className="font-semibold text-amber-800 dark:text-amber-200 text-sm">LKPD sudah dikumpulkan</p>
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">Menunggu penilaian dari guru.</p>
              </div>
            </div>
          </div>
        )}

        {/* Banner nilai */}
        {status === "dinilai" && <NilaiBanner sesiId={sesiId} lkpdId={lkpdId} />}

        {/* Blok konten */}
        <div className="space-y-4">
          {blokList.length === 0 && (
            <div className="card p-12 text-center text-slate-400">
              <FileText size={36} className="mx-auto mb-3 opacity-30" />
              <p>Belum ada konten LKPD</p>
            </div>
          )}
          {blokList.map((blok) => {
            const val = jawaban[blok.id] ?? "";
            const change = (v) => handleChange(blok.id, v);
            const disabled = isReadOnly;

            switch (blok.tipe) {
              case "teks_instruksi":
                return <BlokTeksInstruksi key={blok.id} blok={blok} />;
              case "soal":
                return <BlokSoal key={blok.id} blok={blok} nilai={val} onChange={change} disabled={disabled} />;
              case "tabel_variabel":
                return <BlokTabelVariabel key={blok.id} blok={blok} nilai={val} onChange={change} disabled={disabled} />;
              // backward compat
              case "isian_singkat":
              case "isian_panjang":
              case "pseudocode":
              case "flowchart_upload":
                return <BlokLegacy key={blok.id} blok={blok} nilai={val} onChange={change} disabled={disabled} />;
              case "gambar":
                return <BlokLegacy key={blok.id} blok={blok} nilai={val} onChange={change} disabled={disabled} />;
              default:
                return null;
            }
          })}
        </div>

        {/* Tombol aksi */}
        {!isReadOnly && sesiId && (
          <div className="fixed bottom-0 left-0 right-0 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-t border-slate-200 dark:border-slate-700 px-4 py-3 z-40">
            <div className="max-w-3xl mx-auto flex items-center gap-3">
              <button onClick={handleSimpan} disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-slate-300 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50">
                <Save size={15} /> {saving ? "Menyimpan..." : "Simpan Draf"}
              </button>
              {kumpulkanDilarang ? (
                <p className="flex-1 text-center text-xs text-red-500 dark:text-red-400 font-medium">
                  Tenggat sudah lewat — LKPD tidak dapat dikumpulkan
                </p>
              ) : (
                <button onClick={handleKumpulkan} disabled={submitting}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors disabled:opacity-50">
                  <Send size={15} /> {submitting ? "Mengumpulkan..." : "Kumpulkan LKPD"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Indikator autosave (non read-only) */}
        {!isReadOnly && (
          <p className={`text-xs mt-4 text-center ${
            saveStatus === "error" ? "text-amber-500" : "text-green-500"
          }`}>
            {saveStatus === "saving" ? "● Menyimpan..."
              : saveStatus === "error" ? "● Belum tersimpan — tersimpan lokal, akan dicoba lagi saat perubahan berikutnya"
              : saveStatus === "saved" ? "✓ Tersimpan otomatis"
              : ""}
          </p>
        )}
      </div>
    </div>
  );
}
