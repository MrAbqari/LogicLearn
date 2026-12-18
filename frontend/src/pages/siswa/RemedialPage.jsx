import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, RefreshCw, CheckCircle,
  AlertTriangle, BookOpen, ChevronLeft, ChevronRight,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import SoalDragDrop from "../../components/quiz/SoalDragDrop";
import SoalJodohUnified from "../../components/quiz/SoalJodoh";
import SoalContent, { PilihanTeks, SoalGambar, SoalBody, PilihanWithPseudocode, SoalKodeJawaban } from "../../components/ui/SoalContent";

function SoalPG({ soal, onJawab, disabled, dipilihId }) {
  return (
    <div className="space-y-2">
      {soal.pilihan.map((p) => (
        <button key={p.id} disabled={disabled} onClick={() => onJawab(String(p.id))}
          className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-all text-sm font-medium
            ${String(dipilihId) === String(p.id)
              ? "border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300"
              : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-primary-300 text-slate-700 dark:text-slate-200"}
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}>
          <PilihanWithPseudocode pilihan={{teks_pilihan: p.teks_pilihan, gambar_url: p.gambar_url, pseudocode_pilihan: p.pseudocode_pilihan}} />
        </button>
      ))}
    </div>
  );
}

function SoalBF({ onJawab, disabled, dipilih }) {
  return (
    <div className="flex gap-3">
      {[{ label: "Benar", val: "true" }, { label: "Salah", val: "false" }].map(({ label, val }) => (
        <button key={val} disabled={disabled} onClick={() => onJawab(val)}
          className={`flex-1 py-3 rounded-xl border-2 font-medium text-sm transition-all
            ${dipilih === val
              ? val === "true" ? "border-green-500 bg-green-50 text-green-700" : "border-red-400 bg-red-50 text-red-700"
              : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"}
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function SoalIsian({ onJawab, disabled, nilai }) {
  const [jawaban, setJawaban] = useState(nilai || "");
  useEffect(() => { setJawaban(nilai || ""); }, [nilai]);
  return (
    <div className="flex gap-2">
      <input type="text" className="input flex-1" placeholder="Tulis jawaban kamu..."
        value={jawaban} disabled={disabled}
        onChange={(e) => setJawaban(e.target.value)}
        onBlur={() => jawaban.trim() && onJawab(jawaban.trim())}
        onKeyDown={(e) => { if (e.key === "Enter" && jawaban.trim()) onJawab(jawaban.trim()); }} />
      <button className="btn-primary flex-shrink-0"
        disabled={disabled || !jawaban.trim()}
        onClick={() => onJawab(jawaban.trim())}>
        Jawab
      </button>
    </div>
  );
}

export default function RemedialPage() {
  const { materiId } = useParams();
  const navigate = useNavigate();

  const [analisis, setAnalisis] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [soalList, setSoalList] = useState([]);
  const [index, setIndex] = useState(0);
  const [jawabanLokal, setJawabanLokal] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [selesai, setSelesai] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fase, setFase] = useState("analisis"); // analisis | belajar-ulang | soal | selesai

  // Fetch analisis kelemahan dan cek sesi aktif
  useEffect(() => {
    api.get(`/remedial/analisis/${materiId}`)
      .then(async r => {
        setAnalisis(r.data);
        // Kalau ada sesi aktif, langsung resume ke soal
        if (r.data.sesi_aktif_id) {
          try {
            const soalRes = await api.get(`/remedial/${r.data.sesi_aktif_id}/soal`);
            setSessionId(r.data.sesi_aktif_id);
            setSoalList(soalRes.data);
            // Restore jawaban dari server
            const jawabanPulih = {};
            soalRes.data.forEach(s => {
              if (s.sudah_dijawab) {
                jawabanPulih[s.id] = "__sudah_dijawab__";
              }
              if (s.soal_alasan?.sudah_dijawab) {
                jawabanPulih[s.soal_alasan.id] = "__sudah_dijawab__";
              }
            });
            setJawabanLokal(jawabanPulih);
            setFase("soal");
          } catch {
            // Gagal resume, biarkan di halaman analisis
          }
        }
        setLoading(false);
      })
      .catch(err => {
        toast.error(err.response?.data?.detail || "Gagal memuat analisis");
        setLoading(false);
      });
  }, [materiId]);

  const mulaiSoal = async () => {
    setLoading(true);
    try {
      const r = await api.post(`/remedial/mulai/${materiId}`);
      setSessionId(r.data.session_id);
      const soalRes = await api.get(`/remedial/${r.data.session_id}/soal`);
      setSoalList(soalRes.data);
      // Restore jawaban dari server jika melanjutkan sesi
      const jawabanPulih = {};
      soalRes.data.forEach(s => {
        if (s.sudah_dijawab) {
          jawabanPulih[s.id] = "__sudah_dijawab__";
        }
        if (s.soal_alasan?.sudah_dijawab) {
          jawabanPulih[s.soal_alasan.id] = "__sudah_dijawab__";
        }
      });
      setJawabanLokal(jawabanPulih);
      setFase("soal");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal memulai latihan");
    } finally {
      setLoading(false);
    }
  };

  const handleJawab = (soalId, jawaban) => {
    setJawabanLokal(prev => ({ ...prev, [soalId]: jawaban }));
    api.post(`/remedial/${sessionId}/jawab`, { soal_id: soalId, jawaban_raw: jawaban })
      .catch(() => {});
  };

  const handleSelesai = async () => {
    setSubmitting(true);
    try {
      // Hanya kirim ulang jawaban baru, skip yang sudah tersimpan di server
      for (const [soal_id, jawaban_raw] of Object.entries(jawabanLokal)) {
        if (jawaban_raw === "__sudah_dijawab__") continue;
        await api.post(`/remedial/${sessionId}/jawab`, {
          soal_id: parseInt(soal_id), jawaban_raw
        }).catch(() => {});
      }
      const r = await api.post(`/remedial/${sessionId}/selesai`);
      setSelesai(r.data);
      setFase("selesai");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyelesaikan latihan");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return (
    <div className="flex justify-center items-center min-h-screen dark:bg-slate-900">
      <LoadingSpinner size="lg" />
    </div>
  );

  const soalAktif = soalList[index];
  const soalDijawab = soalList.filter(s =>
    jawabanLokal[s.id] !== undefined && jawabanLokal[s.id] !== null
  ).length;
  const semuaDijawab = soalList.length > 0 && soalDijawab === soalList.length;

  if (fase === "analisis" && analisis) {
    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-lg w-full">
          <div className="card p-8">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertTriangle size={28} className="text-amber-600" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">
                Latihan Tambahan
              </h2>
            </div>

            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-700 rounded-xl p-4 mb-6">
              <strong>Informasi Latihan:</strong>
              <ul className="mt-2 space-y-2 list-disc list-outside pl-5">
                <li>
                  <strong>Cakupan:</strong> Berisi campuran {analisis.jumlah_soal_latihan > 0 ? analisis.jumlah_soal_latihan : "beberapa"} soal dari seluruh materi.
                  {analisis.jumlah_soal_latihan === 0 && (
                    <span className="text-amber-600 dark:text-amber-400 ml-1 text-xs">(soal belum tersedia)</span>
                  )}
                </li>
                <li>
                  <strong>Sifat:</strong> Opsional.
                </li>
                <li>
                  <strong>Bantuan AI:</strong> LOGI tetap akan mendampingimu jika kamu menjawab salah pada percobaan pertama.
                </li>
              </ul>
              <p className="text-xs text-blue-500 dark:text-blue-400 mt-2">
                Percobaan Latihan: {analisis.percobaan_remedial}/{analisis.maks_percobaan}
              </p>
            </div>

            <div className="flex gap-3">
              <button onClick={() => navigate(`/materi/${materiId}`)} className="btn-secondary flex-1">
                <ArrowLeft size={15} className="inline mr-1" /> Kembali
              </button>
              {analisis.percobaan_remedial >= analisis.maks_percobaan ? (
                <div className="flex-1 flex items-center justify-center gap-2 py-2 px-4
                  bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500
                  font-medium rounded-lg cursor-not-allowed select-none">
                  <RefreshCw size={15} /> Batas Latihan Tercapai
                </div>
              ) : (
                <button onClick={mulaiSoal} disabled={loading} className="flex-1 flex items-center justify-center gap-2
                  py-2 px-4 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                  <RefreshCw size={15} /> Mulai Latihan
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (fase === "soal" && !sessionId) {
    return (
      <div className="flex justify-center items-center min-h-screen dark:bg-slate-900">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (fase === "selesai" && selesai) {
    const detailSoal = selesai.detail_soal || [];
    const soalSalah = detailSoal.filter(d => !d.benar);
    const soalBenar = detailSoal.filter(d => d.benar);
    const IND_LABEL = { keruntutan: "Keruntutan", argumentasi: "Argumentasi", kesimpulan: "Kesimpulan" };
    const IND_COLOR = {
      keruntutan: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
      argumentasi: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
      kesimpulan: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
    };

    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 p-4">
        <div className="max-w-lg mx-auto">
          <div className="card p-6 text-center mb-4">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 ${
              selesai.benar === selesai.total ? "bg-green-100 dark:bg-green-900/40" : "bg-amber-100 dark:bg-amber-900/40"
            }`}>
              {selesai.benar === selesai.total
                ? <CheckCircle size={28} className="text-green-500" />
                : <RefreshCw size={28} className="text-amber-500" />
              }
            </div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-1">Latihan Selesai!</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Hanya latihan</p>

            {/* Ringkasan */}
            <div className="flex items-center justify-center gap-4 mb-4">
              <div className="text-center">
                <p className="text-3xl font-bold text-green-600">{selesai.benar}</p>
                <p className="text-xs text-slate-400">Benar</p>
              </div>
              <div className="text-slate-300 dark:text-slate-600 text-2xl font-thin">/</div>
              <div className="text-center">
                <p className="text-3xl font-bold text-slate-600 dark:text-slate-300">{selesai.total}</p>
                <p className="text-xs text-slate-400">Total Soal</p>
              </div>
              <div className="text-slate-300 dark:text-slate-600 text-2xl font-thin">/</div>
              <div className="text-center">
                <p className="text-3xl font-bold text-red-500">{selesai.total - selesai.benar}</p>
                <p className="text-xs text-slate-400">Salah</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">{selesai.pesan}</p>

            <div className="flex gap-3">
              {selesai.bisa_latihan_lagi && (
                <button
                  onClick={() => { setFase("analisis"); setSelesai(null); setSessionId(null); setSoalList([]); setJawabanLokal({}); setIndex(0); }}
                  className="btn-secondary flex-1 text-sm"
                >
                  Latihan Lagi
                </button>
              )}
              {selesai.bisa_post_test && (
                <button
                  onClick={() => navigate(`/post-test/${materiId}`)}
                  className="btn-primary flex-1 text-sm"
                >
                  Lanjut Post-test →
                </button>
              )}
              {!selesai.bisa_post_test && !selesai.bisa_latihan_lagi && (
                <button onClick={() => navigate(`/materi/${materiId}`)} className="btn-primary w-full text-sm">
                  Kembali ke Materi
                </button>
              )}
            </div>
          </div>

          {/* Detail soal yang salah */}
          {soalSalah.length > 0 && (
            <div className="card p-4 mb-4 border-red-200 dark:border-red-800">
              <p className="text-sm font-semibold text-red-700 dark:text-red-300 mb-3 flex items-center gap-2">
                <span className="w-5 h-5 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center text-xs">✗</span>
                Soal yang Perlu Dipelajari Lagi ({soalSalah.length} soal)
              </p>
              <div className="space-y-2">
                {soalSalah.map((d, i) => (
                  <div key={d.soal_id} className="bg-red-50 dark:bg-red-900/20 rounded-lg p-3 border border-red-100 dark:border-red-800">
                    <div className="flex items-start gap-2 mb-1">
                      <span className="text-red-500 font-bold text-sm flex-shrink-0">✗</span>
                      <div className="flex-1">
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{d.pertanyaan}</p>
                        {d.indikator && (
                          <span className={`inline-block mt-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${IND_COLOR[d.indikator] || "bg-slate-100 text-slate-600"}`}>
                            {IND_LABEL[d.indikator] || d.indikator}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Soal yang benar */}
          {soalBenar.length > 0 && (
            <div className="card p-4 border-green-200 dark:border-green-800">
              <p className="text-sm font-semibold text-green-700 dark:text-green-300 mb-3 flex items-center gap-2">
                <span className="w-5 h-5 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center text-xs">✓</span>
                Sudah Dipahami ({soalBenar.length} soal)
              </p>
              <div className="space-y-2">
                {soalBenar.map((d, i) => (
                  <div key={d.soal_id} className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3 border border-green-100 dark:border-green-800">
                    <div className="flex items-start gap-2">
                      <span className="text-green-600 font-bold text-sm flex-shrink-0">✓</span>
                      <div className="flex-1">
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{d.pertanyaan}</p>
                        {d.indikator && (
                          <span className={`inline-block mt-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${IND_COLOR[d.indikator] || "bg-slate-100 text-slate-600"}`}>
                            {IND_LABEL[d.indikator] || d.indikator}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (fase === "soal" && soalList.length > 0 && soalAktif) {
    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900">
        <div className="max-w-2xl mx-auto px-4 py-8">
          {/* Header */}
          <div className="flex items-center gap-3 mb-6">
            <button onClick={() => navigate(`/materi/${materiId}`)}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
              <ArrowLeft size={18} className="text-slate-600 dark:text-slate-300" />
            </button>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                  Latihan Tambahan
                </span>
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-1.5">
                <div className="bg-amber-500 h-1.5 rounded-full transition-all"
                  style={{ width: `${soalList.length ? (soalDijawab / soalList.length) * 100 : 0}%` }} />
              </div>
            </div>
            <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0">
              {soalDijawab}/{soalList.length}
            </span>
          </div>

          {/* Nomor soal */}
          <div className="flex gap-2 mb-6 flex-wrap">
            {soalList.map((s, i) => {
              const tier1Done = jawabanLokal[s.id] !== undefined;
              const tier2Done = !s.soal_alasan || jawabanLokal[s.soal_alasan?.id] !== undefined;
              const fullyDone = tier1Done && tier2Done;
              return (
                <button key={s.id} onClick={() => setIndex(i)}
                  className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors ${
                    i === index ? "bg-amber-500 text-white ring-2 ring-amber-300"
                    : fullyDone ? "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300"
                    : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                  }`}>
                  {i + 1}
                </button>
              );
            })}
          </div>

          {/* Kartu soal */}
          <div className="card p-6 mb-4 select-none" onCopy={(e)=>e.preventDefault()} onCut={(e)=>e.preventDefault()} onContextMenu={(e)=>e.preventDefault()}>
            {soalAktif.sub_materi_judul && (
              <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mb-2 flex items-center gap-1">
                <BookOpen size={12} /> {soalAktif.sub_materi_judul}
                {soalAktif.is_soal_lama && (
                  <span className="ml-2 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 px-1.5 rounded text-xs">
                    soal ulangan
                  </span>
                )}
              </p>
            )}
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
              Soal {index + 1} dari {soalList.length}
            </p>
            <SoalBody soal={soalAktif} />

            {soalAktif.tipe === "pg" && (
              <SoalPG soal={soalAktif} onJawab={(v) => handleJawab(soalAktif.id, v)}
                dipilihId={jawabanLokal[soalAktif.id]} disabled={submitting} />
            )}
            {soalAktif.tipe === "bf" && (
              <SoalBF onJawab={(v) => handleJawab(soalAktif.id, v)}
                dipilih={jawabanLokal[soalAktif.id]} disabled={submitting} />
            )}
            {soalAktif.tipe === "isian" && (
              <SoalIsian onJawab={(v) => handleJawab(soalAktif.id, v)}
                nilai={jawabanLokal[soalAktif.id] || ""} disabled={submitting} />
            )}
            {soalAktif.tipe === "jodoh" && (
              <SoalJodohUnified
                key={soalAktif.id}
                soal={soalAktif}
                onJawab={(v) => handleJawab(soalAktif.id, v)}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "drag_drop" && (
              <SoalDragDrop
                key={soalAktif.id}
                soal={soalAktif}
                onJawab={(v) => handleJawab(soalAktif.id, v)}
                disabled={submitting}
              />
            )}

            {jawabanLokal[soalAktif.id] !== undefined && jawabanLokal[soalAktif.id] !== null && (
              <p className="text-xs text-green-600 dark:text-green-400 mt-3">
                ✓ Sudah dijawab
              </p>
            )}

            {/* Soal alasan (tier 2) */}
            {soalAktif.soal_alasan && jawabanLokal[soalAktif.id] !== undefined && (
              <div className="mt-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 px-3 py-1 rounded-full whitespace-nowrap">
                    💬 Soal Alasan (Kemampuan Berargumen)
                  </span>
                  <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
                </div>
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-4">
                  <p className="text-xs text-amber-600 dark:text-amber-400 mb-3 font-medium">
                    Berikan alasan mengapa kamu memilih jawaban tersebut
                  </p>
                  <SoalBody soal={soalAktif.soal_alasan} />
                  {soalAktif.soal_alasan.tipe === "pg" && (
                    <SoalPG soal={soalAktif.soal_alasan}
                      onJawab={(v) => handleJawab(soalAktif.soal_alasan.id, v)}
                      dipilihId={jawabanLokal[soalAktif.soal_alasan.id]} disabled={submitting} />
                  )}
                  {soalAktif.soal_alasan.tipe === "bf" && (
                    <SoalBF onJawab={(v) => handleJawab(soalAktif.soal_alasan.id, v)}
                      dipilih={jawabanLokal[soalAktif.soal_alasan.id]} disabled={submitting} />
                  )}
                  {soalAktif.soal_alasan.tipe === "isian" && (
                    <SoalIsian onJawab={(v) => handleJawab(soalAktif.soal_alasan.id, v)}
                      nilai={jawabanLokal[soalAktif.soal_alasan.id] || ""} disabled={submitting} />
                  )}
                  {soalAktif.soal_alasan.tipe === "jodoh" && (
                    <SoalJodohUnified
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      soal={soalAktif.soal_alasan}
                      onJawab={(v) => handleJawab(soalAktif.soal_alasan.id, v)}
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "drag_drop" && (
                    <SoalDragDrop
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      soal={soalAktif.soal_alasan}
                      onJawab={(v) => handleJawab(soalAktif.soal_alasan.id, v)}
                      disabled={submitting}
                    />
                  )}
                  {jawabanLokal[soalAktif.soal_alasan?.id] !== undefined && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-3 font-medium">✓ Alasan sudah diisi</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Navigasi */}
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => setIndex(Math.max(0, index - 1))} disabled={index === 0}
              className="btn-secondary disabled:opacity-40 dark:border-slate-600">← Sebelumnya</button>
            {semuaDijawab ? (
              <button onClick={handleSelesai} disabled={submitting}
                className="flex-1 py-2 px-4 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                {submitting ? "Mengumpulkan..." : "Selesai & Kumpulkan"}
              </button>
            ) : (
              <button onClick={() => setIndex(Math.min(soalList.length - 1, index + 1))}
                disabled={index === soalList.length - 1}
                className="btn-secondary disabled:opacity-40 dark:border-slate-600">Berikutnya →</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <div className="flex justify-center items-center min-h-screen dark:bg-slate-900"><LoadingSpinner size="lg" /></div>;
}

