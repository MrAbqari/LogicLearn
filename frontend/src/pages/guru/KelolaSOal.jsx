import { useState, useEffect, useRef } from "react";
import {
  Plus,
  Trash2,
  X,
  Save,
  ChevronDown,
  ChevronUp,
  Pencil,
  Image as ImageIcon,
  Layers,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import SoalEditor from "../../components/editor/SoalEditor";
import RichEditor from "../../components/editor/RichEditor";
import InlineEditor from "../../components/editor/InlineEditor";
import { PilihanTeks } from "../../components/ui/SoalContent";

const stripHtml = (html) => {
  if (!html) return "";
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
};

const isHtml = (str) => /<[a-z][\s\S]*>/i.test(str);

const tipeOptions = [
  { value: "pg",        label: "Pilihan Ganda" },
  { value: "isian",     label: "Isian Singkat" },
  { value: "bf",        label: "Benar / Salah" },
  { value: "jodoh",     label: "Menjodohkan" },
  { value: "drag_drop", label: "Drag & Drop (Urutan)" },
  { value: "kode",      label: "Pseudocode / Kode Algoritma" },
];

const kategoriOptions = [
  { value: "adaptive", label: "Adaptive Quiz" },
  { value: "pre_test", label: "Pre-test" },
  { value: "post_test", label: "Post-test" },
  { value: "penguatan", label: "Kuis Penguatan" },
  { value: "remedial", label: "Latihan Tambahan" },
];

const indikatorOptions = [
  { value: "", label: "-- Pilih Indikator --" },
  {
    value: "keruntutan",
    label: "Keruntutan Berpikir",
    deskripsi:
      "Siswa dapat menyebutkan seluruh informasi yang didapatkan serta menganalisis atau mengidentifikasi akar masalah.",
  },
  {
    value: "argumentasi",
    label: "Kemampuan Berargumen",
    deskripsi:
      "Siswa dapat mengungkapkan pendapat/argumen melalui pemikiran logis serta cara menyelesaikan masalah.",
  },
  {
    value: "kesimpulan",
    label: "Penarikan Kesimpulan",
    deskripsi:
      "Siswa dapat bertanggung jawab atas masalah dan strategi yang digunakan dalam menyelesaikannya.",
  },
];

const blankPilihan = () => [
  { teks_pilihan: "", gambar_url: null, pseudocode_pilihan: null, adalah_benar: true },
  { teks_pilihan: "", gambar_url: null, pseudocode_pilihan: null, adalah_benar: false },
  { teks_pilihan: "", gambar_url: null, pseudocode_pilihan: null, adalah_benar: false },
  { teks_pilihan: "", gambar_url: null, pseudocode_pilihan: null, adalah_benar: false },
];

const blankPasangan = () => [
  { kolom_kiri: "", kolom_kanan: "", kolom_kiri_gambar: null, kolom_kanan_gambar: null },
  { kolom_kiri: "", kolom_kanan: "", kolom_kiri_gambar: null, kolom_kanan_gambar: null },
];

const emptyForm = {
  materi_id: "",
  sub_materi_id: "",
  pertanyaan: "",
  pseudocode_soal: null,
  flowchart_soal: null,
  tipe: "pg",
  kategori: "adaptive",
  indikator: "",
  tier: 1,
  parent_soal_id: null,
  level: 2,
  poin: 10,
  pilihan: blankPilihan(),
  jawaban_isian: { kunci_jawaban: "", toleransi_typo: false },
  jawaban_bf: { jawaban_benar: true },
  jawaban_kode: { kunci_pseudocode: "" },
  pasangan_jodoh: blankPasangan(),
  langkah_drag_drop: [{ teks: "", gambar_url: null }, { teks: "", gambar_url: null }],
  gambar_url: null,
};

const emptyTier2 = () => ({
  pertanyaan: "",
  pseudocode_soal: null,
  flowchart_soal: null,
  tipe: "pg",
  gambar_url: null,
  pilihan: blankPilihan(),
  jawaban_isian: { kunci_jawaban: "", toleransi_typo: false },
  jawaban_bf: { jawaban_benar: true },
  jawaban_kode: { kunci_pseudocode: "" },
  pasangan_jodoh: blankPasangan(),
  langkah_drag_drop: [{ teks: "", gambar_url: null }, { teks: "", gambar_url: null }],
});

// ── Draf lokal per soal (autosave) ─────────────────────────────────────────
const soalDraftKey = (soalId) => `draft_soal_${soalId}`;
function readSoalDraft(soalId) {
  try {
    const raw = localStorage.getItem(soalDraftKey(soalId));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeSoalDraft(soalId, { form, hasTier2, tier2 }) {
  try {
    localStorage.setItem(soalDraftKey(soalId), JSON.stringify({ saved_at: Date.now(), form, hasTier2, tier2 }));
  } catch { /* storage penuh — abaikan */ }
}
function clearSoalDraft(soalId) {
  try { localStorage.removeItem(soalDraftKey(soalId)); } catch { /* noop */ }
}

function buildAnswerPayload(tipe, { pilihan, jawaban_isian, jawaban_bf, jawaban_kode, pasangan_jodoh, langkah_drag_drop }) {
  if (tipe === "pg") {
    const valid = (pilihan || []).filter(
      (p) => (p.teks_pilihan && stripHtml(p.teks_pilihan).trim()) || p.gambar_url || p.pseudocode_pilihan
    );
    if (!valid.some((p) => p.adalah_benar) && valid.length > 0)
      valid[0].adalah_benar = true;
    return { pilihan: valid };
  }
  if (tipe === "isian") return { jawaban_isian };
  if (tipe === "bf") return { jawaban_bf };
  if (tipe === "kode") return { jawaban_kode: jawaban_kode || { kunci_pseudocode: null } };
  if (tipe === "jodoh")
    return {
      pasangan_jodoh: (pasangan_jodoh || []).filter(
        (p) =>
          ((p.kolom_kiri && stripHtml(p.kolom_kiri).trim()) || p.kolom_kiri_gambar) &&
          ((p.kolom_kanan && stripHtml(p.kolom_kanan).trim()) || p.kolom_kanan_gambar)
      ),
    };
  if (tipe === "drag_drop")
    return {
      langkah_drag_drop: (langkah_drag_drop || [])
        .filter((l) => (l.teks && l.teks.trim()) || l.gambar_url)
        .map((l, idx) => ({ ...l, urutan_benar: idx })),
    };
  return {};
}

// ── Textarea pseudocode kecil untuk pilihan PG ───────────────────────────────
function PseudocodeEditorPilihan({ value, onChange }) {
  const ref = useRef(null);
  const cursorRef = useRef(null);
  useEffect(() => {
    if (cursorRef.current !== null && ref.current) {
      ref.current.selectionStart = ref.current.selectionEnd = cursorRef.current;
      cursorRef.current = null;
    }
  });
  return (
    <textarea
      ref={ref}
      className="w-full bg-slate-900 text-green-400 font-mono text-xs p-3 min-h-[100px] resize-y outline-none border-0 leading-relaxed"
      placeholder={"PROGRAM ...\nDEKLARASI\n  ...\nALGORITMA\n  ..."}
      value={value || ""}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => {
        if (e.key === "Tab") {
          e.preventDefault();
          const el = ref.current;
          const s = el.selectionStart, en = el.selectionEnd;
          cursorRef.current = s + 2;
          onChange(value.slice(0, s) + "  " + value.slice(en));
        }
      }}
      spellCheck={false}
    />
  );
}

function PilihanEditor({ pilihan, onChange, accentClass = "accent-primary-600" }) {
  const updateItem = (i, field, val) => {
    const arr = pilihan.map((p, idx) =>
      field === "adalah_benar"
        ? { ...p, adalah_benar: idx === i }
        : idx === i
        ? { ...p, [field]: val }
        : p
    );
    onChange(arr);
  };

  const addItem = () =>
    onChange([...pilihan, { teks_pilihan: "", gambar_url: null, adalah_benar: false }]);

  const removeItem = (i) => {
    if (pilihan.length <= 2) { toast.error("Minimal 2 pilihan"); return; }
    const arr = pilihan.filter((_, idx) => idx !== i);
    if (!arr.some((p) => p.adalah_benar)) arr[0].adalah_benar = true;
    onChange(arr);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          Pilihan Jawaban{" "}
          <span className="text-slate-400 font-normal">(pilih yang benar)</span>
        </label>
        <button
          type="button"
          onClick={addItem}
          className="text-xs text-primary-600 hover:underline flex items-center gap-1"
        >
          <Plus size={12} /> Tambah pilihan
        </button>
      </div>
      <div className="space-y-3">
        {pilihan.map((p, i) => (
          <div key={i} className="flex items-start gap-3">
            <input
              type="radio"
              name={`jawaban_benar_${accentClass}`}
              checked={p.adalah_benar}
              onChange={() => updateItem(i, "adalah_benar", true)}
              className={`w-4 h-4 ${accentClass} flex-shrink-0 mt-3`}
            />
            <span className="text-sm text-slate-500 flex-shrink-0 w-5 mt-2.5">
              {String.fromCharCode(65 + i)}
            </span>
            <div className="flex-1 space-y-2">
              <div className={`input text-sm py-2 px-3 ${p.adalah_benar ? "border-green-400 dark:border-green-600" : ""}`}>
                <InlineEditor
                  value={p.teks_pilihan || ""}
                  onChange={(val) => updateItem(i, "teks_pilihan", val)}
                  placeholder={`Teks pilihan ${String.fromCharCode(65 + i)} (opsional jika ada gambar/pseudocode)`}
                />
              </div>
              {p.gambar_url ? (
                <div className="relative inline-block">
                  <img
                    src={p.gambar_url}
                    alt=""
                    className="max-h-24 rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    onClick={() => updateItem(i, "gambar_url", null)}
                    className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5"
                  >
                    <X size={10} />
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer hover:text-primary-600 w-fit">
                  <ImageIcon size={14} />
                  <span>Tambah gambar pilihan</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      if (!e.target.files[0]) return;
                      const fd = new FormData();
                      fd.append("file", e.target.files[0]);
                      try {
                        const res = await api.post("/upload/gambar", fd, {
                          headers: { "Content-Type": "multipart/form-data" },
                        });
                        updateItem(i, "gambar_url", res.data.url);
                        toast.success("Gambar pilihan diunggah");
                      } catch {
                        toast.error("Gagal upload gambar");
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
              )}

              {/* Pseudocode di pilihan — toggle */}
              {p.pseudocode_pilihan !== undefined && p.pseudocode_pilihan !== null ? (
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-600">
                  <div className="bg-slate-800 px-3 py-1.5 flex items-center justify-between">
                    <span className="text-xs text-slate-400 font-mono">Pseudocode pilihan {String.fromCharCode(65 + i)}</span>
                    <button onClick={() => updateItem(i, "pseudocode_pilihan", null)}
                      className="text-red-400 hover:text-red-300"><X size={12} /></button>
                  </div>
                  <PseudocodeEditorPilihan
                    value={p.pseudocode_pilihan}
                    onChange={(val) => updateItem(i, "pseudocode_pilihan", val)}
                  />
                </div>
              ) : (
                <button type="button"
                  onClick={() => updateItem(i, "pseudocode_pilihan", "")}
                  className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-green-600 w-fit">
                  <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">{`</>`}</span>
                  <span>Tambah pseudocode di pilihan ini</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeItem(i)}
              className="text-red-400 hover:text-red-600 flex-shrink-0 mt-2.5"
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function KolomInput({ item, idx, side, onChange, pasangan, onUpload }) {
  const teksField = side === "kiri" ? "kolom_kiri" : "kolom_kanan";
  const gambarField = side === "kiri" ? "kolom_kiri_gambar" : "kolom_kanan_gambar";
  const gambarVal = item[gambarField];
  const teksVal = item[teksField] || "";

  return (
    <div className="flex-1 space-y-1.5">
      <div className="input text-sm py-2 px-3">
        <InlineEditor
          value={teksVal}
          onChange={(val) =>
            onChange(
              pasangan.map((p, i) =>
                i === idx ? { ...p, [teksField]: val } : p
              )
            )
          }
          placeholder={`Teks kolom ${side === "kiri" ? "kiri" : "kanan"} (opsional) — Ctrl+B bold`}
        />
      </div>
      {gambarVal ? (
        <div className="relative inline-block">
          <img
            src={gambarVal}
            alt=""
            className="max-h-20 rounded-lg object-contain border border-slate-200 dark:border-slate-700"
          />
          <button
            onClick={() =>
              onChange(
                pasangan.map((p, i) =>
                  i === idx ? { ...p, [gambarField]: null } : p
                )
              )
            }
            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5"
          >
            <X size={10} />
          </button>
        </div>
      ) : (
        <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer hover:text-primary-600 w-fit">
          <ImageIcon size={12} />
          <span>Tambah gambar</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files[0])
                onUpload(idx, gambarField, e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}

function PasanganEditor({ pasangan, onChange }) {
  const uploadGambarKolom = async (i, kolom, file) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await api.post("/upload/gambar", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onChange(
        pasangan.map((p, idx) =>
          idx === i ? { ...p, [kolom]: res.data.url } : p
        )
      );
      toast.success("Gambar diunggah");
    } catch {
      toast.error("Gagal upload gambar");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          Pasangan Jawaban
        </label>
        <button
          type="button"
          onClick={() =>
            onChange([
              ...pasangan,
              { kolom_kiri: "", kolom_kanan: "", kolom_kiri_gambar: null, kolom_kanan_gambar: null },
            ])
          }
          className="text-xs text-primary-600 hover:underline flex items-center gap-1"
        >
          <Plus size={12} /> Tambah pasangan
        </button>
      </div>
      <div className="space-y-3">
        {pasangan.map((p, i) => (
          <div key={i} className="flex items-start gap-2">
            <KolomInput item={p} idx={i} side="kiri" onChange={onChange} pasangan={pasangan} onUpload={uploadGambarKolom} />
            <span className="text-slate-400 mt-2.5 flex-shrink-0">↔</span>
            <KolomInput item={p} idx={i} side="kanan" onChange={onChange} pasangan={pasangan} onUpload={uploadGambarKolom} />
            {pasangan.length > 2 && (
              <button
                type="button"
                onClick={() => onChange(pasangan.filter((_, idx) => idx !== i))}
                className="text-red-400 hover:text-red-600 flex-shrink-0 mt-2.5"
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LangkahEditor({ langkah, onChange }) {
  const uploadGambar = async (i, file) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await api.post("/upload/gambar", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onChange(langkah.map((l, idx) => idx === i ? { ...l, gambar_url: res.data.url } : l));
      toast.success("Gambar diunggah");
    } catch { toast.error("Gagal upload gambar"); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          Langkah-langkah{" "}
          <span className="text-slate-400 font-normal">(urutan dari atas = urutan yang benar)</span>
        </label>
        <button
          type="button"
          onClick={() => onChange([...langkah, { teks: "", gambar_url: null }])}
          className="text-xs text-primary-600 hover:underline flex items-center gap-1"
        >
          <Plus size={12} /> Tambah langkah
        </button>
      </div>
      <div className="space-y-3">
        {langkah.map((l, i) => (
          <div key={i} className="flex items-start gap-2">
            {/* Nomor urutan */}
            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 text-primary-700 text-xs font-bold
              flex items-center justify-center mt-2.5">
              {i + 1}
            </span>

            <div className="flex-1 space-y-1.5">
              <div className="input text-sm py-2 px-3">
                <InlineEditor
                  value={l.teks || ""}
                  onChange={(val) =>
                    onChange(langkah.map((x, idx) => idx === i ? { ...x, teks: val } : x))
                  }
                  placeholder={`Teks langkah ${i + 1} (opsional jika ada gambar) — Ctrl+B bold`}
                />
              </div>
              {/* Gambar langkah */}
              {l.gambar_url ? (
                <div className="relative inline-block">
                  <img
                    src={l.gambar_url}
                    alt=""
                    className="max-h-24 rounded-lg object-contain border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    onClick={() =>
                      onChange(langkah.map((x, idx) => idx === i ? { ...x, gambar_url: null } : x))
                    }
                    className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5"
                  >
                    <X size={10} />
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer hover:text-primary-600 w-fit">
                  <ImageIcon size={12} />
                  <span>Tambah gambar langkah</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files[0]) uploadGambar(i, e.target.files[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>

            {/* Reorder buttons */}
            <div className="flex flex-col gap-0.5 flex-shrink-0 mt-2">
              <button
                type="button"
                disabled={i === 0}
                onClick={() => {
                  const arr = [...langkah];
                  [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
                  onChange(arr);
                }}
                className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed text-slate-500"
                title="Geser ke atas"
              >
                <ChevronUp size={14} />
              </button>
              <button
                type="button"
                disabled={i === langkah.length - 1}
                onClick={() => {
                  const arr = [...langkah];
                  [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
                  onChange(arr);
                }}
                className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed text-slate-500"
                title="Geser ke bawah"
              >
                <ChevronDown size={14} />
              </button>
            </div>

            {langkah.length > 2 && (
              <button
                type="button"
                onClick={() => onChange(langkah.filter((_, idx) => idx !== i))}
                className="text-red-400 hover:text-red-600 flex-shrink-0 mt-2.5"
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400 mt-2">
        💡 Urutan di atas adalah urutan yang benar. Siswa akan melihat langkah-langkah ini dalam urutan acak.
      </p>
    </div>
  );
}

function AnswerFields({ tipe, form, setForm, prefix = "" }) {  // prefix is just for radio name uniqueness
  if (tipe === "pg") {
    return (
      <PilihanEditor
        pilihan={form.pilihan}
        onChange={(arr) => setForm({ ...form, pilihan: arr })}
        accentClass={prefix ? "accent-amber-600" : "accent-primary-600"}
      />
    );
  }
  if (tipe === "isian") {
    // Representasi internal: array of string untuk UI
    // Di-join dengan "|" saat submit, di-split saat load
    const opsiList = (() => {
      const raw = form.jawaban_isian.kunci_jawaban || "";
      if (!raw) return [""];
      // JANGAN trim() — trim membuang spasi yang sedang diketik user
      return raw.split("|");
    })();

    const updateOpsi = (idx, val) => {
      const baru = opsiList.map((o, i) => i === idx ? val : o);
      setForm({ ...form, jawaban_isian: { ...form.jawaban_isian, kunci_jawaban: baru.join("|") } });
    };
    const tambahOpsi = () => {
      const baru = [...opsiList, ""];
      setForm({ ...form, jawaban_isian: { ...form.jawaban_isian, kunci_jawaban: baru.join("|") } });
    };
    const hapusOpsi = (idx) => {
      if (opsiList.length <= 1) return;
      const baru = opsiList.filter((_, i) => i !== idx);
      setForm({ ...form, jawaban_isian: { ...form.jawaban_isian, kunci_jawaban: baru.join("|") } });
    };

    return (
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Kunci Jawaban <span className="text-red-500">*</span>
            </label>
            <p className="text-xs text-slate-400 mt-0.5">
              Tambahkan beberapa opsi yang dianggap benar (misal: "Flowline" dan "Garis tanda panah")
            </p>
          </div>
          <button
            type="button"
            onClick={tambahOpsi}
            className="text-xs text-primary-600 hover:underline flex items-center gap-1 flex-shrink-0"
          >
            <Plus size={12} /> Tambah opsi
          </button>
        </div>

        {/* List opsi jawaban */}
        <div className="space-y-2">
          {opsiList.map((opsi, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-medium w-5 flex-shrink-0 text-center">
                {idx + 1}
              </span>
              <input
                className="input text-sm flex-1"
                value={opsi}
                onChange={(e) => updateOpsi(idx, e.target.value)}
                placeholder={
                  idx === 0
                    ? "Jawaban utama (misal: Flowline)"
                    : `Opsi alternatif ${idx + 1} (misal: Garis tanda panah)`
                }
              />
              {opsiList.length > 1 && (
                <button
                  type="button"
                  onClick={() => hapusOpsi(idx)}
                  className="text-red-400 hover:text-red-600 flex-shrink-0"
                  title="Hapus opsi ini"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Preview gabungan */}
        {opsiList.filter(Boolean).length > 1 && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">Semua jawaban diterima: </span>
            {opsiList.filter(Boolean).join(" / ")}
          </div>
        )}

        {/* Toleransi typo */}
        <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={form.jawaban_isian.toleransi_typo}
            onChange={(e) =>
              setForm({ ...form, jawaban_isian: { ...form.jawaban_isian, toleransi_typo: e.target.checked } })
            }
            className="w-4 h-4 accent-primary-600 flex-shrink-0 mt-0.5"
          />
          <div>
            <span className="font-medium">Toleransi typo</span>
            <p className="text-xs text-slate-400 mt-0.5">
              Maklumi salah ketik: kata pendek (≤7 huruf) toleransi 1 huruf, kata panjang (≥8 huruf) toleransi 2 huruf
            </p>
          </div>
        </label>
      </div>
    );
  }
  if (tipe === "bf") {
    return (
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-2">
          Jawaban yang Benar
        </label>
        <div className="flex gap-3">
          {[{ label: "Benar", val: true }, { label: "Salah", val: false }].map(({ label, val }) => (
            <button
              key={label}
              type="button"
              onClick={() => setForm({ ...form, jawaban_bf: { jawaban_benar: val } })}
              className={`flex-1 py-2.5 rounded-xl border-2 font-medium text-sm transition-all
                ${form.jawaban_bf.jawaban_benar === val
                  ? val
                    ? "border-green-500 bg-green-50 text-green-700"
                    : "border-red-400 bg-red-50 text-red-700"
                  : "border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (tipe === "jodoh") {
    return (
      <PasanganEditor
        pasangan={form.pasangan_jodoh}
        onChange={(arr) => setForm({ ...form, pasangan_jodoh: arr })}
      />
    );
  }
  if (tipe === "drag_drop") {
    return (
      <LangkahEditor
        langkah={form.langkah_drag_drop || []}
        onChange={(arr) => setForm({ ...form, langkah_drag_drop: arr })}
      />
    );
  }
  if (tipe === "kode") {
    return (
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Kunci Jawaban Pseudocode <span className="text-slate-400 font-normal">(opsional — untuk referensi guru)</span>
          </label>
          <p className="text-xs text-slate-400 mb-2">
            Jawaban siswa akan berupa pseudocode yang ditulis bebas. Kunci ini hanya tampil di panel guru saat penilaian.
          </p>
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
            <div className="bg-slate-800 px-3 py-1.5 text-xs text-slate-400 font-mono flex items-center gap-2">
              <span>Contoh Jawaban / Rubrik Pseudocode</span>
              <span className="text-[10px] text-slate-500 ml-auto">Tab = indentasi</span>
            </div>
            <PseudocodeEditorPilihan
              value={form.jawaban_kode?.kunci_pseudocode || ""}
              onChange={val => setForm({ ...form, jawaban_kode: { kunci_pseudocode: val } })}
            />
          </div>
        </div>
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-300">
          ⚠️ Soal tipe Pseudocode dinilai secara manual oleh guru. Siswa akan menulis pseudocode di area jawaban.
        </div>
      </div>
    );
  }
  return null;
}

function GambarUpload({ gambar_url, onUpload, onRemove, uploading, borderClass = "border-slate-200", hoverClass = "hover:border-primary-300", iconClass = "text-slate-400", textClass = "text-slate-500", label = "Upload gambar soal" }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
        Gambar Soal <span className="text-slate-400 font-normal">(opsional)</span>
      </label>
      {gambar_url ? (
        <div className="relative inline-block">
          <img
            src={gambar_url}
            alt=""
            className="max-h-40 rounded-lg object-contain border border-slate-200 dark:border-slate-700"
          />
          <button
            onClick={onRemove}
            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-0.5"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <label
          className={`flex items-center gap-3 px-4 py-3 border-2 border-dashed ${borderClass} rounded-xl cursor-pointer ${hoverClass} transition-colors w-fit`}
        >
          {uploading ? (
            <LoadingSpinner size="sm" />
          ) : (
            <>
              <ImageIcon size={18} className={iconClass} />
              <span className={`text-sm ${textClass}`}>{label}</span>
            </>
          )}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files[0]) onUpload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}

export default function KelolaSOal() {
  const [soalList, setSoalList] = useState([]);
  const [materiList, setMateriList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  // Two-tier toggle & tier-2 form
  const [hasTier2, setHasTier2] = useState(false);
  const [tier2, setTier2] = useState(emptyTier2());

  const [uploading, setUploading] = useState(false);
  const [uploadingTier2, setUploadingTier2] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [filterMateri, setFilterMateri] = useState("");
  const [filterSubMateri, setFilterSubMateri] = useState("");
  const [filterLevel, setFilterLevel] = useState("");
  const [filterKategori, setFilterKategori] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [draftDirty, setDraftDirty] = useState(false);
  // Snapshot form saat load (server / restore) — draf ditulis hanya saat user mengubah
  const baselineSoalRef = useRef(null);

  // Autosave draf lokal saat soal sedang diedit
  useEffect(() => {
    if (!editId || !showForm) return;
    if (form === baselineSoalRef.current) return;
    writeSoalDraft(editId, { form, hasTier2, tier2 });
    setDraftDirty(true);
  }, [form, tier2, hasTier2, editId, showForm]);

  const fetchData = async () => {
    try {
      const [soal, materiSimple] = await Promise.all([
        api.get("/soal/"),
        api.get("/materi/"),
      ]);
      const materiDetail = await Promise.all(
        materiSimple.data.map((m) => api.get(`/materi/${m.id}`))
      );
      setSoalList(soal.data);
      setMateriList(materiDetail.map((r) => r.data));
    } catch {
      toast.error("Gagal memuat data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const resetForm = () => {
    setForm({ ...emptyForm, materi_id: materiList[0]?.id || "" });
    setTier2(emptyTier2());
    setHasTier2(false);
    setEditId(null);
    setShowForm(false);
  };

  const handleEdit = (soal) => {
    setForm({
      materi_id: soal.materi_id || "",
      sub_materi_id: soal.sub_materi_id || "",
      pertanyaan: soal.pertanyaan,
      pseudocode_soal: soal.pseudocode_soal || null,
      flowchart_soal: soal.flowchart_soal || null,
      tipe: soal.tipe,
      kategori: soal.kategori,
      indikator: soal.indikator || "",
      tier: soal.tier || 1,
      parent_soal_id: soal.parent_soal_id || null,
      level: soal.level || 2,
      poin: soal.poin,
      gambar_url: soal.gambar_url || null,
      pilihan:
        soal.pilihan?.length > 0
          ? soal.pilihan.map((p) => ({
              teks_pilihan: p.teks_pilihan || "",
              gambar_url: p.gambar_url || null,
              pseudocode_pilihan: p.pseudocode_pilihan || null,
              adalah_benar: p.adalah_benar,
            }))
          : blankPilihan(),
      jawaban_isian: soal.jawaban_isian?.[0]
        ? { kunci_jawaban: soal.jawaban_isian[0].kunci_jawaban, toleransi_typo: soal.jawaban_isian[0].toleransi_typo }
        : emptyForm.jawaban_isian,
      jawaban_bf: soal.jawaban_bf?.[0]
        ? { jawaban_benar: soal.jawaban_bf[0].jawaban_benar }
        : emptyForm.jawaban_bf,
      jawaban_kode: soal.jawaban_kode?.[0]
        ? { kunci_pseudocode: soal.jawaban_kode[0].kunci_pseudocode || "" }
        : { kunci_pseudocode: "" },
      pasangan_jodoh:
        soal.pasangan_jodoh?.length > 0
          ? soal.pasangan_jodoh.map((p) => ({
              kolom_kiri: p.kolom_kiri || "",
              kolom_kanan: p.kolom_kanan || "",
              kolom_kiri_gambar: p.kolom_kiri_gambar || null,
              kolom_kanan_gambar: p.kolom_kanan_gambar || null,
            }))
          : blankPasangan(),
      langkah_drag_drop:
        soal.langkah_drag_drop?.length > 0
          ? soal.langkah_drag_drop
              .slice()
              .sort((a, b) => a.urutan_benar - b.urutan_benar)
              .map((l) => ({ teks: l.teks || "", gambar_url: l.gambar_url || null }))
          : [{ teks: "", gambar_url: null }, { teks: "", gambar_url: null }],
    });
    setHasTier2(false);
    setTier2(emptyTier2());
    setEditId(soal.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUploadGambar = async (file) => {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await api.post("/upload/gambar", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm((f) => ({ ...f, gambar_url: res.data.url }));
      toast.success("Gambar berhasil diunggah");
    } catch { toast.error("Gagal mengunggah gambar"); }
    finally { setUploading(false); }
  };

  const handleUploadGambarTier2 = async (file) => {
    setUploadingTier2(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await api.post("/upload/gambar", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setTier2((f) => ({ ...f, gambar_url: res.data.url }));
      toast.success("Gambar tier 2 berhasil diunggah");
    } catch { toast.error("Gagal mengunggah gambar"); }
    finally { setUploadingTier2(false); }
  };

  const buildPayload = (f, tierNum = 1, parentId = null) => {
    const base = {
      materi_id: parseInt(f.materi_id || form.materi_id) || null,
      sub_materi_id:
        (f.kategori || form.kategori) === "adaptive" || (f.kategori || form.kategori) === "penguatan"
          ? parseInt(f.sub_materi_id || form.sub_materi_id) || null
          : null,
      pertanyaan: f.pertanyaan,
      pseudocode_soal: f.pseudocode_soal || null,
      flowchart_soal: f.flowchart_soal || null,
      tipe: f.tipe,
      kategori: f.kategori || form.kategori,
      indikator: f.indikator ?? (form.indikator || null),
      tier: tierNum,
      parent_soal_id: parentId,
      level: (f.kategori || form.kategori) === "adaptive" ? (f.level || form.level) : null,
      poin: 10,
    };
    return { ...base, ...buildAnswerPayload(f.tipe, f) };
  };

  const handleSubmit = async () => {
    // Validasi materi — wajib untuk semua kategori
    if (!form.materi_id) {
      toast.error("Materi wajib dipilih");
      return;
    }
    // Validasi sub-materi — wajib untuk adaptive dan penguatan
    if ((form.kategori === "adaptive" || form.kategori === "penguatan") && !form.sub_materi_id) {
      toast.error(`Sub-materi wajib dipilih untuk soal ${form.kategori === "adaptive" ? "Adaptive Quiz" : "Kuis Penguatan"}`);
      return;
    }
    if (!form.indikator) {
      toast.error("Indikator Logical Thinking wajib dipilih");
      return;
    }
    if (!stripHtml(form.pertanyaan)) { toast.error("Pertanyaan wajib diisi"); return; }
    if (hasTier2 && !editId && !stripHtml(tier2.pertanyaan)) {
      toast.error("Pertanyaan soal tier 2 wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      let soalId;
      if (editId) {
        await api.put(`/soal/${editId}`, buildPayload(form, form.tier, form.parent_soal_id));
        soalId = editId;
        if (form.gambar_url !== undefined)
          await api.patch(`/soal/${soalId}/gambar`, { gambar_url: form.gambar_url });
        toast.success("Soal berhasil diupdate");
      } else {
        const res = await api.post("/soal/", buildPayload(form, 1, null));
        soalId = res.data.id;
        if (form.gambar_url)
          await api.patch(`/soal/${soalId}/gambar`, { gambar_url: form.gambar_url });

        if (hasTier2) {
          const t2payload = buildPayload(
            { ...tier2, kategori: form.kategori, indikator: form.indikator, level: form.level, poin: 10 },
            2,
            soalId
          );
          const resTier2 = await api.post("/soal/", t2payload);
          if (tier2.gambar_url)
            await api.patch(`/soal/${resTier2.data.id}/gambar`, { gambar_url: tier2.gambar_url });
          toast.success("2 soal berhasil ditambahkan (soal utama + tier 2)");
        } else {
          toast.success("Soal berhasil ditambahkan");
        }
      }
      resetForm();
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyimpan soal");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Yakin hapus soal ini?")) return;
    try {
      await api.delete(`/soal/${id}`);
      toast.success("Soal dihapus");
      fetchData();
    } catch { toast.error("Gagal menghapus"); }
  };

  // Filter dasar
  const filteredBase = soalList.filter(
    (s) =>
      (!filterMateri || s.materi_id === parseInt(filterMateri)) &&
      (!filterSubMateri || s.sub_materi_id === parseInt(filterSubMateri)) &&
      (!filterLevel || s.level === parseInt(filterLevel)) &&
      (!filterKategori || s.kategori === filterKategori)
  );

  // Susun tier 2 langsung setelah tier 1 pasangannya
  const filtered = (() => {
    const tier2Map = {};
    filteredBase.forEach((s) => {
      if (s.tier === 2 && s.parent_soal_id) tier2Map[s.parent_soal_id] = s;
    });
    const result = [];
    filteredBase.forEach((s) => {
      if (s.tier === 2) return; // tier 2 disusun manual
      result.push(s);
      if (tier2Map[s.id]) result.push(tier2Map[s.id]); // langsung setelah tier 1
    });
    // Tier 2 yang tidak punya pasangan di filter tetap ditampilkan di akhir
    filteredBase.forEach((s) => {
      if (s.tier === 2 && !tier2Map[s.parent_soal_id]) result.push(s);
    });
    return result;
  })();

  const levelBadge = (l) => {
    if (!l) return null;
    const map = { 1: "badge-level-1", 2: "badge-level-2", 3: "badge-level-3" };
    const label = { 1: "L1", 2: "L2", 3: "L3" };
    return <span className={map[l]}>{label[l]}</span>;
  };

  const kategoriBadge = (k) => {
    const map = {
      adaptive: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
      pre_test: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
      post_test: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
      penguatan: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
      remedial: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    };
    const label = { adaptive: "Adaptive", pre_test: "Pre-test", post_test: "Post-test", penguatan: "Penguatan", remedial: "Latihan" };
    return (
      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[k] || "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}`}>
        {label[k] || k}
      </span>
    );
  };

  const indikatorBadge = (ind) => {
    if (!ind) return null;
    const map = {
      keruntutan: "bg-blue-100 text-blue-700",
      argumentasi: "bg-purple-100 text-purple-700",
      kesimpulan: "bg-teal-100 text-teal-700",
    };
    const label = {
      keruntutan: "Keruntutan Berpikir",
      argumentasi: "Kemampuan Berargumen",
      kesimpulan: "Penarikan Kesimpulan",
    };
    return (
      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[ind]}`}>
        {label[ind]}
      </span>
    );
  };

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  const subMateriList =
    materiList.find((m) => m.id === parseInt(form.materi_id))?.sub_materi || [];

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Kelola Soal</h1>
          <p className="text-slate-500 text-sm mt-1">{soalList.length} soal tersedia</p>
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(true); }}
          className="btn-primary flex items-center gap-2"
        >
          <Plus size={16} /> Tambah Soal
        </button>
      </div>

      {showForm && (
        <div className="card p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">
              {editId ? "Edit Soal" : "Tambah Soal Baru"}
            </h2>
            <button onClick={resetForm} className="p-1.5 hover:bg-slate-100 rounded-lg">
              <X size={18} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Row 1 — Materi / Kategori / Sub-materi / Tipe / Level */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {/* 1. Materi — selalu tampil, selalu wajib */}
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Materi <span className="text-red-500">*</span>
                </label>
                <select
                  className={`input ${!form.materi_id ? "border-red-300 dark:border-red-700" : ""}`}
                  value={form.materi_id}
                  onChange={(e) => setForm({ ...form, materi_id: e.target.value, sub_materi_id: "" })}
                >
                  <option value="">-- Pilih Materi --</option>
                  {materiList.map((m) => (
                    <option key={m.id} value={m.id}>{m.judul}</option>
                  ))}
                </select>
                {!form.materi_id && (
                  <p className="text-xs text-red-500 mt-0.5">Wajib dipilih</p>
                )}
              </div>

              {/* 2. Kategori */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Kategori</label>
                <select
                  className="input"
                  value={form.kategori}
                  onChange={(e) => setForm({ ...form, kategori: e.target.value, sub_materi_id: "" })}
                >
                  {kategoriOptions.map((k) => (
                    <option key={k.value} value={k.value}>{k.label}</option>
                  ))}
                </select>
              </div>

              {/* 3. Sub-materi — wajib untuk adaptive & penguatan */}
              {(form.kategori === "adaptive" || form.kategori === "penguatan") && (
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Sub-materi <span className="text-red-500">*</span>
                  </label>
                  <select
                    className={`input ${!form.sub_materi_id ? "border-red-300 dark:border-red-700" : ""}`}
                    value={form.sub_materi_id || ""}
                    onChange={(e) => setForm({ ...form, sub_materi_id: e.target.value })}
                    disabled={!form.materi_id}
                  >
                    <option value="">-- Pilih Sub-materi --</option>
                    {subMateriList.map((s) => (
                      <option key={s.id} value={s.id}>{s.judul}</option>
                    ))}
                  </select>
                  {!form.sub_materi_id && (
                    <p className="text-xs text-red-500 mt-0.5">
                      Wajib diisi — soal hanya muncul untuk sub-bab ini
                    </p>
                  )}
                  {!form.materi_id && (
                    <p className="text-xs text-slate-400 mt-0.5">Pilih materi dulu</p>
                  )}
                </div>
              )}

              {/* 4. Tipe */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tipe</label>
                <select
                  className="input"
                  value={form.tipe}
                  onChange={(e) => setForm({ ...form, tipe: e.target.value })}
                >
                  {tipeOptions.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              {/* 5. Level — hanya untuk adaptive */}
              {form.kategori === "adaptive" && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Level</label>
                  <select
                    className="input"
                    value={form.level}
                    onChange={(e) => setForm({ ...form, level: parseInt(e.target.value) })}
                  >
                    <option value={1}>Level 1 — Rendah</option>
                    <option value={2}>Level 2 — Sedang</option>
                    <option value={3}>Level 3 — Sulit</option>
                  </select>
                </div>
              )}

              {/* Poin — selalu 10, tidak bisa diubah */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Poin</label>
                <div className="input bg-slate-50 dark:bg-slate-800/50 cursor-not-allowed select-none flex items-center gap-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">10</span>
                  <span className="text-xs text-slate-400">(tetap)</span>
                </div>
              </div>
            </div>

            {/* Indikator */}
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Indikator Logical Thinking <span className="text-red-500">*</span>
              </label>
              <select
                className={`input ${!form.indikator ? "border-red-300 dark:border-red-700" : ""}`}
                value={form.indikator}
                onChange={(e) => setForm({ ...form, indikator: e.target.value })}
              >
                {indikatorOptions.map((i) => (
                  <option key={i.value} value={i.value}>{i.label}</option>
                ))}
              </select>
              {!form.indikator && (
                <p className="text-xs text-red-500 mt-0.5">Wajib dipilih — menentukan aspek berpikir yang diukur</p>
              )}
              {form.indikator && (() => {
                const opt = indikatorOptions.find((o) => o.value === form.indikator);
                return opt?.deskripsi ? (
                  <p className="text-xs mt-1.5 leading-relaxed px-3 py-2 rounded-lg border bg-blue-50 border-blue-100 text-blue-700">
                    {opt.deskripsi}
                  </p>
                ) : null;
              })()}
            </div>

            {/* Pertanyaan */}
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pertanyaan *
              </label>
              <RichEditor
                key={`pertanyaan-${editId || "new"}`}
                value={form.pertanyaan}
                onChange={(val) => setForm({ ...form, pertanyaan: val })}
                placeholder="Tulis pertanyaan soal..."
              />
            </div>

            {/* Gambar soal */}
            <GambarUpload
              gambar_url={form.gambar_url}
              uploading={uploading}
              onUpload={handleUploadGambar}
              onRemove={() => setForm({ ...form, gambar_url: null })}
            />

            {/* Pseudocode di badan soal (opsional) */}
            <div className="space-y-2">
              {form.pseudocode_soal !== null && form.pseudocode_soal !== undefined ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
                  <div className="bg-slate-800 px-3 py-1.5 flex items-center justify-between">
                    <span className="text-xs text-slate-400 font-mono">Pseudocode di Soal</span>
                    <button onClick={() => setForm({ ...form, pseudocode_soal: null })}
                      className="text-red-400 hover:text-red-300 text-xs">Hapus</button>
                  </div>
                  <PseudocodeEditorPilihan
                    value={form.pseudocode_soal}
                    onChange={val => setForm({ ...form, pseudocode_soal: val })}
                  />
                </div>
              ) : (
                <button type="button"
                  onClick={() => setForm({ ...form, pseudocode_soal: "" })}
                  className="flex items-center gap-2 text-xs text-slate-400 hover:text-green-600 border border-dashed border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 w-fit transition-colors">
                  <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">{`</>`}</span>
                  Tambah pseudocode di soal
                </button>
              )}

              {/* Flowchart di badan soal (gambar) */}
              {form.flowchart_soal ? (
                <div className="relative inline-block">
                  <p className="text-xs text-slate-500 mb-1">Flowchart Soal:</p>
                  <img src={form.flowchart_soal} alt="" className="max-h-48 rounded-xl border border-slate-200 dark:border-slate-700 object-contain" />
                  <button onClick={() => setForm({ ...form, flowchart_soal: null })}
                    className="absolute top-6 right-1 bg-red-500 text-white rounded-full p-0.5"><X size={12} /></button>
                </div>
              ) : (
                <label className="flex items-center gap-2 text-xs text-slate-400 hover:text-teal-600 border border-dashed border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 w-fit cursor-pointer transition-colors">
                  <ImageIcon size={13} className="text-teal-500" />
                  Tambah gambar flowchart di soal
                  <input type="file" accept="image/*" className="hidden"
                    onChange={async e => {
                      if (!e.target.files[0]) return;
                      const fd = new FormData();
                      fd.append("file", e.target.files[0]);
                      try {
                        const res = await api.post("/upload/gambar", fd, { headers: { "Content-Type": "multipart/form-data" } });
                        setForm(f => ({ ...f, flowchart_soal: res.data.url }));
                        toast.success("Flowchart diunggah");
                      } catch { toast.error("Gagal upload flowchart"); }
                      e.target.value = "";
                    }} />
                </label>
              )}
            </div>

            {/* Jawaban sesuai tipe */}
            <AnswerFields tipe={form.tipe} form={form} setForm={setForm} />

            {!editId && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
                <label className="flex items-center gap-3 cursor-pointer select-none w-fit">
                  <div
                    onClick={() => setHasTier2(!hasTier2)}
                    className={`relative w-11 h-6 rounded-full transition-colors ${hasTier2 ? "bg-amber-500" : "bg-slate-300"}`}
                  >
                    <div
                      className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${hasTier2 ? "translate-x-5" : ""}`}
                    />
                  </div>
                  <div>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Layers size={15} className="text-amber-500" />
                      Tambahkan soal Tier 2 (Two-tier)
                    </span>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Soal lanjutan yang dikaitkan dengan soal di atas
                    </p>
                  </div>
                </label>
              </div>
            )}

            {hasTier2 && !editId && (
              <div className="border-2 border-amber-200 dark:border-amber-700 rounded-xl p-4 bg-amber-50/30 dark:bg-amber-900/10 space-y-4">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-amber-600" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm">
                    Soal Tier 2
                  </p>
                  <span className="text-xs text-amber-600 bg-amber-100 px-2 py-0.5 rounded-full">
                    dikaitkan ke soal di atas
                  </span>
                </div>

                {/* Tipe tier 2 */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipe Soal Tier 2
                  </label>
                  <select
                    className="input"
                    value={tier2.tipe}
                    onChange={(e) => setTier2({ ...tier2, tipe: e.target.value })}
                  >
                    {tipeOptions.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                {/* Pertanyaan tier 2 */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pertanyaan Tier 2 *
                  </label>
                  <RichEditor
                    key={`pertanyaan-tier2-${editId || "new"}`}
                    value={tier2.pertanyaan}
                    onChange={(val) => setTier2({ ...tier2, pertanyaan: val })}
                    placeholder="Tulis pertanyaan tier 2..."
                  />
                </div>

                {/* Gambar tier 2 */}
                <GambarUpload
                  gambar_url={tier2.gambar_url}
                  uploading={uploadingTier2}
                  onUpload={handleUploadGambarTier2}
                  onRemove={() => setTier2({ ...tier2, gambar_url: null })}
                  borderClass="border-amber-200"
                  hoverClass="hover:border-amber-400"
                  iconClass="text-amber-400"
                  textClass="text-amber-600"
                  label="Upload gambar soal tier 2"
                />

                {/* Pseudocode / flowchart di soal tier 2 */}
                <div className="space-y-2">
                  {tier2.pseudocode_soal !== null && tier2.pseudocode_soal !== undefined ? (
                    <div className="rounded-xl overflow-hidden border border-amber-200 dark:border-amber-700">
                      <div className="bg-slate-800 px-3 py-1.5 flex items-center justify-between">
                        <span className="text-xs text-amber-400 font-mono">Pseudocode Soal Tier 2</span>
                        <button onClick={() => setTier2({ ...tier2, pseudocode_soal: null })}
                          className="text-red-400 hover:text-red-300 text-xs">Hapus</button>
                      </div>
                      <PseudocodeEditorPilihan
                        value={tier2.pseudocode_soal}
                        onChange={val => setTier2({ ...tier2, pseudocode_soal: val })}
                      />
                    </div>
                  ) : (
                    <button type="button"
                      onClick={() => setTier2({ ...tier2, pseudocode_soal: "" })}
                      className="flex items-center gap-2 text-xs text-slate-400 hover:text-green-600 border border-dashed border-amber-200 dark:border-amber-700 rounded-lg px-3 py-2 w-fit transition-colors">
                      <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">{`</>`}</span>
                      Tambah pseudocode di soal tier 2
                    </button>
                  )}
                </div>

                {/* Jawaban tier 2 */}
                <AnswerFields
                  tipe={tier2.tipe}
                  form={tier2}
                  setForm={setTier2}
                  prefix="tier2_"
                />
              </div>
            )}

            <div className="flex gap-3 justify-end pt-2">
              <button onClick={resetForm} className="btn-secondary">Batal</button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="btn-primary flex items-center gap-2"
              >
                <Save size={16} />
                {submitting ? "Menyimpan..." : editId ? "Update Soal" : "Simpan Soal"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        <select className="input w-auto text-sm" value={filterKategori} onChange={(e) => setFilterKategori(e.target.value)}>
          <option value="">Semua Kategori</option>
          {kategoriOptions.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <select
          className="input w-auto text-sm"
          value={filterMateri}
          onChange={(e) => {
            setFilterMateri(e.target.value);
            setFilterSubMateri(""); // reset sub-materi saat materi berubah
          }}
        >
          <option value="">Semua Materi</option>
          {materiList.map((m) => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        {/* Sub-materi — muncul hanya kalau materi dipilih */}
        {filterMateri && (() => {
          const subList = materiList.find(m => m.id === parseInt(filterMateri))?.sub_materi || [];
          return subList.length > 0 ? (
            <select className="input w-auto text-sm" value={filterSubMateri} onChange={(e) => setFilterSubMateri(e.target.value)}>
              <option value="">Semua Sub-materi</option>
              {subList.map((s) => <option key={s.id} value={s.id}>{s.judul}</option>)}
            </select>
          ) : null;
        })()}
        <select className="input w-auto text-sm" value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)}>
          <option value="">Semua Level</option>
          <option value="1">Level 1</option>
          <option value="2">Level 2</option>
          <option value="3">Level 3</option>
        </select>
        <span className="text-sm text-slate-500 self-center">{filtered.length} soal</span>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500 dark:text-slate-400">Belum ada soal. Tambahkan soal pertama!</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((soal, i) => (
            <div key={soal.id} className="card overflow-hidden">
              <div
                className="p-4 flex items-start gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                onClick={() => setExpandedId(expandedId === soal.id ? null : soal.id)}
              >
                <span className="text-sm text-slate-400 w-6 flex-shrink-0 mt-0.5">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100 line-clamp-2">
                    {stripHtml(soal.pertanyaan)}
                  </p>
                  {soal.gambar_url && (
                    <div className="flex items-center gap-1 mt-1">
                      <ImageIcon size={12} className="text-slate-400" />
                      <span className="text-xs text-slate-400">Ada gambar</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {kategoriBadge(soal.kategori)}
                    {indikatorBadge(soal.indikator)}
                    {levelBadge(soal.level)}
                    {soal.tier === 2 && (
                      <span className="text-xs bg-amber-100 text-amber-700 font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Layers size={10} /> Tier 2
                      </span>
                    )}
                    {soal.tier === 1 && soal.parent_soal_id === null && soalList.some(s => s.parent_soal_id === soal.id) && (
                      <span className="text-xs bg-blue-100 text-blue-700 font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Layers size={10} /> Two-tier
                      </span>
                    )}
                    <span className="text-xs text-slate-400">
                      {tipeOptions.find((t) => t.value === soal.tipe)?.label}
                    </span>
                    <span className="text-xs text-slate-400">{soal.poin} poin</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleEdit(soal); }}
                    className="p-2 hover:bg-blue-50 rounded-lg text-blue-500 transition-colors"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(soal.id); }}
                    className="p-2 hover:bg-red-50 rounded-lg text-red-400 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                  {expandedId === soal.id
                    ? <ChevronUp size={16} className="text-slate-400" />
                    : <ChevronDown size={16} className="text-slate-400" />
                  }
                </div>
              </div>

              {/* Detail soal */}
              {expandedId === soal.id && (
                <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-700 pt-3 space-y-2">
                  {/* Pertanyaan lengkap */}
                  <div
                    className="prose prose-sm prose-slate dark:prose-invert max-w-none text-slate-800 dark:text-slate-100 pb-2"
                    dangerouslySetInnerHTML={{ __html: soal.pertanyaan }}
                  />
                  {soal.gambar_url && (
                    <img src={soal.gambar_url} alt="" className="max-h-40 rounded-lg object-contain border border-slate-200 dark:border-slate-700" />
                  )}
                  {soal.pilihan?.length > 0 && (
                    <div className="space-y-2">
                      {soal.pilihan.map((p) => (
                        <div
                          key={p.id}
                          className={`text-sm px-3 py-2 rounded-lg ${p.adalah_benar ? "bg-green-50 text-green-700 font-medium" : "text-slate-600 dark:text-slate-300"}`}
                        >
                          <div className="flex items-start gap-2">
                            <span className="flex-shrink-0 mt-0.5">{p.adalah_benar ? "✓" : "○"}</span>
                            {p.teks_pilihan && <PilihanTeks teks={p.teks_pilihan} />}
                          </div>
                          {p.gambar_url && (
                            <img src={p.gambar_url} alt="" className="mt-1 max-h-20 rounded-lg object-contain" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {soal.jawaban_isian?.[0] && (
                    <p className="text-sm text-green-700 bg-green-50 px-3 py-1.5 rounded-lg">
                      ✓ {soal.jawaban_isian[0].kunci_jawaban.split("|").map(k => k.trim()).filter(Boolean).join(" / ")}
                      {soal.jawaban_isian[0].toleransi_typo && (
                        <span className="text-xs text-slate-500 ml-2">(toleransi typo)</span>
                      )}
                    </p>
                  )}
                  {soal.jawaban_bf?.[0] && (
                    <p className="text-sm text-green-700 bg-green-50 px-3 py-1.5 rounded-lg">
                      ✓ {soal.jawaban_bf[0].jawaban_benar ? "Benar" : "Salah"}
                    </p>
                  )}
                  {soal.pasangan_jodoh?.length > 0 && (
                    <div className="space-y-1">
                      {soal.pasangan_jodoh.map((p, i) => (
                        <div key={i} className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            {p.kolom_kiri_gambar && (
                              <img src={p.kolom_kiri_gambar} alt="" className="h-8 w-8 object-cover rounded border border-slate-200" />
                            )}
                            {p.kolom_kiri && <span className="text-green-700 dark:text-green-400 font-medium"
                              dangerouslySetInnerHTML={{ __html: p.kolom_kiri }} />}
                          </div>
                          <span className="text-slate-400">↔</span>
                          <div className="flex items-center gap-1">
                            {p.kolom_kanan_gambar && (
                              <img src={p.kolom_kanan_gambar} alt="" className="h-8 w-8 object-cover rounded border border-slate-200" />
                            )}
                            {p.kolom_kanan && <span
                              dangerouslySetInnerHTML={{ __html: p.kolom_kanan }} />}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {soal.tier === 2 && soal.parent_soal_id && (
                    <p className="text-xs text-amber-600 bg-amber-50 px-3 py-1.5 rounded-lg flex items-center gap-1">
                      <Layers size={11} /> Tier 2 dari soal #{soal.parent_soal_id}
                    </p>
                  )}
                  {soal.langkah_drag_drop?.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 font-medium">Urutan benar:</p>
                      {soal.langkah_drag_drop
                        .slice()
                        .sort((a, b) => a.urutan_benar - b.urutan_benar)
                        .map((l, i) => (
                          <div key={l.id} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                            <span className="w-5 h-5 rounded-full bg-primary-100 text-primary-700 text-xs font-bold
                              flex items-center justify-center flex-shrink-0">{i + 1}</span>
                            {l.gambar_url && (
                              <img src={l.gambar_url} alt="" className="h-8 w-8 object-cover rounded border border-slate-200" />
                            )}
                            {l.teks && <span>{l.teks}</span>}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
