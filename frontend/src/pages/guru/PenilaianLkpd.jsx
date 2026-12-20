import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, CheckCircle, Clock, FileText,
  Save, ChevronDown, ChevronUp, User, Calculator,
  Plus, Trash2, RotateCcw,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";

const STATUS_CFG = {
  belum:        { label: "Belum Dikerjakan",   color: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400" },
  draft:        { label: "Draf",               color: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
  dikumpulkan:  { label: "Menunggu Penilaian", color: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" },
  dinilai:      { label: "Sudah Dinilai",      color: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" },
};

const RUBRIK_KETERANGAN = [
  { nilai: 1, label: "Sangat Kurang", deskripsi: "Jawaban sangat kurang / tidak runtut" },
  { nilai: 2, label: "Cukup",         deskripsi: "Jawaban cukup namun masih terdapat kesalahan" },
  { nilai: 3, label: "Baik",          deskripsi: "Jawaban baik dan sesuai" },
  { nilai: 4, label: "Sangat Baik",   deskripsi: "Jawaban sangat baik, tepat, dan logis" },
];

// ─── Komponen nilai per rubrik ────────────────────────────────────────────────
function RubrikNilaiInput({ rubrik, nilai, onChange, disabled }) {
  return (
    <div className="border border-slate-200 dark:border-slate-600 rounded-xl p-3 space-y-2">
      <div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{rubrik.nama}</p>
        {rubrik.deskripsi && (
          <p className="text-[10px] text-slate-400">{rubrik.deskripsi}</p>
        )}
      </div>
      <div className="flex gap-1.5">
        {RUBRIK_KETERANGAN.map(k => (
          <button key={k.nilai} type="button"
            onClick={() => !disabled && onChange(k.nilai)}
            title={k.deskripsi}
            className={`flex-1 py-2 rounded-lg text-sm font-bold border-2 transition-all ${
              nilai === k.nilai
                ? "border-primary-500 bg-primary-500 text-white"
                : "border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-primary-300"
            } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}>
            {k.nilai}
          </button>
        ))}
      </div>
      {nilai !== null && nilai !== undefined && (
        <p className="text-[10px] text-slate-400 italic">
          {RUBRIK_KETERANGAN.find(k => k.nilai === nilai)?.deskripsi}
        </p>
      )}
    </div>
  );
}

// ─── Tampil jawaban siswa ─────────────────────────────────────────────────────
function TampilJawabanSiswa({ blok, konten }) {
  const tipeJawaban = blok.tipe === "soal"
    ? (blok.meta?.tipe_jawaban || "isian_panjang")
    : blok.tipe;

  // For tabel: even with no konten, we may still show baris_awal template from guru
  const isTabel = ["tabel","tabel_variabel"].includes(tipeJawaban);
  if (!konten && !isTabel) return <p className="text-xs text-slate-400 italic">Tidak diisi</p>;
  if (!konten && isTabel && !(blok.meta?.baris_awal?.length > 0)) return <p className="text-xs text-slate-400 italic">Tidak diisi</p>;

  if (tipeJawaban === "pseudocode") {
    return (
      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
        <div className="bg-slate-800 px-3 py-1.5 text-xs text-slate-400 font-mono flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-red-500" />
          <span className="w-2 h-2 rounded-full bg-yellow-400" />
          <span className="w-2 h-2 rounded-full bg-green-500" />
          <span className="ml-2">Pseudocode</span>
        </div>
        <pre className="bg-slate-900 text-green-400 font-mono text-xs p-3 overflow-x-auto max-h-56 whitespace-pre-wrap leading-relaxed">
          {konten}
        </pre>
      </div>
    );
  }

  if (["flowchart","flowchart_upload","gambar"].includes(tipeJawaban)) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-2">
        <img src={konten} alt="Jawaban siswa" className="max-w-full max-h-64 rounded-lg object-contain mx-auto" />
      </div>
    );
  }

  if (["tabel","tabel_variabel"].includes(tipeJawaban)) {
    // Parse schema baru: {kolom, baris, sel_terkunci} ATAU schema lama (array)
    const parsed = (() => { try { return JSON.parse(konten); } catch { return null; } })();
    const isSchemaLama = Array.isArray(parsed);
    const kolomList = isSchemaLama
      ? (blok.meta?.kolom || ["Langkah","Variabel A","Variabel B","Keterangan"])
      : (parsed?.kolom || blok.meta?.kolom || ["Kolom 1","Kolom 2","Kolom 3"]);
    const baris = isSchemaLama ? (parsed || []) : (parsed?.baris || []);
    const selTerkunci = isSchemaLama ? {} : (parsed?.sel_terkunci || blok.meta?.sel_terkunci || {});

    // Fallback: jika siswa belum mengisi sama sekali, tampilkan baris_awal dari guru
    const barisAwal = blok.meta?.baris_awal || [];
    const barisTampil = baris.length > 0 ? baris : barisAwal;

    if (!barisTampil.length) return <p className="text-xs text-slate-400 italic">Tabel kosong (belum diisi)</p>;
    return (
      <div className="overflow-x-auto">
        {baris.length === 0 && barisAwal.length > 0 && (
          <p className="text-[10px] text-amber-500 mb-1 italic">Siswa belum mengisi — menampilkan template guru</p>
        )}
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-700/50">
              {kolomList.map((k, ci) => (
                <th key={ci} className="text-left px-2 py-1.5 border border-slate-200 dark:border-slate-600 font-medium">{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {barisTampil.map((r, ri) => (
              <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                {kolomList.map((k, ci) => {
                  const terkunci = selTerkunci[`${ri}:${k}`];
                  return (
                    <td key={ci} className={`px-2 py-1.5 border border-slate-200 dark:border-slate-600
                      ${terkunci ? "bg-amber-50 dark:bg-amber-900/10 font-medium text-amber-800 dark:text-amber-200"
                                 : "text-slate-700 dark:text-slate-200"}`}>
                      {r[k] || "–"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {Object.keys(selTerkunci).length > 0 && (
          <p className="text-[10px] text-slate-400 mt-1">🔒 Sel kuning = diisi guru (terkunci)</p>
        )}
      </div>
    );
  }

  if (tipeJawaban === "isian_panjang") {
    // Jawaban bisa berupa HTML (dari RichEditorJawaban) atau plain text lama
    const isHtml = konten.trimStart().startsWith("<");
    return isHtml ? (
      <div className="prose prose-slate dark:prose-invert prose-xs max-w-none bg-slate-50 dark:bg-slate-800 rounded-lg p-3 max-h-48 overflow-y-auto"
        dangerouslySetInnerHTML={{ __html: konten }} />
    ) : (
      <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
        {konten}
      </div>
    );
  }

  return (
    <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3 text-sm text-slate-700 dark:text-slate-200">
      {konten}
    </div>
  );
}

// ─── Kartu per siswa ──────────────────────────────────────────────────────────
function KartuJawabanSiswa({ sesi, blokList, rubrikDefinisi, onNilai, onBukaKembali }) {
  const [expanded, setExpanded] = useState(false);
  const sudahDikumpulkan = sesi.status === "dikumpulkan" || sesi.status === "dinilai";
  const sudahDinilai     = sesi.status === "dinilai";

  // Inisialisasi form rubrik dari data yang sudah ada atau dari definisi LKPD
  const initRubrik = () => {
    if (sesi.rubrik_custom && sesi.rubrik_custom.length > 0) {
      return sesi.rubrik_custom.map(r => ({ ...r }));
    }
    return (rubrikDefinisi || []).map(r => ({
      id: r.id, nama: r.nama, deskripsi: r.deskripsi || "", nilai: null,
    }));
  };

  const [rubrikForm, setRubrikForm] = useState(initRubrik);
  const [feedback, setFeedback]     = useState(sesi.feedback_guru ?? "");
  const [saving, setSaving]         = useState(false);

  // Hitung nilai otomatis realtime
  const nilaiValid    = rubrikForm.filter(r => r.nilai !== null && r.nilai !== undefined);
  const skorDapat     = nilaiValid.reduce((a, r) => a + r.nilai, 0);
  const skorMaks      = nilaiValid.length * 4;
  const nilaiOtomatis = skorMaks > 0 ? Math.round((skorDapat / skorMaks) * 100) : null;

  const setNilaiRubrik = (idx, val) => {
    setRubrikForm(prev => prev.map((r, i) => i === idx ? { ...r, nilai: val } : r));
  };

  const handleSimpan = async () => {
    if (!sudahDikumpulkan) return;
    const belumDiisi = rubrikForm.filter(r => r.nilai === null || r.nilai === undefined);
    if (rubrikForm.length > 0 && belumDiisi.length > 0) {
      toast.error(`Isi semua rubrik: ${belumDiisi.map(r => r.nama).join(", ")}`);
      return;
    }
    setSaving(true);
    try {
      await api.post(`/lkpd/sesi/${sesi.sesi_id}/nilai`, {
        rubrik: rubrikForm,
        feedback_guru: feedback,
      });
      toast.success("Penilaian tersimpan");
      onNilai(sesi.sesi_id, { rubrik_custom: rubrikForm, feedback_guru: feedback, nilai: nilaiOtomatis, status: "dinilai" });
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyimpan penilaian");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div
        className="flex items-center gap-3 p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="w-9 h-9 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center flex-shrink-0">
          <User size={16} className="text-primary-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{sesi.nama}</p>
          <p className="text-xs text-slate-400">{sesi.email}</p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          {sesi.catatan_telat && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300">
              ⏰ Terlambat
            </span>
          )}
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_CFG[sesi.status]?.color || ""}`}>
            {STATUS_CFG[sesi.status]?.label || sesi.status}
          </span>
          {sudahDikumpulkan && (
            <button
              onClick={e => { e.stopPropagation(); onBukaKembali(sesi.sesi_id); }}
              title="Buka kembali agar siswa bisa edit & kumpulkan ulang"
              className="flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 transition-colors"
            >
              <RotateCcw size={11} /> Buka Kembali
            </button>
          )}
          {sesi.nilai !== null && sesi.nilai !== undefined && (
            <span className={`text-sm font-bold ${sesi.nilai >= 70 ? "text-green-600" : "text-amber-600"}`}>
              {sesi.nilai}/100
            </span>
          )}
          {expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-slate-700">
          {sudahDikumpulkan ? (
            <div className="p-4 space-y-5">
              {/* Jawaban siswa per blok */}
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Jawaban Siswa</p>
                <div className="space-y-4">
                  {blokList.map(blok => {
                    if (blok.tipe === "teks_instruksi") return null;
                    if (blok.tipe === "soal" && blok.meta?.tipe_jawaban === "tidak_ada") return null;

                    const konten = sesi.jawaban?.[blok.id];
                    const label  = blok.meta?.label || blok.tipe;
                    const tipeLabel = blok.tipe === "soal"
                      ? (blok.meta?.tipe_jawaban || "isian")
                      : blok.tipe;

                    return (
                      <div key={blok.id} className="space-y-1.5">
                        {blok.tipe === "soal" && (blok.meta?.soal_bloks?.length > 0 ? (
                          <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-2 leading-relaxed space-y-2">
                            {blok.meta.soal_bloks.map((sb, si) => {
                              if (sb.tipe === "teks") return sb.konten ? <div key={si} dangerouslySetInnerHTML={{ __html: sb.konten }} /> : null;
                              if (sb.tipe === "pseudocode") return (
                                <pre key={si} className="bg-slate-900 text-green-400 font-mono text-xs p-2 rounded-lg whitespace-pre-wrap overflow-x-auto">{sb.konten}</pre>
                              );
                              if (sb.tipe === "gambar") {
                                const src = sb.url || sb.konten;
                                return src ? <img key={si} src={src} alt="" className="max-h-40 rounded-lg object-contain" /> : null;
                              }
                              return null;
                            })}
                          </div>
                        ) : blok.konten ? (
                          <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-2 leading-relaxed"
                            dangerouslySetInnerHTML={{ __html: blok.konten }} />
                        ) : null)}
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {label}
                          <span className="ml-1.5 text-[10px] font-normal text-slate-400 uppercase">({tipeLabel})</span>
                        </p>
                        <TampilJawabanSiswa blok={blok} konten={konten} />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Form penilaian rubrik dinamis */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-700 space-y-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Penilaian Rubrik (Skala 1–4 · {rubrikForm.length} kriteria)
                </p>

                {rubrikForm.length === 0 ? (
                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-300">
                    ⚠️ LKPD ini belum memiliki definisi rubrik. Edit LKPD untuk menambahkan kriteria penilaian.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {rubrikForm.map((r, idx) => (
                      <RubrikNilaiInput
                        key={r.id || idx}
                        rubrik={r}
                        nilai={r.nilai}
                        onChange={val => setNilaiRubrik(idx, val)}
                        disabled={sudahDinilai}
                      />
                    ))}
                  </div>
                )}

                {/* Kalkulasi nilai otomatis */}
                {nilaiValid.length > 0 && (
                  <div className="bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-700 rounded-xl p-3 flex items-center gap-3">
                    <Calculator size={18} className="text-primary-500 flex-shrink-0" />
                    <div className="flex-1 text-xs text-primary-700 dark:text-primary-300">
                      <span className="font-medium">Nilai Otomatis: </span>
                      {`(${skorDapat} / ${skorMaks}) × 100 = `}
                      <span className="text-base font-bold">{nilaiOtomatis}</span>
                    </div>
                    <span className={`text-sm font-bold px-2 py-0.5 rounded-lg ${
                      nilaiOtomatis >= 70 ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                    }`}>{nilaiOtomatis}/100</span>
                  </div>
                )}

                {/* Feedback */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Catatan / Feedback Guru
                  </label>
                  <textarea
                    className="input w-full min-h-[80px] resize-y text-sm"
                    placeholder="Berikan catatan atau revisi untuk siswa..."
                    value={feedback}
                    onChange={e => setFeedback(e.target.value)}
                    disabled={sudahDinilai}
                  />
                </div>

                {!sudahDinilai ? (
                  <button onClick={handleSimpan} disabled={saving}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-green-600 hover:bg-green-700 text-white rounded-xl transition-colors disabled:opacity-50">
                    <Save size={14} /> {saving ? "Menyimpan..." : "Simpan Penilaian"}
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-green-600 font-medium">
                    <CheckCircle size={14} />
                    Sudah dinilai pada {sesi.dinilai_at?.slice(0, 10) || "–"}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-6 text-center text-slate-400 text-sm">
              <Clock size={28} className="mx-auto mb-2 opacity-30" />
              Siswa belum mengumpulkan LKPD
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function PenilaianLkpd() {
  const { lkpdId } = useParams();
  const navigate   = useNavigate();
  const [data, setData]       = useState(null);
  const [blokList, setBlokList] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get(`/lkpd/guru/penilaian/${lkpdId}`),
      api.get(`/lkpd/${lkpdId}/blok`),
    ])
      .then(([pRes, bRes]) => { setData(pRes.data); setBlokList(bRes.data); })
      .catch(() => toast.error("Gagal memuat data penilaian"))
      .finally(() => setLoading(false));
  }, [lkpdId]);

  const handleNilai = (sesiId, nilaiData) => {
    setData(prev => ({
      ...prev,
      sesi: prev.sesi.map(s =>
        s.sesi_id === sesiId ? { ...s, ...nilaiData } : s
      ),
    }));
  };

  const handleBukaKembali = async (sesiId) => {
    if (!sesiId) return;
    if (!window.confirm("Buka kembali LKPD siswa ini? Siswa dapat mengedit jawaban dan mengumpulkan ulang. Nilai yang ada akan direset.")) return;
    try {
      await api.post(`/lkpd/sesi/${sesiId}/buka-kembali`);
      toast.success("Sesi dibuka kembali — siswa dapat melanjutkan draf");
      setData(prev => ({
        ...prev,
        sesi: prev.sesi.map(s =>
          s.sesi_id === sesiId
            ? { ...s, status: "draft", nilai: null, rubrik_custom: null, feedback_guru: null, catatan_telat: false, dikumpulkan_at: null, dinilai_at: null }
            : s
        ),
      }));
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal membuka kembali sesi");
    }
  };

  if (loading) return <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>;

  const rubrikDefinisi = data?.lkpd?.rubrik_definisi || [];
  const totalSiswa     = data?.sesi?.length || 0;
  const sudahKumpul    = data?.sesi?.filter(s => s.status !== "belum" && s.status !== "draft").length || 0;
  const sudahDinilai   = data?.sesi?.filter(s => s.status === "dinilai").length || 0;

  return (
    <div className="max-w-4xl mx-auto">
      <button onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 mb-6 transition-colors">
        <ArrowLeft size={16} /> Kembali
      </button>

      {/* Header */}
      <div className="card p-5 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-teal-100 dark:bg-teal-900/30 rounded-xl flex items-center justify-center">
            <FileText size={18} className="text-teal-600" />
          </div>
          <div>
            <h1 className="font-bold text-slate-800 dark:text-slate-100">{data?.lkpd?.judul}</h1>
            <p className="text-xs text-slate-400">Penilaian LKPD — {totalSiswa} siswa</p>
          </div>
        </div>

        {/* Statistik */}
        <div className="grid grid-cols-3 gap-3 text-center mb-4">
          {[
            { label: "Total Siswa",   val: totalSiswa,   color: "text-slate-700 dark:text-slate-200" },
            { label: "Sudah Kumpul",  val: sudahKumpul,  color: "text-amber-600" },
            { label: "Sudah Dinilai", val: sudahDinilai, color: "text-green-600" },
          ].map((s, i) => (
            <div key={i} className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
              <p className={`text-2xl font-bold ${s.color}`}>{s.val}</p>
              <p className="text-xs text-slate-400 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Rubrik definisi yang berlaku */}
        {rubrikDefinisi.length > 0 ? (
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-500 hover:text-slate-700 font-medium">
              📋 Rubrik penilaian LKPD ini ({rubrikDefinisi.length} kriteria)
            </summary>
            <div className="mt-2 space-y-1 pl-2">
              {rubrikDefinisi.map((r, i) => (
                <p key={i} className="text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">{i + 1}. {r.nama}</span>
                  {r.deskripsi && <span className="text-slate-400"> — {r.deskripsi}</span>}
                </p>
              ))}
              <p className="text-slate-400 mt-2">
                Skala: 1=Sangat Kurang · 2=Cukup · 3=Baik · 4=Sangat Baik<br />
                Nilai akhir = (Skor didapat / Skor maksimal) × 100
              </p>
            </div>
          </details>
        ) : (
          <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-300">
            ⚠️ LKPD ini belum memiliki rubrik penilaian. Tambahkan rubrik melalui menu Edit LKPD di Kelola Materi.
          </div>
        )}
      </div>

      {/* Daftar siswa */}
      <div className="space-y-3">
        {data?.sesi?.map(sesi => (
          <KartuJawabanSiswa
            key={sesi.sesi_id || sesi.siswa_id}
            sesi={sesi}
            blokList={blokList}
            rubrikDefinisi={rubrikDefinisi}
            onNilai={handleNilai}
            onBukaKembali={handleBukaKembali}
          />
        ))}
        {!data?.sesi?.length && (
          <div className="card p-12 text-center text-slate-400">
            Belum ada siswa yang mengerjakan LKPD ini
          </div>
        )}
      </div>
    </div>
  );
}
