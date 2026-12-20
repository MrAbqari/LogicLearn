import { useState, useEffect, useRef } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Save,
  ChevronDown,
  ChevronUp,
  FileUp,
  Image as ImageIcon,
  Video,
  FileText,
  Lock,
  Unlock,
} from "lucide-react";
import api from "../../lib/axios";
import RichEditor from "../../components/editor/RichEditor";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import { Table as TableIcon } from "lucide-react";

// ── Draf lokal (autosave) ──────────────────────────────────────────────────
const kontenDraftKey = (subId) => `draft_konten_${subId}`;
const lkpdDraftKey   = (lkpdId) => `draft_lkpd_${lkpdId}`;

function writeDraft(key, data) {
  try { localStorage.setItem(key, JSON.stringify({ saved_at: Date.now(), ...data })); } catch {}
}
function readDraft(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function clearDraft(key) {
  try { localStorage.removeItem(key); } catch {}
}

const blankLkpdForm = () => ({
  judul: "", deskripsi: "", urutan: 0, kunci_sub_materi_id: null,
  rubrik_definisi: [], tenggat_at: "", setelah_tenggat: "tutup",
  terkunci: false, tersedia_mulai: "",
});

// Konversi ISO (backend) → value datetime-local
const isoToLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// datetime-local → ISO (dengan offset lokal, backend ubah ke UTC)
const localInputToIso = (v) => (v ? new Date(v).toISOString() : null);

// ── Editor pseudocode untuk contoh di soal (guru) ───────────────────────────
function ContohPseudocodeEditor({ value, onChange }) {
  const ref = useRef(null);
  const cursorPosRef = useRef(null);

  // Set kursor setelah React commit — lebih reliable dari requestAnimationFrame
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
      const spaces = "  "; // 2 spasi
      const newVal = value.slice(0, start) + spaces + value.slice(end);
      cursorPosRef.current = start + spaces.length;
      onChange(newVal);
    }
  };

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
      <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
        <span className="text-xs text-slate-400 font-mono">Contoh Pseudocode</span>
        <span className="text-[10px] text-slate-500 ml-2">akan tampil di soal (read-only untuk siswa)</span>
      </div>
      <textarea
        ref={ref}
        className="w-full bg-slate-900 text-green-400 font-mono text-sm p-4 min-h-[160px] resize-y outline-none border-0 leading-relaxed"
        placeholder={"PROGRAM NamaProgram\nDEKLARASI\n  A, B : integer\nALGORITMA\n  ..."}
        value={value || ""}
        onChange={e => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        spellCheck={false}
      />
    </div>
  );
}

// ─── Unified Items Section (Sub-materi + LKPD dicampur, drag-drop reorder) ──
function UnifiedItemsSection({
  materi, lkpdMap, fetchLkpd,
  onEditSubKonten, onEditSub, onDeleteSub, onToggleSubLock,
  showSubForm, setShowSubForm, subForm, setSubForm, editSubId, setEditSubId, handleSaveSub,
  lkpdForm, setLkpdForm, showLkpdForm, setShowLkpdForm, editLkpdId, setEditLkpdId,
  handleSaveLkpd, handleDeleteLkpd,
  openLkpdBlokEditor,
}) {
  const [items, setItems] = useState(null); // null = belum dimuat
  const [saving, setSaving] = useState(false);
  const dragIdx = useRef(null);
  const dragOverIdx = useRef(null);

  // Load unified items saat komponen mount
  useEffect(() => {
    api.get(`/materi/${materi.id}/items`)
      .then(r => setItems(r.data))
      .catch(() => {
        // Fallback: build dari data yang sudah ada
        const subs = (materi.sub_materi || []).map((s, i) => ({
          tipe: "sub", id: s.id, judul: s.judul, urutan_global: i * 2,
          konten_blok_count: s.konten_blok?.length || 0,
        }));
        const lkpds = (lkpdMap[materi.id] || []).map((l, i) => ({
          tipe: "lkpd", id: l.id, judul: l.judul, urutan_global: i * 2 + 1,
          jumlah_blok: l.jumlah_blok || 0, kunci_sub_materi_id: l.kunci_sub_materi_id,
        }));
        setItems([...subs, ...lkpds].sort((a, b) => a.urutan_global - b.urutan_global));
      });
    // Muat LKPD jika belum
    if (!lkpdMap[materi.id]) fetchLkpd(materi.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materi.id]);

  const refreshItems = () => {
    api.get(`/materi/${materi.id}/items`).then(r => setItems(r.data)).catch(() => {});
    fetchLkpd(materi.id);
  };

  // ── Drag handlers ─────────────────────────────────────────────────────────
  const onDragStart = (e, idx) => {
    dragIdx.current = idx;
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e, idx) => {
    e.preventDefault();
    dragOverIdx.current = idx;
  };
  const onDrop = async () => {
    if (dragIdx.current === null || dragOverIdx.current === null) return;
    if (dragIdx.current === dragOverIdx.current) return;

    const newItems = [...items];
    const [moved] = newItems.splice(dragIdx.current, 1);
    newItems.splice(dragOverIdx.current, 0, moved);
    // Assign urutan_global baru (0, 1, 2, ...)
    const updated = newItems.map((it, i) => ({ ...it, urutan_global: i }));
    setItems(updated);
    dragIdx.current = null;
    dragOverIdx.current = null;

    // Simpan ke backend
    setSaving(true);
    try {
      await api.put(`/materi/${materi.id}/reorder`, {
        items: updated.map(it => ({ tipe: it.tipe, id: it.id, urutan_global: it.urutan_global })),
      });
    } catch {
      toast.error("Gagal menyimpan urutan");
    } finally {
      setSaving(false);
    }
  };

  if (!items) return (
    <div className="border-t border-slate-100 px-4 py-4 flex justify-center">
      <LoadingSpinner size="sm" />
    </div>
  );

  const subDataMap = Object.fromEntries((materi.sub_materi || []).map(s => [s.id, s]));
  const lkpdDataMap = Object.fromEntries((lkpdMap[materi.id] || []).map(l => [l.id, l]));

  return (
    <div className="border-t border-slate-100 dark:border-slate-700 px-4 py-3">
      {/* Badge drag hint */}
      {items.length > 1 && (
        <p className="text-[10px] text-slate-400 mb-2 flex items-center gap-1">
          <ChevronUp size={11} /><ChevronDown size={11} /> Seret item untuk mengubah urutan
          {saving && <span className="ml-2 text-primary-500">Menyimpan...</span>}
        </p>
      )}

      {/* Unified list */}
      <div className="space-y-2 mb-3">
        {items.map((item, idx) => {
          const isSub = item.tipe === "sub";
          const sub = isSub ? subDataMap[item.id] : null;
          const lkpd = !isSub ? lkpdDataMap[item.id] : null;

          return (
            <div
              key={`${item.tipe}-${item.id}`}
              draggable
              onDragStart={e => onDragStart(e, idx)}
              onDragOver={e => onDragOver(e, idx)}
              onDrop={onDrop}
              className={`bg-white dark:bg-slate-800 rounded-xl border p-3 flex items-center gap-3 cursor-grab active:cursor-grabbing select-none
                ${isSub
                  ? "border-slate-200 dark:border-slate-600"
                  : "border-teal-100 dark:border-teal-800"
                }`}
            >
              {/* Drag handle + badge */}
              <div className="flex flex-col items-center gap-0.5 flex-shrink-0">
                <div className="text-slate-300 dark:text-slate-500 text-xs">⠿</div>
              </div>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded flex-shrink-0 ${
                isSub ? "bg-primary-100 text-primary-700" : "bg-teal-100 text-teal-700"
              }`}>
                {isSub ? "Sub" : "LKPD"}
              </span>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                  {isSub && (sub?.terkunci || item.terkunci) && (
                    <span className="mr-1" title="Sub-materi dikunci">🔒</span>
                  )}
                  {!isSub && (lkpdDataMap[item.id]?.terkunci || item.terkunci) && (
                    <span className="mr-1" title="LKPD dikunci">🔒</span>
                  )}
                  {item.judul}
                </p>
                <p className="text-xs text-slate-400">
                  {isSub
                    ? `${sub?.konten_blok?.length || item.konten_blok_count || 0} blok konten`
                    : `${lkpd?.jumlah_blok || item.jumlah_blok || 0} blok`
                  }
                </p>
              </div>

              {/* Aksi */}
              <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                {isSub ? (
                  <>
                    <button onClick={() => sub && onEditSubKonten(sub)}
                      className="text-xs px-2 py-1 bg-primary-50 text-primary-600 rounded-lg hover:bg-primary-100 transition-colors">
                      Edit Konten
                    </button>
                    <button onClick={() => sub && onEditSub(sub)}
                      className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg text-blue-500">
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => onToggleSubLock(sub || { id: item.id, terkunci: item.terkunci }).then(() => refreshItems())}
                      title={sub?.terkunci ? "Buka kunci sub-materi" : "Kunci sub-materi"}
                      className={`p-1.5 rounded-lg transition-colors ${
                        sub?.terkunci
                          ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                          : "text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}>
                      {sub?.terkunci ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                    <button onClick={() => onDeleteSub(item.id)}
                      className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-400">
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => openLkpdBlokEditor(item.id)}
                      className="text-xs px-2 py-1 bg-teal-50 text-teal-600 rounded-lg hover:bg-teal-100 transition-colors">
                      Edit Konten
                    </button>
                    <button onClick={() => {
                      const l = lkpdDataMap[item.id];
                      if (l) { setLkpdForm({ judul: l.judul, deskripsi: l.deskripsi || "", urutan: l.urutan, kunci_sub_materi_id: l.kunci_sub_materi_id, rubrik_definisi: l.rubrik_definisi || [], tenggat_at: isoToLocalInput(l.tenggat_at), setelah_tenggat: l.setelah_tenggat || "tutup", terkunci: l.terkunci || false, tersedia_mulai: isoToLocalInput(l.tersedia_mulai) }); }
                      setEditLkpdId(item.id); setShowLkpdForm(materi.id);
                    }} className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg text-blue-500">
                      <Pencil size={13} />
                    </button>
                    {/* Tombol lock LKPD */}
                    <button
                      onClick={async () => {
                        const l = lkpdDataMap[item.id];
                        if (!l) return;
                        await api.put(`/lkpd/${item.id}/terkunci`, { terkunci: !l.terkunci });
                        toast.success(l.terkunci ? "LKPD dibuka 🔓" : "LKPD dikunci 🔒");
                        refreshItems();
                      }}
                      title={lkpdDataMap[item.id]?.terkunci ? "Buka kunci LKPD" : "Kunci LKPD"}
                      className={`p-1.5 rounded-lg transition-colors ${
                        lkpdDataMap[item.id]?.terkunci
                          ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                          : "text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}>
                      {lkpdDataMap[item.id]?.terkunci ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                    <button onClick={() => handleDeleteLkpd(item.id, materi.id).then(() => refreshItems())}
                      className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-400">
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Form sub-materi */}
      {showSubForm === materi.id && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-600 p-3 space-y-3 mb-2">
          <p className="text-xs font-semibold text-slate-500 uppercase">Sub-materi {editSubId ? "— Edit" : "— Baru"}</p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="sm:col-span-3">
              <input className="input text-sm" value={subForm.judul}
                onChange={e => setSubForm({ ...subForm, judul: e.target.value })}
                placeholder="Judul sub-materi" />
            </div>
            <input type="number" className="input text-sm" value={subForm.urutan}
              onChange={e => setSubForm({ ...subForm, urutan: parseInt(e.target.value) })}
              placeholder="Urutan" />
          </div>
          {/* Jadwal buka otomatis sub-materi */}
          <div>
            <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">
              Tersedia Mulai (opsional — kosongkan = selalu tersedia)
            </p>
            <input type="datetime-local" className="input text-sm w-full"
              value={subForm.tersedia_mulai || ""}
              onChange={e => setSubForm({ ...subForm, tersedia_mulai: e.target.value })} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => { setShowSubForm(null); setEditSubId(null); setSubForm({ judul: "", urutan: 0 }); }}
              className="btn-secondary text-sm py-1.5">Batal</button>
            <button onClick={async () => { await handleSaveSub(materi.id); refreshItems(); }}
              className="btn-primary text-sm py-1.5">Simpan</button>
          </div>
        </div>
      )}

      {/* Form LKPD */}
      {showLkpdForm === materi.id && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-teal-200 dark:border-teal-700 p-3 space-y-2 mb-2">
          <p className="text-xs font-semibold text-teal-600 dark:text-teal-400 uppercase">E-LKPD {editLkpdId ? "— Edit" : "— Baru"}</p>
          <input className="input text-sm w-full" value={lkpdForm.judul}
            onChange={e => setLkpdForm(f => ({ ...f, judul: e.target.value }))}
            placeholder="Judul LKPD" />
          <textarea className="input text-sm w-full resize-none" rows={3} value={lkpdForm.deskripsi || ""}
            onChange={e => setLkpdForm(f => ({ ...f, deskripsi: e.target.value }))}
            placeholder="Deskripsi (opsional)" />

          {/* Tenggat pengumpulan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Tenggat Pengumpulan (opsional)</p>
              <input type="datetime-local" className="input text-sm w-full"
                value={lkpdForm.tenggat_at || ""}
                onChange={e => setLkpdForm(f => ({ ...f, tenggat_at: e.target.value }))} />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Setelah tenggat</p>
              <select className="input text-sm w-full"
                value={lkpdForm.setelah_tenggat || "tutup"}
                onChange={e => setLkpdForm(f => ({ ...f, setelah_tenggat: e.target.value }))}>
                <option value="tutup">🔒 Tutup (tidak bisa dikumpulkan)</option>
                <option value="telat">🕐 Izinkan dengan catatan terlambat</option>
              </select>
            </div>
          </div>
          <select className="input text-sm w-full"
            value={lkpdForm.kunci_sub_materi_id || ""}
            onChange={e => setLkpdForm(f => ({ ...f, kunci_sub_materi_id: e.target.value ? parseInt(e.target.value) : null }))}>
            <option value="">🔓 Terbuka dari awal (tidak dikunci)</option>
            {(materi.sub_materi || []).map(s => (
              <option key={s.id} value={s.id}>🔒 Kunci sampai "{s.judul}" selesai</option>
            ))}
          </select>

          {/* Lock manual + jadwal buka */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Akses Siswa</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox"
                  className="accent-amber-500"
                  checked={!!lkpdForm.terkunci}
                  onChange={e => setLkpdForm(f => ({ ...f, terkunci: e.target.checked }))} />
                <span className="text-sm text-slate-700 dark:text-slate-200">
                  🔒 Kunci LKPD (siswa tidak bisa akses)
                </span>
              </label>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">
                Buka Otomatis Mulai (opsional)
              </p>
              <input type="datetime-local" className="input text-sm w-full"
                value={lkpdForm.tersedia_mulai || ""}
                onChange={e => setLkpdForm(f => ({ ...f, tersedia_mulai: e.target.value }))} />
              <p className="text-[10px] text-slate-400 mt-0.5">Jika diisi, LKPD otomatis terbuka pada waktu ini</p>
            </div>
          </div>

          {/* Editor Rubrik Dinamis */}
          <div className="border border-slate-200 dark:border-slate-600 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Rubrik Penilaian ({(lkpdForm.rubrik_definisi || []).length} kriteria · skala 1–4)
              </p>
              <button
                onClick={() => {
                  const id = `r${Date.now()}`;
                  setLkpdForm(f => ({
                    ...f,
                    rubrik_definisi: [...(f.rubrik_definisi || []), { id, nama: "", deskripsi: "" }]
                  }));
                }}
                className="flex items-center gap-1 text-xs text-teal-600 hover:text-teal-700 font-medium">
                <Plus size={12} /> Tambah Kriteria
              </button>
            </div>
            {(lkpdForm.rubrik_definisi || []).length === 0 && (
              <p className="text-xs text-slate-400 italic">Belum ada kriteria. Klik "Tambah Kriteria" untuk menambahkan.</p>
            )}
            {(lkpdForm.rubrik_definisi || []).map((r, ri) => (
              <div key={r.id} className="flex items-start gap-2">
                <div className="flex-1 space-y-1">
                  <input className="input text-xs w-full" placeholder={`Nama kriteria ${ri + 1} (mis: Keruntutan Berpikir)`}
                    value={r.nama}
                    onChange={e => setLkpdForm(f => ({
                      ...f,
                      rubrik_definisi: f.rubrik_definisi.map((x, i) => i === ri ? { ...x, nama: e.target.value } : x)
                    }))} />
                  <input className="input text-xs w-full" placeholder="Deskripsi singkat (opsional)"
                    value={r.deskripsi || ""}
                    onChange={e => setLkpdForm(f => ({
                      ...f,
                      rubrik_definisi: f.rubrik_definisi.map((x, i) => i === ri ? { ...x, deskripsi: e.target.value } : x)
                    }))} />
                </div>
                <button onClick={() => setLkpdForm(f => ({
                  ...f,
                  rubrik_definisi: f.rubrik_definisi.filter((_, i) => i !== ri)
                }))} className="p-1 text-red-400 hover:text-red-600 mt-1 flex-shrink-0">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {(lkpdForm.rubrik_definisi || []).length > 0 && (
              <p className="text-[10px] text-slate-400 italic">
                Nilai: 1=Sangat Kurang · 2=Cukup · 3=Baik · 4=Sangat Baik · Nilai akhir = (skor / maks) × 100
              </p>
            )}
          </div>

          <div className="flex gap-2 justify-end">
            <button onClick={() => { setShowLkpdForm(null); setEditLkpdId(null); setLkpdForm(blankLkpdForm()); }}
              className="btn-secondary text-sm py-1.5">Batal</button>
            <button onClick={async () => { await handleSaveLkpd(materi.id); refreshItems(); }}
              className="btn-primary text-sm py-1.5 flex items-center gap-1.5">
              <Save size={13} /> Simpan
            </button>
          </div>
        </div>
      )}

      {/* Tombol tambah */}
      {showSubForm !== materi.id && showLkpdForm !== materi.id && (
        <div className="flex gap-3 mt-1">
          <button onClick={() => { setSubForm({ judul: "", urutan: items.length }); setEditSubId(null); setShowSubForm(materi.id); }}
            className="flex items-center gap-1.5 text-sm text-primary-600 hover:text-primary-700 font-medium py-1">
            <Plus size={15} /> Tambah Sub-materi
          </button>
          <button onClick={() => { setLkpdForm({ ...blankLkpdForm(), urutan: items.length }); setEditLkpdId(null); setShowLkpdForm(materi.id); }}
            className="flex items-center gap-1.5 text-sm text-teal-600 hover:text-teal-700 font-medium py-1">
            <Plus size={15} /> Tambah LKPD
          </button>
        </div>
      )}
    </div>
  );
}

export default function KelolaMateri() {
  const [materiList, setMateriList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  // Form state materi
  const [showMateriForm, setShowMateriForm] = useState(false);
  const [editMateriId, setEditMateriId] = useState(null);
  const [materiForm, setMateriForm] = useState({
    judul: "",
    deskripsi: "",
    urutan: 0,
  });

  // Form state sub materi
  const [showSubForm, setShowSubForm] = useState(null); // materi_id
  const [subForm, setSubForm] = useState({ judul: "", urutan: 0 });
  const [editSubId, setEditSubId] = useState(null);

  // Form state konten
  const [editingKonten, setEditingKonten] = useState(null); // sub_id
  const [editingBlokId, setEditingBlokId] = useState(null);
  const [kontenBloks, setKontenBloks] = useState([]);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Table modal state
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });

  // LKPD state
  const [lkpdMap, setLkpdMap] = useState({}); // {materi_id: [lkpd]}
  const [showLkpdForm, setShowLkpdForm] = useState(null); // materi_id
  const [editLkpdId, setEditLkpdId] = useState(null);
  const [lkpdForm, setLkpdForm] = useState(blankLkpdForm());
  const [editingLkpdBlok, setEditingLkpdBlok] = useState(null); // lkpd_id
  const [lkpdBloks, setLkpdBloks] = useState([]);
  const [showLkpdBlokForm, setShowLkpdBlokForm] = useState(false);
  const [lkpdBlokForm, setLkpdBlokForm] = useState({ tipe: "teks_instruksi", meta: { label: "", placeholder: "" }, konten: "" });

  const fetchMateri = async () => {
    const res = await api.get("/materi/");
    // Fetch detail tiap materi untuk dapat sub_materi
    const detailed = await Promise.all(
      res.data.map((m) => api.get(`/materi/${m.id}`)),
    );
    setMateriList(detailed.map((r) => r.data));
    setLoading(false);
  };

  useEffect(() => {
    fetchMateri();
  }, []);

  const handleSaveMateri = async () => {
    if (!materiForm.judul.trim()) {
      toast.error("Judul wajib diisi");
      return;
    }
    try {
      if (editMateriId) {
        await api.put(`/materi/${editMateriId}`, materiForm);
        toast.success("Materi diupdate");
      } else {
        await api.post("/materi/", materiForm);
        toast.success("Materi ditambahkan");
      }
      setShowMateriForm(false);
      setEditMateriId(null);
      setMateriForm({ judul: "", deskripsi: "", urutan: 0 });
      fetchMateri();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyimpan");
    }
  };

  const handleDeleteMateri = async (id) => {
    if (
      !confirm(
        "Yakin hapus materi ini? Semua sub-materi dan soal terkait akan ikut terhapus.",
      )
    )
      return;
    try {
      await api.delete(`/materi/${id}`);
      toast.success("Materi dihapus");
      fetchMateri();
    } catch {
      toast.error("Gagal menghapus");
    }
  };

  const handleSaveSub = async (materiId) => {
    if (!subForm.judul.trim()) {
      toast.error("Judul sub-materi wajib diisi");
      return;
    }
    try {
      const subPayload = {
        ...subForm,
        tersedia_mulai: subForm.tersedia_mulai ? localInputToIso(subForm.tersedia_mulai) : null,
      };
      if (editSubId) {
        await api.put(`/materi/sub/${editSubId}`, subPayload);
        toast.success("Sub-materi diupdate");
      } else {
        await api.post(`/materi/${materiId}/sub`, subPayload);
        toast.success("Sub-materi ditambahkan");
      }
      setShowSubForm(null);
      setEditSubId(null);
      setSubForm({ judul: "", urutan: 0, tersedia_mulai: "" });
      fetchMateri();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyimpan");
    }
  };

  const handleDeleteSub = async (subId) => {
    if (!confirm("Yakin hapus sub-materi ini?")) return;
    try {
      await api.delete(`/materi/sub/${subId}`);
      toast.success("Sub-materi dihapus");
      fetchMateri();
    } catch {
      toast.error("Gagal menghapus");
    }
  };

  // Kunci / buka kunci sub-materi (akses siswa)
  const handleToggleSubLock = async (sub) => {
    try {
      await api.put(`/materi/sub/${sub.id}/terkunci`, { terkunci: !sub.terkunci });
      toast.success(sub.terkunci ? "Sub-materi dibuka" : "Sub-materi dikunci 🔒");
      await fetchMateri();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengubah kunci sub-materi");
    }
  };

  // Kunci / buka kunci materi (akses siswa)
  const handleToggleMateriLock = async (materi) => {
    try {
      await api.put(`/materi/${materi.id}/terkunci`, { terkunci: !materi.terkunci });
      toast.success(materi.terkunci ? "Materi dibuka" : "Materi dikunci 🔒");
      await fetchMateri();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengubah kunci materi");
    }
  };

  const fetchLkpd = async (materiId) => {
    try {
      const res = await api.get(`/lkpd/materi/${materiId}`);
      setLkpdMap(prev => ({ ...prev, [materiId]: res.data }));
    } catch { /* kosongkan */ }
  };

  const handleSaveLkpd = async (materiId) => {
    if (!lkpdForm.judul.trim()) { toast.error("Judul LKPD wajib diisi"); return; }
    try {
      let lkpdId = editLkpdId;
      const payload = {
        ...lkpdForm,
        tenggat_at: localInputToIso(lkpdForm.tenggat_at),
        setelah_tenggat: lkpdForm.setelah_tenggat || "tutup",
        terkunci: !!lkpdForm.terkunci,
        tersedia_mulai: localInputToIso(lkpdForm.tersedia_mulai),
      };
      if (editLkpdId) {
        await api.put(`/lkpd/${editLkpdId}`, payload);
        toast.success("LKPD diupdate");
      } else {
        const r = await api.post(`/lkpd/materi/${materiId}`, {
          ...payload, urutan: (lkpdMap[materiId]?.length || 0),
        });
        lkpdId = r.data.id;
        toast.success("LKPD ditambahkan");
      }
      // Simpan rubrik
      if (lkpdId && lkpdForm.rubrik_definisi) {
        await api.put(`/lkpd/${lkpdId}/rubrik`, { rubrik: lkpdForm.rubrik_definisi });
      }
      setShowLkpdForm(null); setEditLkpdId(null);
      setLkpdForm(blankLkpdForm());
      fetchLkpd(materiId);
    } catch (err) { toast.error(err.response?.data?.detail || "Gagal menyimpan LKPD"); }
  };

  const handleDeleteLkpd = async (lkpdId, materiId) => {
    if (!confirm("Yakin hapus LKPD ini?")) return;
    try {
      await api.delete(`/lkpd/${lkpdId}`);
      toast.success("LKPD dihapus");
      fetchLkpd(materiId);
    } catch { toast.error("Gagal menghapus"); }
  };

  // State editor konten LKPD (full-page)
  const [editingLkpdKonten, setEditingLkpdKonten] = useState(null); // lkpd_id
  const [editingLkpdJudul, setEditingLkpdJudul] = useState("");
  const [lkpdKontenBloks, setLkpdKontenBloks] = useState([]);
  const [lkpdKontenEditIdx, setLkpdKontenEditIdx] = useState(null);
  const [draftDirty, setDraftDirty] = useState(false);
  // Guard autosave — track render sebelumnya agar tidak overwrite server data saat pertama buka
  const prevKontenBloksRef = useRef(null);
  const prevLkpdBloksRef = useRef(null);

  // Autosave draf lokal — konten sub-materi
  // Skip render pertama (saat state baru di-load dari server)
  useEffect(() => {
    if (editingKonten === null) return;
    if (prevKontenBloksRef.current === null) {
      prevKontenBloksRef.current = kontenBloks;
      return;
    }
    if (kontenBloks !== prevKontenBloksRef.current) {
      prevKontenBloksRef.current = kontenBloks;
      writeDraft(kontenDraftKey(editingKonten), { bloks: kontenBloks });
      setDraftDirty(true);
    }
  }, [kontenBloks, editingKonten]);

  // Autosave draf lokal — konten LKPD
  useEffect(() => {
    if (editingLkpdKonten === null) return;
    if (prevLkpdBloksRef.current === null) {
      prevLkpdBloksRef.current = lkpdKontenBloks;
      return;
    }
    if (lkpdKontenBloks !== prevLkpdBloksRef.current) {
      prevLkpdBloksRef.current = lkpdKontenBloks;
      writeDraft(lkpdDraftKey(editingLkpdKonten), { bloks: lkpdKontenBloks });
      setDraftDirty(true);
    }
  }, [lkpdKontenBloks, editingLkpdKonten]);

  const openLkpdBlokEditor = async (lkpdId) => {
    // Reset guard autosave tiap kali editor dibuka
    prevLkpdBloksRef.current = null;
    // Cari judul LKPD dari lkpdMap
    let judul = "LKPD";
    for (const arr of Object.values(lkpdMap)) {
      const found = arr?.find(l => l.id === lkpdId);
      if (found) { judul = found.judul; break; }
    }
    setEditingLkpdJudul(judul);
    setEditingLkpdKonten(lkpdId);
    setLkpdKontenEditIdx(null);
    try {
      const res = await api.get(`/lkpd/${lkpdId}/blok`);
      const serverBloks = res.data.map(b => ({
        tipe: b.tipe,
        konten: b.konten || "",
        url: null,
        public_id: null,
        urutan: b.urutan,
        meta: b.meta,
        _blokId: b.id,
      }));
      // Restore draf lokal hanya jika draft punya setidaknya sebanyak blok di server
      // — mencegah draft kosong/stale overwrite data server yang sudah disimpan
      const draft = readDraft(lkpdDraftKey(lkpdId));
      const draftValid = (
        draft &&
        Array.isArray(draft.bloks) &&
        draft.bloks.length > 0 &&
        draft.bloks.length >= serverBloks.length
      );
      const bloks = draftValid ? draft.bloks : serverBloks;
      if (draftValid) {
        toast("Draf lokal dipulihkan", { icon: "📂" });
        setDraftDirty(true);
      } else {
        clearDraft(lkpdDraftKey(lkpdId));
        setDraftDirty(false);
      }
      setLkpdKontenBloks(bloks);
    } catch { setLkpdKontenBloks([]); }
  };

  const addLkpdBlok = (tipe) => {
    setLkpdKontenBloks(prev => [
      ...prev,
      {
        tipe,
        konten: ["teks_instruksi"].includes(tipe) ? "" : null,
        url: null, public_id: null, urutan: prev.length,
        meta: tipe === "soal"
          ? { label: "", tipe_jawaban: "isian_panjang" }
          : tipe === "tabel_variabel"
            ? { kolom: ["Langkah", "Variabel A", "Variabel B", "Keterangan"], baris_awal: [], sel_terkunci: {} }
            : {},
      },
    ]);
  };

  const updateLkpdBlok = (idx, field, val) => {
    setLkpdKontenBloks(prev => prev.map((b, i) => i === idx ? { ...b, [field]: val } : b));
  };

  const removeLkpdBlok = (idx) => {
    setLkpdKontenBloks(prev => prev.filter((_, i) => i !== idx));
    if (lkpdKontenEditIdx === idx) setLkpdKontenEditIdx(null);
  };

  const handleUploadLkpdFile = async (idx, file) => {
    const reader = new FileReader();
    reader.onload = e => {
      updateLkpdBlok(idx, "konten", e.target.result);
      updateLkpdBlok(idx, "tipe", "gambar");
      updateLkpdBlok(idx, "url", null);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveLkpdKonten = async () => {
    const valid = lkpdKontenBloks.filter(b => {
      if (b.tipe === "teks_instruksi") {
        const stripped = (b.konten || "").replace(/<[^>]*>/g, "").trim();
        return stripped.length > 0;
      }
      if (b.tipe === "gambar") return !!(b.url || b.konten?.startsWith("data:"));
      return true;
    });
    if (valid.length === 0) { toast.error("Tambahkan minimal 1 blok konten"); return; }
    try {
      // Upload gambar base64 di soal_bloks sebelum simpan ke server
      const uploadedBloks = await Promise.all(valid.map(async (b) => {
        if (b.tipe !== "soal" || !b.meta?.soal_bloks?.length) return b;
        const uploadedSoalBloks = await Promise.all(b.meta.soal_bloks.map(async (sb) => {
          if (sb.tipe === "gambar" && sb.konten?.startsWith("data:")) {
            try {
              const formData = new FormData();
              const blob = await fetch(sb.konten).then(r => r.blob());
              formData.append("file", blob, "soal_gambar.png");
              const res = await api.post("/upload/gambar", formData, { headers: { "Content-Type": "multipart/form-data" } });
              return { ...sb, url: res.data.url, konten: null };
            } catch { return sb; }
          }
          return sb;
        }));
        return { ...b, meta: { ...(b.meta || {}), soal_bloks: uploadedSoalBloks } };
      }));

      await api.post(`/lkpd/${editingLkpdKonten}/konten/bulk`, {
        bloks: uploadedBloks.map((b, i) => ({
          tipe: b.tipe,
          konten: b.tipe === "gambar" ? (b.konten?.startsWith("data:") ? b.konten : null) : b.konten,
          url: b.url,
          meta: b.meta || null,
          urutan: i,
        })),
        replace: true,
      });
      toast.success("Konten LKPD berhasil disimpan");
      clearDraft(lkpdDraftKey(editingLkpdKonten));
      setDraftDirty(false);
      setEditingLkpdKonten(null);
      setLkpdKontenBloks([]);
      for (const [mid, arr] of Object.entries(lkpdMap)) {
        if (arr?.find(l => l.id === editingLkpdKonten)) { fetchLkpd(parseInt(mid)); break; }
      }
    } catch { toast.error("Gagal menyimpan konten LKPD"); }
  };

  const handleAddLkpdBlok = async () => {
    if (!editingLkpdBlok) return;
    try {
      await api.post(`/lkpd/${editingLkpdBlok}/blok`, {
        tipe: lkpdBlokForm.tipe,
        meta: lkpdBlokForm.meta,
        konten: lkpdBlokForm.konten || null,
        urutan: lkpdBloks.length,
      });
      toast.success("Blok ditambahkan");
      setShowLkpdBlokForm(false);
      setLkpdBlokForm({ tipe: "teks_instruksi", meta: { label: "", placeholder: "" }, konten: "" });
      const res = await api.get(`/lkpd/${editingLkpdBlok}/blok`);
      setLkpdBloks(res.data);
    } catch { toast.error("Gagal menambah blok"); }
  };

  const handleDeleteLkpdBlok = async (blokId) => {
    try {
      await api.delete(`/lkpd/blok/${blokId}`);
      setLkpdBloks(prev => prev.filter(b => b.id !== blokId));
      toast.success("Blok dihapus");
    } catch { toast.error("Gagal menghapus blok"); }
  };

  const openKontenEditor = (sub) => {
    // Reset guard autosave tiap kali editor dibuka
    prevKontenBloksRef.current = null;
    setEditingKonten(sub.id);
    setEditingBlokId(null);
    const serverBloks = sub.konten_blok.length > 0
      ? sub.konten_blok.map((b) => ({ ...b }))
      : [];
    // Restore draf lokal hanya jika draft punya setidaknya sebanyak blok di server
    const draft = readDraft(kontenDraftKey(sub.id));
    const draftValid = (
      draft &&
      Array.isArray(draft.bloks) &&
      draft.bloks.length > 0 &&
      draft.bloks.length >= serverBloks.length
    );
    const bloks = draftValid ? draft.bloks.map((b) => ({ ...b })) : serverBloks;
    if (draftValid) {
      toast("Draf lokal dipulihkan", { icon: "📂" });
      setDraftDirty(true);
    } else {
      clearDraft(kontenDraftKey(sub.id));
      setDraftDirty(false);
    }
    setKontenBloks(bloks);
  };

  const addBlok = (tipe) => {
    setKontenBloks((prev) => [
      ...prev,
      {
        tipe,
        konten: tipe === "teks" ? "" : null,
        url: null,
        public_id: null,
        urutan: prev.length,
      },
    ]);
  };

  const removeBlok = async (idx) => {
    const blok = kontenBloks[idx];
    // Hapus file dari Cloudinary kalau ada
    if (blok.public_id) {
      try {
        await api.delete(
          `/upload/file?public_id=${blok.public_id}&resource_type=${blok.tipe === "video" ? "video" : "image"}`,
        );
      } catch {}
    }
    setKontenBloks((prev) => prev.filter((_, i) => i !== idx));
    if (editingBlokId === idx) setEditingBlokId(null);
  };

  const updateBlok = (idx, field, val) => {
    setKontenBloks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, [field]: val } : b)),
    );
  };

  const removeBlokFile = async (idx) => {
    const blok = kontenBloks[idx];
    // Kalau sudah ada di Cloudinary, hapus dulu
    if (blok.public_id) {
      try {
        await api.delete(
          `/upload/file?public_id=${blok.public_id}&resource_type=${blok.tipe === "video" ? "video" : "image"}`,
        );
      } catch (e) {
        // gagal hapus cloud — abaikan, lanjut hapus lokal
      }
    }
    updateBlok(idx, "url", null);
    updateBlok(idx, "public_id", null);
    updateBlok(idx, "konten", null);
  };

  const handleUploadFile = async (idx, file, tipe) => {
    // Baca file sebagai base64 — simpan lokal dulu, upload saat Save
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target.result; // "data:image/...;base64,..."
      if (tipe === "gambar") {
        updateBlok(idx, "konten", base64); // simpan di konten sebagai base64
        updateBlok(idx, "tipe", "gambar");
        updateBlok(idx, "url", null); // belum ada URL
      } else if (tipe === "video" || tipe === "pdf") {
        // Video dan PDF tetap upload langsung karena terlalu besar untuk base64
        uploadLangsung(idx, file, tipe);
        return;
      }
    };
    reader.readAsDataURL(file);
  };

  const uploadLangsung = async (idx, file, tipe) => {
    setUploadingFile(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      let res;
      if (tipe === "video")
        res = await api.post("/upload/video", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      else if (tipe === "pdf")
        res = await api.post("/upload/pdf", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      updateBlok(idx, "url", res.data.url);
      updateBlok(idx, "public_id", res.data.public_id);
      toast.success("File berhasil diunggah");
    } catch {
      toast.error("Gagal mengunggah file");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleUploadDocx = async (file) => {
    setUploadingFile(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await api.post("/upload/docx", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const bloks = res.data.bloks.map((b, i) => ({ ...b, urutan: i }));
      setKontenBloks(bloks);
      setEditingBlokId(null);
      toast.success(`Dokumen diimpor: ${bloks.length} blok`);
    } catch {
      toast.error("Gagal mengimpor dokumen");
    } finally {
      setUploadingFile(false);
    }
  };

const handleSaveKonten = async () => {
  try {
    const valid = kontenBloks.filter(blok => {
      if (blok.tipe === "teks") {
        const html = blok.konten || ""
        const stripped = html.replace(/<[^>]*>/g, "").trim()
        return stripped.length > 0
      }
      if (blok.tipe === "gambar") return blok.url || blok.konten?.startsWith("data:")
      if (blok.tipe === "video") return !!blok.url
      if (blok.tipe === "pdf") return !!blok.url
      return false
    })

    if (valid.length === 0) {
      toast.error("Tambahkan minimal 1 konten")
      return
    }

    await api.post(`/materi/sub/${editingKonten}/konten/bulk`, {
      bloks: valid.map((b, i) => ({ ...b, urutan: i })),
      replace: true
    })
    clearDraft(kontenDraftKey(editingKonten))
    setDraftDirty(false)
    toast.success("Konten berhasil disimpan")
    setEditingKonten(null)
    setEditingBlokId(null)
    fetchMateri()
  } catch {
    toast.error("Gagal menyimpan konten")
  }
};

  const addTabelBlok = () => {
    const rows = tableSize.rows;
    const cols = tableSize.cols;
    let html = "<table><tbody>";
    // Header row
    html += "<tr>" + Array(cols).fill("<th>Header</th>").join("") + "</tr>";
    // Data rows
    for (let r = 1; r < rows; r++) {
      html += "<tr>" + Array(cols).fill("<td></td>").join("") + "</tr>";
    }
    html += "</tbody></table>";
    const newIdx = kontenBloks.length;
    setKontenBloks((prev) => [
      ...prev,
      { tipe: "teks", konten: html, urutan: newIdx },
    ]);
    setEditingBlokId(newIdx);
    setShowTableModal(false);
  };

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (editingLkpdKonten !== null) {
    return (
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <button onClick={() => { setEditingLkpdKonten(null); setLkpdKontenBloks([]); }}
              className="text-sm text-slate-500 hover:text-slate-800 mb-1 flex items-center gap-1">
              ← Kembali
            </button>
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Edit Konten LKPD: <span className="text-teal-600">{editingLkpdJudul}</span>
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {draftDirty && <span className="text-xs text-amber-500">● Draf tersimpan lokal</span>}
            <button onClick={handleSaveLkpdKonten} className="btn-primary flex items-center gap-2">
              <Save size={16} /> Simpan Konten
            </button>
          </div>
        </div>

        {/* Blok konten */}
        <div className="space-y-4 mb-4">
          {lkpdKontenBloks.length === 0 && (
            <div className="card p-8 text-center text-slate-400">
              Belum ada blok. Tambahkan blok di bawah.
            </div>
          )}
          {lkpdKontenBloks.map((blok, idx) => (
            <div key={idx} className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-500 capitalize bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full">
                  {blok.tipe === "teks_instruksi" ? "Teks/Soal" : blok.tipe}
                </span>
                <button onClick={() => removeLkpdBlok(idx)}
                  className="text-red-400 hover:text-red-600 p-1">
                  <X size={16} />
                </button>
              </div>

              {/* Teks Instruksi / Soal — RichEditor sama seperti sub-materi */}
              {blok.tipe === "teks_instruksi" && (
                <RichEditor
                  key={`lkpd-blok-${idx}-${blok._blokId || idx}`}
                  value={blok.konten || ""}
                  onChange={val => updateLkpdBlok(idx, "konten", val)}
                />
              )}

              {/* Gambar */}
              {blok.tipe === "gambar" && (
                <div>
                  {blok.url || blok.konten?.startsWith("data:") ? (
                    <div className="space-y-2">
                      <div className="relative inline-block">
                        <img src={blok.url || blok.konten} alt="" className="max-h-60 rounded-lg object-contain" />
                        <button onClick={() => { updateLkpdBlok(idx, "url", null); updateLkpdBlok(idx, "konten", null); }}
                          className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1"><X size={14} /></button>
                        {!blok.url && <span className="absolute bottom-2 left-2 bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">Belum disimpan</span>}
                      </div>
                      <input type="text" className="input text-sm w-full text-center italic border-0 border-b border-slate-200 rounded-none bg-transparent"
                        placeholder="Keterangan gambar (opsional)"
                        value={blok.meta?.keterangan || ""}
                        onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), keterangan: e.target.value })} />
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 dark:border-slate-600 rounded-xl cursor-pointer hover:border-teal-300 transition-colors">
                      <ImageIcon size={24} className="text-slate-400 mb-2" />
                      <span className="text-sm text-slate-500">Upload gambar</span>
                      <input type="file" accept="image/*" className="hidden"
                        onChange={e => { if (e.target.files[0]) handleUploadLkpdFile(idx, e.target.files[0]); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
              )}

              {/* Blok: Soal (baru — RichEditor + tipe jawaban) */}
              {blok.tipe === "soal" && (
                <div className="space-y-3">
                  {/* ── Konten Soal: multi-blok (teks + pseudocode + gambar) ── */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <p className="text-xs font-medium text-slate-500">Konten Soal / Pertanyaan</p>
                      <div className="flex gap-1.5">
                        <button type="button"
                          onClick={() => {
                            const sb = [...(blok.meta?.soal_bloks || [])];
                            // Jika belum punya soal_bloks, migrasi konten lama
                            if (sb.length === 0 && blok.konten) {
                              sb.push({ tipe: "teks", konten: blok.konten });
                            }
                            sb.push({ tipe: "teks", konten: "" });
                            updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: sb });
                            updateLkpdBlok(idx, "konten", null);
                          }}
                          className="text-[10px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors">
                          + Teks
                        </button>
                        <button type="button"
                          onClick={() => {
                            const sb = [...(blok.meta?.soal_bloks || [])];
                            if (sb.length === 0 && blok.konten) {
                              sb.push({ tipe: "teks", konten: blok.konten });
                            }
                            sb.push({ tipe: "pseudocode", konten: "" });
                            updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: sb });
                            updateLkpdBlok(idx, "konten", null);
                          }}
                          className="text-[10px] px-2 py-1 rounded-lg bg-slate-800 text-green-400 hover:bg-slate-700 transition-colors font-mono">
                          + Pseudocode
                        </button>
                        <button type="button"
                          onClick={() => {
                            const sb = [...(blok.meta?.soal_bloks || [])];
                            if (sb.length === 0 && blok.konten) {
                              sb.push({ tipe: "teks", konten: blok.konten });
                            }
                            sb.push({ tipe: "gambar", url: null });
                            updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: sb });
                            updateLkpdBlok(idx, "konten", null);
                          }}
                          className="text-[10px] px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors">
                          + Gambar
                        </button>
                      </div>
                    </div>

                    {/* Jika belum pakai soal_bloks → tampilkan RichEditor lama */}
                    {(!blok.meta?.soal_bloks || blok.meta.soal_bloks.length === 0) && (
                      <RichEditor
                        key={`soal-konten-${idx}-${blok._blokId || idx}`}
                        value={blok.konten || ""}
                        onChange={val => updateLkpdBlok(idx, "konten", val)}
                      />
                    )}

                    {/* Blok-blok konten soal */}
                    {(blok.meta?.soal_bloks || []).map((sb, si) => (
                      <div key={si} className="relative group">
                        {/* Tombol hapus blok soal */}
                        <button type="button"
                          onClick={() => {
                            const next = blok.meta.soal_bloks.filter((_, i) => i !== si);
                            // Jika tinggal 1 blok teks → migrasi balik ke konten biasa
                            if (next.length === 1 && next[0].tipe === "teks") {
                              updateLkpdBlok(idx, "konten", next[0].konten || "");
                              updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: [] });
                            } else {
                              updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: next });
                            }
                          }}
                          className="absolute top-2 right-2 z-10 p-1 rounded-lg bg-red-500/80 hover:bg-red-600 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <X size={12} />
                        </button>

                        {sb.tipe === "teks" && (
                          <RichEditor
                            value={sb.konten || ""}
                            onChange={val => {
                              const next = blok.meta.soal_bloks.map((s, i) => i === si ? { ...s, konten: val } : s);
                              updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: next });
                            }}
                          />
                        )}

                        {sb.tipe === "pseudocode" && (
                          <ContohPseudocodeEditor
                            value={sb.konten || ""}
                            onChange={val => {
                              const next = blok.meta.soal_bloks.map((s, i) => i === si ? { ...s, konten: val } : s);
                              updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: next });
                            }}
                          />
                        )}

                        {sb.tipe === "gambar" && (
                          <div>
                            {sb.url || sb.konten?.startsWith("data:") ? (
                              <div className="relative inline-block w-full">
                                <img
                                  src={sb.url || sb.konten}
                                  alt=""
                                  className="max-h-60 rounded-xl object-contain border border-slate-200 dark:border-slate-600"
                                />
                              </div>
                            ) : (
                              <label className="flex flex-col items-center justify-center h-28 border-2 border-dashed border-teal-200 dark:border-teal-700 rounded-xl cursor-pointer hover:border-teal-400 transition-colors">
                                <span className="text-2xl mb-1">🖼️</span>
                                <span className="text-xs text-slate-500">Klik untuk upload gambar soal</span>
                                <input type="file" accept="image/*" className="hidden"
                                  onChange={async e => {
                                    const file = e.target.files[0];
                                    if (!file) return;
                                    // Simpan sebagai base64 lokal, upload saat Save
                                    const reader = new FileReader();
                                    reader.onload = ev => {
                                      const next = blok.meta.soal_bloks.map((s, i) =>
                                        i === si ? { ...s, konten: ev.target.result, url: null } : s
                                      );
                                      updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), soal_bloks: next });
                                    };
                                    reader.readAsDataURL(file);
                                    e.target.value = "";
                                  }} />
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Toggle contoh pseudocode tambahan (opsional, sudah ada sebelumnya) */}
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="accent-teal-600 w-4 h-4"
                      checked={!!blok.meta?.tampil_contoh_pseudocode}
                      onChange={e => {
                        const meta = { ...(blok.meta || {}) };
                        if (e.target.checked) {
                          meta.tampil_contoh_pseudocode = true;
                          if (meta.contoh_pseudocode == null) meta.contoh_pseudocode = "";
                        } else {
                          delete meta.tampil_contoh_pseudocode;
                          delete meta.contoh_pseudocode;
                        }
                        updateLkpdBlok(idx, "meta", meta);
                      }}
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">Tambah blok pseudocode referensi terpisah (kolom kiri/kanan)</span>
                  </label>
                  {blok.meta?.tampil_contoh_pseudocode && (
                    <ContohPseudocodeEditor
                      value={blok.meta.contoh_pseudocode || ""}
                      onChange={val => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), tampil_contoh_pseudocode: true, contoh_pseudocode: val })}
                    />
                  )}
                  {/* Label kolom jawaban */}
                  <input type="text" className="input text-sm w-full"
                    placeholder="Label kolom jawaban (contoh: Tuliskan pseudocode di bawah ini)"
                    value={blok.meta?.label || ""}
                    onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), label: e.target.value })} />
                  {/* Tipe jawaban */}
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1.5">Tipe Kolom Jawaban Siswa</p>
                    <select className="input text-sm w-full"
                      value={blok.meta?.tipe_jawaban || "isian_panjang"}
                      onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), tipe_jawaban: e.target.value })}>
                      <option value="isian_singkat">✏️ Isian Singkat (1 baris)</option>
                      <option value="isian_panjang">📝 Isian Panjang (paragraf)</option>
                      <option value="pseudocode">💻 Pseudocode (editor kode)</option>
                      <option value="flowchart">📐 Upload Flowchart (gambar)</option>
                      <option value="tabel">📊 Tabel Variabel</option>
                      <option value="tidak_ada">— Tidak ada kolom jawaban</option>
                    </select>
                  </div>
                  {/* Preview kolom jawaban */}
                  <div className="mt-2 p-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-600">
                    <p className="text-[10px] text-slate-400 uppercase font-semibold mb-2">Preview kolom jawaban siswa</p>
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "isian_singkat" && (
                      <div className="border-b-2 border-slate-300 dark:border-slate-500 py-2 text-sm text-slate-400 italic text-center">_______________</div>
                    )}
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "isian_panjang" && (
                      <div className="border-2 border-slate-200 dark:border-slate-600 rounded-lg h-16 flex items-center justify-center text-xs text-slate-400 italic">Area jawaban teks</div>
                    )}
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "pseudocode" && (
                      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-600">
                        <div className="bg-slate-800 px-2 py-1 text-[10px] text-slate-400 font-mono">Pseudocode Editor (Tab = indentasi)</div>
                        <div className="bg-slate-900 p-2 text-xs text-green-400 font-mono opacity-50">PROGRAM ... ↵DEKLARASI ↵  ... ↵ALGORITMA ↵  ...</div>
                      </div>
                    )}
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "flowchart" && (
                      <div className="border-2 border-dashed border-teal-200 dark:border-teal-700 rounded-lg h-12 flex items-center justify-center text-xs text-teal-500">🖼️ Upload gambar flowchart</div>
                    )}
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "tabel" && (
                      <div className="text-xs text-slate-400 italic text-center">📊 Tabel variabel interaktif</div>
                    )}
                    {(blok.meta?.tipe_jawaban || "isian_panjang") === "tidak_ada" && (
                      <div className="text-xs text-slate-400 italic text-center">— Tidak ada kolom jawaban</div>
                    )}
                  </div>
                </div>
              )}

              {/* Blok: Isian Singkat (legacy) */}
              {blok.tipe === "isian_singkat" && (
                <div className="space-y-2">
                  <input type="text" className="input text-sm w-full" placeholder="Label pertanyaan"
                    value={blok.meta?.label || ""}
                    onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), label: e.target.value })} />
                  <div className="border-b-2 border-slate-300 dark:border-slate-500 py-2 text-sm text-slate-400 italic">Kolom isian singkat</div>
                </div>
              )}

              {/* Blok: Isian Panjang (legacy) */}
              {blok.tipe === "isian_panjang" && (
                <div className="space-y-2">
                  <input type="text" className="input text-sm w-full" placeholder="Label pertanyaan"
                    value={blok.meta?.label || ""}
                    onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), label: e.target.value })} />
                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-600 rounded-xl h-16 flex items-center justify-center text-sm text-slate-400 italic">Area jawaban panjang</div>
                </div>
              )}

              {/* Blok: Pseudocode (legacy) */}
              {blok.tipe === "pseudocode" && (
                <div className="space-y-2">
                  <input type="text" className="input text-sm w-full" placeholder="Label"
                    value={blok.meta?.label || ""}
                    onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), label: e.target.value })} />
                  <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
                    <div className="bg-slate-800 px-3 py-1.5 text-xs text-slate-400 font-mono">Pseudocode Editor</div>
                    <div className="bg-slate-900 p-3 text-xs text-green-400 font-mono opacity-50">PROGRAM ... ↵DEKLARASI ↵  ... ↵ALGORITMA ↵  ...</div>
                  </div>
                </div>
              )}

              {/* Blok: Upload Flowchart (legacy) */}
              {blok.tipe === "flowchart_upload" && (
                <div className="space-y-2">
                  <input type="text" className="input text-sm w-full" placeholder="Label"
                    value={blok.meta?.label || ""}
                    onChange={e => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), label: e.target.value })} />
                  <div className="border-2 border-dashed border-teal-200 dark:border-teal-700 rounded-xl h-16 flex items-center justify-center text-sm text-teal-500">🖼️ Area upload flowchart</div>
                </div>
              )}

              {/* Tabel Variabel — Editor Guru */}
              {blok.tipe === "tabel_variabel" && (() => {
                const kolom = blok.meta?.kolom || ["Langkah", "Variabel A", "Variabel B", "Keterangan"];
                const barisAwal = blok.meta?.baris_awal || [];
                const selTerkunci = blok.meta?.sel_terkunci || {};

                const updateMeta = (patch) => updateLkpdBlok(idx, "meta", { ...(blok.meta || {}), ...patch });

                // Kolom helpers
                const addKolom = () => {
                  const newKol = `Kolom ${kolom.length + 1}`;
                  const newBaris = barisAwal.map(r => ({ ...r, [newKol]: "" }));
                  updateMeta({ kolom: [...kolom, newKol], baris_awal: newBaris });
                };
                const removeKolom = (k) => {
                  if (kolom.length <= 1) return;
                  const newKolom = kolom.filter(c => c !== k);
                  const newBaris = barisAwal.map(r => { const nr = { ...r }; delete nr[k]; return nr; });
                  const newTerkunci = { ...selTerkunci };
                  Object.keys(newTerkunci).forEach(key => { if (key.includes(`:${k}`)) delete newTerkunci[key]; });
                  updateMeta({ kolom: newKolom, baris_awal: newBaris, sel_terkunci: newTerkunci });
                };
                const updateHeaderKolom = (oldK, newK) => {
                  if (!newK.trim() || kolom.includes(newK)) return;
                  const newKolom = kolom.map(c => c === oldK ? newK : c);
                  const newBaris = barisAwal.map(r => {
                    const nr = { ...r };
                    if (oldK in nr) { nr[newK] = nr[oldK]; delete nr[oldK]; }
                    return nr;
                  });
                  const newTerkunci = {};
                  Object.entries(selTerkunci).forEach(([key, v]) => {
                    newTerkunci[key.replace(`:${oldK}`, `:${newK}`)] = v;
                  });
                  updateMeta({ kolom: newKolom, baris_awal: newBaris, sel_terkunci: newTerkunci });
                };

                // Baris helpers
                const addBaris = () => {
                  const r = {}; kolom.forEach(k => r[k] = "");
                  updateMeta({ baris_awal: [...barisAwal, r] });
                };
                const removeBaris = (ri) => {
                  const newBaris = barisAwal.filter((_, i) => i !== ri);
                  // Shift terkunci keys: ri → ri-1 for rows > ri
                  const newTerkunci = {};
                  Object.entries(selTerkunci).forEach(([key, v]) => {
                    const [riStr, ...rest] = key.split(":");
                    const rowIdx = parseInt(riStr, 10);
                    if (rowIdx === ri) return; // drop
                    const newRow = rowIdx > ri ? rowIdx - 1 : rowIdx;
                    newTerkunci[`${newRow}:${rest.join(":")}`] = v;
                  });
                  updateMeta({ baris_awal: newBaris, sel_terkunci: newTerkunci });
                };
                const updateCellAwal = (ri, k, v) => {
                  const newBaris = barisAwal.map((r, i) => i === ri ? { ...r, [k]: v } : r);
                  updateMeta({ baris_awal: newBaris });
                };
                const toggleTerkunci = (ri, k) => {
                  const key = `${ri}:${k}`;
                  const newTerkunci = { ...selTerkunci };
                  if (newTerkunci[key]) delete newTerkunci[key];
                  else newTerkunci[key] = true;
                  updateMeta({ sel_terkunci: newTerkunci });
                };

                return (
                  <div className="space-y-3">
                    {/* Label */}
                    <input type="text" className="input text-sm w-full"
                      placeholder="Label tabel (contoh: Penelusuran variabel)"
                      value={blok.meta?.label || ""}
                      onChange={e => updateMeta({ label: e.target.value })} />

                    {/* Instruksi singkat */}
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 bg-blue-50 dark:bg-blue-900/20 rounded-lg px-3 py-2 leading-relaxed">
                      💡 <strong>Cara pakai:</strong> Tambah/hapus kolom dan baris. Isi sel yang ingin dikunci (pra-isi guru) lalu klik ikon 🔒 agar siswa tidak bisa mengubahnya. Sel kosong yang tidak dikunci bisa diisi siswa.
                    </div>

                    {/* Tabel editor */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-600">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-700/50">
                            {/* No. kolom */}
                            <th className="border border-slate-200 dark:border-slate-600 w-8 px-1 py-1.5 text-center text-slate-400 font-normal">#</th>
                            {kolom.map((k, ci) => (
                              <th key={ci} className="border border-slate-200 dark:border-slate-600 px-1 py-1 min-w-[100px]">
                                <div className="flex items-center gap-1">
                                  <input
                                    className="flex-1 bg-transparent text-xs font-semibold outline-none px-1 py-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-600 min-w-0"
                                    value={k}
                                    onChange={e => updateHeaderKolom(k, e.target.value)}
                                    onBlur={e => updateHeaderKolom(k, e.target.value.trim() || k)}
                                  />
                                  {kolom.length > 1 && (
                                    <button onClick={() => removeKolom(k)}
                                      className="text-red-400 hover:text-red-600 flex-shrink-0 p-0.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20"
                                      title="Hapus kolom">
                                      <X size={10} />
                                    </button>
                                  )}
                                </div>
                              </th>
                            ))}
                            {/* Tombol tambah kolom */}
                            <th className="border border-slate-200 dark:border-slate-600 w-16 text-center px-1">
                              <button onClick={addKolom}
                                className="text-[10px] text-teal-600 hover:text-teal-700 dark:text-teal-400 font-medium whitespace-nowrap px-1 py-0.5 rounded hover:bg-teal-50 dark:hover:bg-teal-900/20">
                                + Kolom
                              </button>
                            </th>
                            <th className="border border-slate-200 dark:border-slate-600 w-7" />
                          </tr>
                        </thead>
                        <tbody>
                          {barisAwal.length === 0 && (
                            <tr>
                              <td colSpan={kolom.length + 3}
                                className="border border-slate-200 dark:border-slate-600 py-4 text-center text-slate-400 italic text-xs">
                                Belum ada baris — klik "+ Tambah Baris"
                              </td>
                            </tr>
                          )}
                          {barisAwal.map((row, ri) => (
                            <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-slate-800/20">
                              <td className="border border-slate-200 dark:border-slate-600 text-center text-slate-400 text-xs py-1 px-1 w-8">{ri + 1}</td>
                              {kolom.map((k, ci) => {
                                const isTerkunci = selTerkunci[`${ri}:${k}`];
                                return (
                                  <td key={ci} className={`border border-slate-200 dark:border-slate-600 p-0 ${isTerkunci ? "bg-amber-50 dark:bg-amber-900/10" : ""}`}>
                                    <div className="flex items-center">
                                      <input
                                        type="text"
                                        value={row[k] || ""}
                                        onChange={e => updateCellAwal(ri, k, e.target.value)}
                                        placeholder={isTerkunci ? "isi & kunci" : "kosong = siswa isi"}
                                        className={`flex-1 px-2 py-1.5 bg-transparent outline-none text-xs min-w-0
                                          ${isTerkunci ? "font-medium text-amber-800 dark:text-amber-200" : "text-slate-700 dark:text-slate-200"}`}
                                      />
                                      <button
                                        onClick={() => toggleTerkunci(ri, k)}
                                        title={isTerkunci ? "Klik untuk buka kunci (siswa bisa isi)" : "Klik untuk kunci (guru pre-isi)"}
                                        className={`flex-shrink-0 p-1 mx-0.5 rounded transition-colors ${isTerkunci
                                          ? "text-amber-600 hover:text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30"
                                          : "text-slate-300 hover:text-slate-500 dark:text-slate-600 dark:hover:text-slate-400"}`}>
                                        {isTerkunci ? <Lock size={11} /> : <Unlock size={11} />}
                                      </button>
                                    </div>
                                  </td>
                                );
                              })}
                              {/* Empty cell for "+ Kolom" column */}
                              <td className="border border-slate-200 dark:border-slate-600 w-16" />
                              {/* Delete row */}
                              <td className="border border-slate-200 dark:border-slate-600 text-center w-7">
                                <button onClick={() => removeBaris(ri)}
                                  className="p-1 text-red-400 hover:text-red-600 rounded hover:bg-red-50 dark:hover:bg-red-900/20">
                                  <Trash2 size={12} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Tombol tambah baris */}
                    <button onClick={addBaris}
                      className="flex items-center gap-1.5 text-xs text-cyan-600 hover:text-cyan-700 dark:text-cyan-400 font-medium px-2 py-1 rounded hover:bg-cyan-50 dark:hover:bg-cyan-900/20 transition-colors">
                      <Plus size={12} /> Tambah Baris
                    </button>

                    {/* Legend */}
                    <div className="flex flex-wrap gap-3 text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <span className="inline-block w-3 h-3 rounded bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700" />
                        Sel terkunci (guru pra-isi, siswa tidak bisa ubah)
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="inline-block w-3 h-3 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600" />
                        Sel terbuka (siswa isi)
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          ))}
        </div>

        {/* Tombol tambah blok */}
        <div className="card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase mb-3">Tambah Blok</p>
          <div className="flex flex-wrap gap-2">
            {[
              { tipe: "teks_instruksi",   icon: "📋", label: "Instruksi / Teks Soal" },
              { tipe: "gambar",           icon: "🖼️", label: "Gambar" },
              { tipe: "soal",             icon: "✏️", label: "Soal + Kolom Jawaban" },
              { tipe: "tabel_variabel",   icon: "📊", label: "Tabel Variabel" },
            ].map(({ tipe, icon, label }) => (
              <button key={tipe} onClick={() => addLkpdBlok(tipe)}
                className="flex items-center gap-1.5 text-sm px-3 py-2 bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl hover:border-teal-400 hover:bg-teal-50 dark:hover:bg-teal-900/20 transition-colors">
                {icon} {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (editingKonten !== null) {
    const sub = materiList
      .flatMap((m) => m.sub_materi)
      .find((s) => s.id === editingKonten);
    return (
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <button
              onClick={() => setEditingKonten(null)}
              className="text-sm text-slate-500 hover:text-slate-800 mb-1 flex items-center gap-1"
            >
              ← Kembali
            </button>
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Edit Konten: {sub?.judul}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {draftDirty && <span className="text-xs text-amber-500">● Draf tersimpan lokal</span>}
            <button
              onClick={handleSaveKonten}
              className="btn-primary flex items-center gap-2"
            >
              <Save size={16} /> Simpan Konten
            </button>
          </div>
        </div>

        {/* Import dari Word */}
        <div className="card p-4 mb-4 flex items-center gap-4">
          <FileUp size={20} className="text-slate-500 dark:text-slate-400" />
          <div className="flex-1">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Import dari Word (.docx)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Konten yang ada akan diganti dengan isi dokumen
            </p>
          </div>
          <label className="btn-secondary cursor-pointer text-sm">
            Pilih File
            <input
              type="file"
              accept=".docx"
              className="hidden"
              onChange={(e) => {
                if (e.target.files[0]) handleUploadDocx(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {/* Blok konten */}
        <div className="space-y-4 mb-4">
          {kontenBloks.map((blok, idx) => (
            <div key={idx} className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-500 capitalize bg-slate-100 px-2 py-0.5 rounded-full">
                  {blok.tipe}
                </span>
                <button
                  onClick={() => removeBlok(idx)}
                  className="text-red-400 hover:text-red-600 p-1"
                >
                  <X size={16} />
                </button>
              </div>

              {blok.tipe === "teks" && (
                <RichEditor
                  key={`sub-blok-${idx}-${blok.id || idx}`}
                  value={blok.konten || ""}
                  onChange={(val) => updateBlok(idx, "konten", val)}
                />
              )}

              {blok.tipe === "gambar" && (
                <div>
                  {blok.url || blok.konten?.startsWith("data:") ? (
                    <div className="space-y-2">
                      <div className="relative inline-block">
                        <img
                          src={blok.url || blok.konten}
                          alt={blok.keterangan || ""}
                          className="max-h-60 rounded-lg object-contain"
                        />
                        <button
                          onClick={() => removeBlokFile(idx)}
                          className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1"
                        >
                          <X size={14} />
                        </button>
                        {!blok.url && blok.konten?.startsWith("data:") && (
                          <span className="absolute bottom-2 left-2 bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">
                            Belum disimpan
                          </span>
                        )}
                      </div>
                      {/* Caption gambar — seperti di Word, singkat dan deskriptif */}
                      <input
                        type="text"
                        className="input text-sm w-full text-center text-slate-500 dark:text-slate-400 italic border-0 border-b border-slate-200 dark:border-slate-600 rounded-none bg-transparent focus:ring-0 focus:border-primary-400 px-1 py-1"
                        placeholder="Keterangan gambar (contoh: Gambar 1. Rangkaian LED)"
                        value={blok.keterangan || ""}
                        onChange={(e) => updateBlok(idx, "keterangan", e.target.value)}
                      />
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 rounded-xl cursor-pointer hover:border-primary-300 transition-colors">
                      <ImageIcon size={24} className="text-slate-400 mb-2" />
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        Klik untuk upload gambar
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files[0])
                            handleUploadFile(idx, e.target.files[0], "gambar");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              )}

              {blok.tipe === "video" && (
                <div>
                  {blok.url ? (
                    <div className="relative">
                      <video
                        src={blok.url}
                        controls
                        className="w-full rounded-lg max-h-60"
                      />
                      <button
                        onClick={() => removeBlokFile(idx)}
                        className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 rounded-xl cursor-pointer hover:border-primary-300 transition-colors">
                      <Video size={24} className="text-slate-400 mb-2" />
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        Upload video
                      </span>
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files[0])
                            handleUploadFile(idx, e.target.files[0], "video");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              )}

              {blok.tipe === "pdf" && (
                <div>
                  {blok.url ? (
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                      <FileText size={24} className="text-red-500" />
                      <a
                        href={blok.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary-600 hover:underline flex-1 truncate"
                      >
                        Lihat PDF
                      </a>
                      <button
                        onClick={() => removeBlokFile(idx)}
                        className="text-red-400 hover:text-red-600"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 rounded-xl cursor-pointer hover:border-primary-300 transition-colors">
                      <FileText size={24} className="text-slate-400 mb-2" />
                      <span className="text-sm text-slate-500 dark:text-slate-400">Upload PDF</span>
                      <input
                        type="file"
                        accept=".pdf"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files[0])
                            handleUploadFile(idx, e.target.files[0], "pdf");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Tambah blok */}
        <div className="card p-4">
          <p className="text-sm font-medium text-slate-600 mb-3">
            Tambah blok konten
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => addBlok("teks")}
              className="btn-secondary flex items-center gap-2 text-sm"
            >
              <Plus size={14} /> Teks
            </button>
            <button
              onClick={() => addBlok("gambar")}
              className="btn-secondary flex items-center gap-2 text-sm"
            >
              <ImageIcon size={14} /> Gambar
            </button>
            <button
              onClick={() => addBlok("video")}
              className="btn-secondary flex items-center gap-2 text-sm"
            >
              <Video size={14} /> Video
            </button>
            <button
              onClick={() => addBlok("pdf")}
              className="btn-secondary flex items-center gap-2 text-sm"
            >
              <FileText size={14} /> PDF
            </button>
            <button
              onClick={() => setShowTableModal(true)}
              className="btn-secondary flex items-center gap-2 text-sm"
            >
              <TableIcon size={14} /> Tabel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Kelola Materi</h1>
          <p className="text-slate-500 text-sm mt-1">
            {materiList.length} materi tersedia
          </p>
        </div>
        <button
          onClick={() => {
            setMateriForm({
              judul: "",
              deskripsi: "",
              urutan: materiList.length + 1,
            });
            setShowMateriForm(true);
          }}
          className="btn-primary flex items-center gap-2"
        >
          <Plus size={16} /> Tambah Materi
        </button>
      </div>

      {/* Form tambah/edit materi */}
      {showMateriForm && (
        <div className="card p-5 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">
              {editMateriId ? "Edit Materi" : "Materi Baru"}
            </h2>
            <button
              onClick={() => {
                setShowMateriForm(false);
                setEditMateriId(null);
              }}
              className="p-1.5 hover:bg-slate-100 rounded-lg"
            >
              <X size={18} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Judul *
                </label>
                <input
                  className="input"
                  value={materiForm.judul}
                  onChange={(e) =>
                    setMateriForm({ ...materiForm, judul: e.target.value })
                  }
                  placeholder="Judul materi"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Urutan
                </label>
                <input
                  type="number"
                  className="input"
                  value={materiForm.urutan}
                  onChange={(e) =>
                    setMateriForm({
                      ...materiForm,
                      urutan: parseInt(e.target.value),
                    })
                  }
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deskripsi
              </label>
              <RichEditor
                key={`materi-desc-${editMateriId || "new"}`}
                value={materiForm.deskripsi || ""}
                onChange={(val) => setMateriForm({ ...materiForm, deskripsi: val })}
                placeholder="Deskripsi materi (opsional) — bisa tambahkan poin-poin, bold, link, dsb."
              />
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowMateriForm(false);
                  setEditMateriId(null);
                }}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                onClick={handleSaveMateri}
                className="btn-primary flex items-center gap-2"
              >
                <Save size={16} /> Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal ukuran tabel */}
      {showTableModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 w-80 shadow-xl">
            <h3 className="font-semibold text-slate-800 mb-4">Ukuran Tabel</h3>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-sm text-slate-600 mb-1">
                  Baris
                </label>
                <input
                  type="number"
                  min="2"
                  max="20"
                  className="input"
                  value={tableSize.rows}
                  onChange={(e) =>
                    setTableSize((p) => ({
                      ...p,
                      rows: parseInt(e.target.value) || 2,
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-sm text-slate-600 mb-1">
                  Kolom
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  className="input"
                  value={tableSize.cols}
                  onChange={(e) =>
                    setTableSize((p) => ({
                      ...p,
                      cols: parseInt(e.target.value) || 1,
                    }))
                  }
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowTableModal(false)}
                className="btn-secondary flex-1"
              >
                Batal
              </button>
              <button onClick={addTabelBlok} className="btn-primary flex-1">
                Buat Tabel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daftar materi */}
      {materiList.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500 dark:text-slate-400">
            Belum ada materi. Tambahkan materi pertama!
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {materiList.map((materi, idx) => (
            <div key={materi.id} className="card overflow-hidden">
              {/* Header materi */}
              <div
                className="p-4 flex items-center gap-3 cursor-pointer hover:bg-slate-50 transition-colors"
                onClick={() =>
                  setExpandedId(expandedId === materi.id ? null : materi.id)
                }
              >
                <div className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center flex-shrink-0">
                  <span className="text-primary-600 font-bold text-sm">
                    {idx + 1}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {materi.terkunci && <span className="mr-1" title="Materi dikunci">🔒</span>}
                    {materi.judul}
                  </p>
                  {materi.deskripsi && (
                    <p className="text-xs text-slate-500 truncate">
                      {materi.deskripsi.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()}
                    </p>
                  )}
                  <p className="text-xs text-slate-400 mt-0.5">
                    {materi.sub_materi?.length || 0} sub-materi
                    {(lkpdMap[materi.id]?.length || 0) > 0 && (
                      <span className="ml-2">· {lkpdMap[materi.id].length} LKPD</span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleMateriLock(materi);
                    }}
                    title={materi.terkunci ? "Buka kunci materi" : "Kunci materi"}
                    className={`p-2 rounded-lg transition-colors ${
                      materi.terkunci
                        ? "text-amber-500 hover:bg-amber-50"
                        : "text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    {materi.terkunci ? <Lock size={15} /> : <Unlock size={15} />}
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setMateriForm({
                        judul: materi.judul,
                        deskripsi: materi.deskripsi || "",
                        urutan: materi.urutan,
                      });
                      setEditMateriId(materi.id);
                      setShowMateriForm(true);
                    }}
                    className="p-2 hover:bg-blue-50 rounded-lg text-blue-600 transition-colors"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteMateri(materi.id);
                    }}
                    className="p-2 hover:bg-red-50 rounded-lg text-red-400 transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                  {expandedId === materi.id ? (
                    <ChevronUp size={16} className="text-slate-400 ml-1" />
                  ) : (
                    <ChevronDown size={16} className="text-slate-400 ml-1" />
                  )}
                </div>
              </div>

              {/* ── Unified Items: Sub-materi + LKPD (drag to reorder) ─────── */}
              {expandedId === materi.id && (
                <UnifiedItemsSection
                  materi={materi}
                  lkpdMap={lkpdMap}
                  fetchLkpd={fetchLkpd}
                  onEditSubKonten={openKontenEditor}
                  onEditSub={(sub) => { setSubForm({ judul: sub.judul, urutan: sub.urutan, tersedia_mulai: isoToLocalInput(sub.tersedia_mulai) }); setEditSubId(sub.id); setShowSubForm(materi.id); }}
                  onDeleteSub={handleDeleteSub}
                  onToggleSubLock={handleToggleSubLock}
                  showSubForm={showSubForm}
                  setShowSubForm={setShowSubForm}
                  subForm={subForm}
                  setSubForm={setSubForm}
                  editSubId={editSubId}
                  setEditSubId={setEditSubId}
                  handleSaveSub={handleSaveSub}
                  lkpdForm={lkpdForm}
                  setLkpdForm={setLkpdForm}
                  showLkpdForm={showLkpdForm}
                  setShowLkpdForm={setShowLkpdForm}
                  editLkpdId={editLkpdId}
                  setEditLkpdId={setEditLkpdId}
                  handleSaveLkpd={handleSaveLkpd}
                  handleDeleteLkpd={handleDeleteLkpd}
                  openLkpdBlokEditor={openLkpdBlokEditor}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

