import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, BookOpen, CheckCircle,
  AlertCircle, RefreshCw, Lightbulb, XCircle,
  Layers, ChevronLeft, ChevronRight,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import SoalDragDrop from "../../components/quiz/SoalDragDrop";
import SoalJodohUnified from "../../components/quiz/SoalJodoh";
import SoalContent, { PilihanTeks, SoalGambar, SoalBody, PilihanWithPseudocode, SoalKodeJawaban } from "../../components/ui/SoalContent";

// ─── Komponen soal ──────────────────────────────────────────────────────────

function SoalPG({ soal, onJawab, disabled, dipilihId }) {
  return (
    <div className="space-y-2">
      {soal.pilihan.map((p) => (
        <button key={p.id} disabled={disabled} onClick={() => onJawab(String(p.id))}
          className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-all text-sm font-medium
            ${String(dipilihId) === String(p.id)
              ? "border-cyan-500 bg-cyan-50 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300"
              : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-cyan-300 text-slate-700 dark:text-slate-200"}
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
        onKeyDown={(e) => { if (e.key === "Enter" && jawaban.trim()) onJawab(jawaban.trim()); }}
      />
      <button
        className="btn-primary flex-shrink-0"
        disabled={disabled || !jawaban.trim()}
        onClick={() => onJawab(jawaban.trim())}
      >
        Jawab
      </button>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function KuisKomprehensifPage() {
  const { subMateriId } = useParams();
  const navigate = useNavigate();

  const [status, setStatus] = useState(null);
  const [materiId, setMateriId] = useState(null); // dari response status
  const [sessionId, setSessionId] = useState(null);
  const [soalList, setSoalList] = useState([]);
  const [index, setIndex] = useState(0);
  const [jawabanLokal, setJawabanLokal] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [selesai, setSelesai] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fase, setFase] = useState("intro");

  // ── State LOGI ────────────────────────────────────────────────────────────
  const [hint, setHint] = useState(null);
  const [loadingHint, setLoadingHint] = useState(false);
  const [hintSudahDimuat, setHintSudahDimuat] = useState(false);
  const [logiTerbuka, setLogiTerbuka] = useState(false);
  const [hasilJawab, setHasilJawab] = useState(null);
  const [jawabanTerakhir, setJawabanTerakhir] = useState(null);
  const [percakapan, setPercakapan] = useState([]);
  const [inputTanya, setInputTanya] = useState("");
  const [loadingTanya, setLoadingTanya] = useState(false);
  const [sisaTanya, setSisaTanya] = useState(1);
  const [percobaan, setPercobaan] = useState({});

  useEffect(() => {
    api.get(`/kuis-komprehensif/status/${subMateriId}`)
      .then(r => {
        setStatus(r.data);
        setMateriId(r.data.materi_id || null);
        if (r.data.sesi_aktif_id) {
          setSessionId(r.data.sesi_aktif_id);
          return api.get(`/kuis-komprehensif/${r.data.sesi_aktif_id}/soal`);
        }
        return null;
      })
      .then(soalRes => {
        if (soalRes) {
          setSoalList(soalRes.data);
          // Restore state dari soal yang sudah dijawab sebelumnya
          const jawabanPulih = {};
          const cobaaPulih = {};
          soalRes.data.forEach(s => {
            const maks = s.tipe === "bf" ? MAX_COBA_BF : MAX_COBA;
            if (s.sudah_selesai) {
              // Soal sudah selesai (benar atau max percobaan) → kunci
              jawabanPulih[s.id] = "__sudah_dijawab__";
              cobaaPulih[s.id] = maks;
            } else if (s.percobaan_ke > 0) {
              // Ada percobaan tapi belum selesai → restore percobaan & jawaban terakhir
              cobaaPulih[s.id] = s.percobaan_ke;
              jawabanPulih[s.id] = s.jawaban_terakhir || "";
            }
            // Tier 2 soal_alasan
            if (s.soal_alasan?.sudah_dijawab) {
              jawabanPulih[s.soal_alasan.id] = "__sudah_dijawab__";
            }
          });
          setJawabanLokal(jawabanPulih);
          setPercobaan(cobaaPulih);
          setFase("soal");
        }
        setLoading(false);
      })
      .catch(err => {
        toast.error(err.response?.data?.detail || "Gagal memuat data kuis");
        setLoading(false);
      });
  }, [subMateriId]);

  const mulaiSoal = async () => {
    setLoading(true);
    try {
      const r = await api.post(`/kuis-komprehensif/mulai/${subMateriId}`);
      setSessionId(r.data.session_id);
      const soalRes = await api.get(`/kuis-komprehensif/${r.data.session_id}/soal`);
      setSoalList(soalRes.data);
      setFase("soal");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal memulai kuis komprehensif");
    } finally {
      setLoading(false);
    }
  };

  const MAX_COBA = 2;
  const MAX_COBA_BF = 1;

  const soalSudahSelesai = (soalId, tipe) => {
    if (jawabanLokal[soalId] === "__sudah_dijawab__") return true;
    const coba = percobaan[soalId] || 0;
    const maks = tipe === "bf" ? MAX_COBA_BF : MAX_COBA;
    if (coba >= maks) return true;
    // Cek dari data server (resume)
    const soal = soalList.find(s => s.id === soalId);
    if (soal?.sudah_selesai) return true;
    return false;
  };

  const handleJawab = async (soalId, jawaban) => {
    const soalAktif = soalList[index];
    const isBF = soalAktif?.tipe === "bf";
    const maks = isBF ? MAX_COBA_BF : MAX_COBA;
    const cobaSekarang = percobaan[soalId] || 0;

    if (cobaSekarang >= maks || (hasilJawab?.soal_id === soalId && hasilJawab?.adalah_benar)) return;

    setJawabanLokal(prev => ({ ...prev, [soalId]: jawaban }));
    setJawabanTerakhir(jawaban);
    try {
      const res = await api.post(`/kuis-komprehensif/${sessionId}/jawab`, {
        soal_id: soalId, jawaban_raw: jawaban
      });
      const percBaru = cobaSekarang + 1;
      setPercobaan(prev => ({ ...prev, [soalId]: percBaru }));
      setHasilJawab({ soal_id: soalId, adalah_benar: res.data.adalah_benar });

      // Tandai selesai di jawabanLokal agar soalDijawab terhitung benar
      // bahkan ketika hasilJawab sudah diganti soal lain
      const soalSelesaiSekarang = res.data.adalah_benar || percBaru >= maks;
      if (soalSelesaiSekarang) {
        setJawabanLokal(prev => ({ ...prev, [soalId]: "__sudah_dijawab__" }));
      }

      if (isBF && !res.data.adalah_benar) {
        fetchHintOtomatis(soalId, jawaban, true);
      }
      if (res.data.adalah_benar) {
        setHintSudahDimuat(true);
      }
    } catch {
      // jawaban tetap tersimpan lokal, percobaan tidak bertambah
    }
  };

  const fetchHintOtomatis = async (soalId, jawaban, isBF = false) => {
    if (!sessionId) return;
    setLoadingHint(true);
    try {
      const res = await api.post(`/kuis-komprehensif/${sessionId}/hint`, {
        soal_id: soalId, jawaban_siswa: jawaban || "",
      });
      setHint({ hint: res.data.hint, refleksi: res.data.refleksi || null, isKlarifikasi: true });
      setHintSudahDimuat(true);
      if (isBF) setLogiTerbuka(true);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengambil bantuan LOGI");
    } finally {
      setLoadingHint(false);
    }
  };

  const handleHint = async () => {
    if (loadingHint || !sessionId) return;
    const soalAktif = soalList[index];
    setLoadingHint(true);
    try {
      const res = await api.post(`/kuis-komprehensif/${sessionId}/hint`, {
        soal_id: soalAktif.id, jawaban_siswa: jawabanTerakhir || "",
      });
      setHint({ hint: res.data.hint, refleksi: res.data.refleksi || null, isKlarifikasi: false });
      setHintSudahDimuat(true);
    } catch (err) {
      toast.error("Gagal mengambil bantuan LOGI");
    } finally {
      setLoadingHint(false);
    }
  };

  const handleTanya = async () => {
    if (!inputTanya.trim() || loadingTanya || sisaTanya <= 0) return;
    const soalAktif = soalList[index];
    const teks = inputTanya.trim();
    setInputTanya("");
    setLoadingTanya(true);
    setPercakapan(prev => [...prev, { role: "siswa", teks }]);
    try {
      const res = await api.post(`/kuis-komprehensif/${sessionId}/logi-tanya`, {
        soal_id: soalAktif.id, pertanyaan: teks,
      });
      setPercakapan(prev => [...prev, { role: "logi", teks: res.data.balasan }]);
      setSisaTanya(res.data.sisa_tanya);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengirim pertanyaan");
      setPercakapan(prev => prev.slice(0, -1));
    } finally {
      setLoadingTanya(false);
    }
  };

  const goBackToSub = () => {
    if (materiId) {
      navigate(`/materi/${materiId}/sub/${subMateriId}`);
    } else {
      navigate(-1);
    }
  };

  const resetLogiState = () => {
    setHint(null);
    setHintSudahDimuat(false);
    setLogiTerbuka(false);
    setHasilJawab(null);
    setJawabanTerakhir(null);
    setPercakapan([]);
    setInputTanya("");
    setSisaTanya(1);
  };

  const handleSelesai = async () => {
    setSubmitting(true);
    try {
      // Hanya kirim ulang jawaban yang BELUM tersimpan di server
      for (const s of soalList) {
        const jawaban_raw = jawabanLokal[s.id];
        if (!jawaban_raw || jawaban_raw === "__sudah_dijawab__") continue;
        if (s.sudah_selesai) continue; // sudah selesai di server
        if (s.percobaan_ke > 0 && jawaban_raw === s.jawaban_terakhir) continue; // jawaban sama sudah ada
        await api.post(`/kuis-komprehensif/${sessionId}/jawab`, {
          soal_id: s.id, jawaban_raw
        }).catch(() => {});
      }
      const r = await api.post(`/kuis-komprehensif/${sessionId}/selesai`);
      setSelesai(r.data);
      setFase("selesai");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menyelesaikan kuis");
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
  const soalDijawab = soalList.filter(s => {
    // Sudah selesai dari server (saat load/resume)
    if (s.sudah_selesai) return true;
    // Sudah ditandai selesai di jawabanLokal (saat jawab di sesi ini)
    if (jawabanLokal[s.id] === "__sudah_dijawab__") return true;
    // Sudah mencapai maks percobaan (habis kesempatan)
    const maks = s.tipe === "bf" ? MAX_COBA_BF : MAX_COBA;
    if ((percobaan[s.id] || 0) >= maks) return true;
    return false;
  }).length;
  const semuaDijawab = soalList.length > 0 && soalDijawab === soalList.length;

  // ── Fase Intro ──────────────────────────────────────────────────────────────
  if (fase === "intro" && status) {
    // Jika quiz adaptif belum selesai, tampilkan halaman blocked
    if (!status.adaptive_selesai) {
      return (
        <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
          <div className="max-w-lg w-full">
            <div className="card p-8 text-center">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-4">
                <Layers size={28} className="text-slate-400" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">
                Kuis Komprehensif
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                Selesaikan <strong>Quiz Adaptif</strong> sub-materi ini terlebih dahulu sebelum mengerjakan Kuis Komprehensif.
              </p>
              <button onClick={goBackToSub} className="btn-secondary w-full">
                <ArrowLeft size={15} className="inline mr-1" /> Kembali ke Sub-materi
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-lg w-full">
          <div className="card p-8">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-cyan-100 dark:bg-cyan-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                <Layers size={28} className="text-cyan-600" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">
                Kuis Komprehensif
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Kerjakan semua soal dari Level 1 (Rendah) sampai Level 3 (Sulit) supaya kamu bisa merasakan semua tingkat kesulitan.
              </p>
            </div>

            {/* Info kuis */}
            <div className="bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-700 rounded-xl p-4 mb-6 text-sm text-cyan-800 dark:text-cyan-200 space-y-1.5">
              <p><strong>Sub-bab:</strong> {status.sub_materi_judul || "–"}</p>
              <p><strong>Soal:</strong> {status.jumlah_soal > 0 ? `${status.jumlah_soal} soal (semua level)` : "Belum ada soal"}</p>
              <p><strong>Sifat:</strong> Wajib</p>
              <p><strong>Urutan soal:</strong> Level 1 → Level 2 → Level 3</p>
            </div>

            <div className="flex gap-3">
              <button onClick={goBackToSub} className="btn-secondary flex-1">
                <ArrowLeft size={15} className="inline mr-1" /> Kembali
              </button>
              {status.jumlah_soal === 0 ? (
                <div className="flex-1 flex items-center justify-center gap-2 py-2 px-4
                  bg-slate-200 dark:bg-slate-700 text-slate-400 font-medium rounded-lg cursor-not-allowed">
                  Soal Belum Tersedia
                </div>
              ) : (
                <button onClick={mulaiSoal} disabled={loading} className="flex-1 flex items-center justify-center gap-2
                  py-2 px-4 bg-cyan-500 hover:bg-cyan-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                  <RefreshCw size={15} /> Mulai Kuis Komprehensif
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Fase Selesai ───────────────────────────────────────────────────────────
  if (fase === "selesai" && selesai) {
    const detailSalah = selesai.detail_soal?.filter(d => !d.benar) || [];
    const detailBenar = selesai.detail_soal?.filter(d => d.benar) || [];

    // Kelompokkan per level
    const perLevel = {};
    selesai.detail_soal?.forEach(d => {
      const lvl = d.level || 0;
      if (!perLevel[lvl]) perLevel[lvl] = { benar: 0, total: 0 };
      perLevel[lvl].total++;
      if (d.benar) perLevel[lvl].benar++;
    });

    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 p-4">
        <div className="max-w-lg mx-auto">
          <div className="card p-6 text-center mb-4">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 ${
              selesai.skor >= 70 ? "bg-green-100 dark:bg-green-900/40" : "bg-amber-100 dark:bg-amber-900/40"
            }`}>
              <CheckCircle size={28} className={selesai.skor >= 70 ? "text-green-500" : "text-amber-500"} />
            </div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-1">Kuis Komprehensif Selesai!</h2>
            <div className="flex items-center justify-center gap-4 my-4">
              <div className="text-center">
                <p className="text-3xl font-bold text-green-600">{selesai.benar}</p>
                <p className="text-xs text-slate-400">Benar</p>
              </div>
              <div className="text-slate-300 text-2xl font-thin">/</div>
              <div className="text-center">
                <p className="text-3xl font-bold text-slate-600 dark:text-slate-300">{selesai.total}</p>
                <p className="text-xs text-slate-400">Total</p>
              </div>
              <div className="text-slate-300 text-2xl font-thin">=</div>
              <div className="text-center">
                <p className={`text-3xl font-bold ${selesai.skor >= 70 ? "text-green-600" : "text-amber-600"}`}>{selesai.skor}%</p>
                <p className="text-xs text-slate-400">Skor</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">{selesai.pesan}</p>

            {/* Ringkasan per level */}
            {Object.keys(perLevel).length > 0 && (
              <div className="flex justify-center gap-3 mb-5">
                {Object.entries(perLevel).sort((a, b) => a[0] - b[0]).map(([lvl, d]) => (
                  <div key={lvl} className="bg-slate-50 dark:bg-slate-800 rounded-lg px-4 py-2">
                    <p className="text-xs text-slate-400">Level {lvl}</p>
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{d.benar}/{d.total}</p>
                  </div>
                ))}
              </div>
            )}

            <button onClick={goBackToSub} className="btn-primary w-full">
              Kembali ke Sub-materi
            </button>
          </div>

          {detailSalah.length > 0 && (
            <div className="card p-4 mb-3 border-red-200 dark:border-red-800">
              <p className="text-sm font-semibold text-red-700 dark:text-red-300 mb-3">
                ✗ Perlu Dipelajari Lagi ({detailSalah.length} soal)
              </p>
              <div className="space-y-2">
                {detailSalah.map((d) => (
                  <div key={d.soal_id} className="bg-red-50 dark:bg-red-900/20 rounded-lg p-3 border border-red-100 dark:border-red-800">
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{d.pertanyaan}</p>
                    {d.level && (
                      <span className="inline-block mt-1 text-[10px] bg-cyan-100 text-cyan-700 px-1.5 py-0.5 rounded-full">Level {d.level}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {detailBenar.length > 0 && (
            <div className="card p-4 border-green-200 dark:border-green-800">
              <p className="text-sm font-semibold text-green-700 dark:text-green-300 mb-3">
                ✓ Sudah Dikuasai ({detailBenar.length} soal)
              </p>
              <div className="space-y-2">
                {detailBenar.map((d) => (
                  <div key={d.soal_id} className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3 border border-green-100 dark:border-green-800">
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{d.pertanyaan}</p>
                    {d.level && (
                      <span className="inline-block mt-1 text-[10px] bg-cyan-100 text-cyan-700 px-1.5 py-0.5 rounded-full">Level {d.level}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Fase Soal ──────────────────────────────────────────────────────────────
  if (fase === "soal" && soalList.length > 0 && soalAktif) {
    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900">
        <div className="max-w-2xl mx-auto px-4 py-8 pb-24">
          {/* Header */}
          <div className="flex items-center gap-3 mb-6">
            <button onClick={goBackToSub}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
              <ArrowLeft size={18} className="text-slate-600 dark:text-slate-300" />
            </button>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-cyan-100 dark:bg-cyan-900/40 text-cyan-700 dark:text-cyan-300">
                  Kuis Komprehensif
                </span>
                <span className="text-xs text-cyan-600 dark:text-cyan-400 font-medium">Wajib</span>
                {soalAktif.level && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    Level {soalAktif.level}
                  </span>
                )}
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-1.5">
                <div className="bg-cyan-500 h-1.5 rounded-full transition-all"
                  style={{ width: `${soalList.length ? (soalDijawab / soalList.length) * 100 : 0}%` }} />
              </div>
            </div>
            <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0">
              {soalDijawab}/{soalList.length}
            </span>
          </div>

          {/* Navigasi nomor soal */}
          <div className="flex gap-2 mb-6 flex-wrap">
            {soalList.map((s, i) => (
              <button key={s.id} onClick={() => { setIndex(i); resetLogiState(); }}
                className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors ${
                  i === index ? "bg-cyan-500 text-white ring-2 ring-cyan-300"
                  : soalSudahSelesai(s.id, s.tipe) ? "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300"
                  : jawabanLokal[s.id] !== undefined ? "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300"
                  : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}>
                {i + 1}
              </button>
            ))}
          </div>

          {/* Kartu soal */}
          <div className="card p-6 mb-4 select-none" onCopy={(e)=>e.preventDefault()} onCut={(e)=>e.preventDefault()} onContextMenu={(e)=>e.preventDefault()}>
            {soalAktif.sub_materi_judul && (
              <p className="text-xs text-cyan-600 dark:text-cyan-400 font-medium mb-2 flex items-center gap-1">
                <BookOpen size={12} /> {soalAktif.sub_materi_judul}
              </p>
            )}
            <div className="flex items-center justify-between mb-4">
              <p className="text-xs text-slate-400 dark:text-slate-500">Soal {index + 1} dari {soalList.length}</p>
              <div className="flex gap-1">
                {Array.from({ length: soalAktif.tipe === "bf" ? 1 : 2 }).map((_, idx) => {
                  const cobaSoal = percobaan[soalAktif.id] || 0;
                  const benarLokal = hasilJawab?.soal_id === soalAktif.id && hasilJawab?.adalah_benar;
                  const benarServer = soalAktif.sudah_benar;
                  let warna = "bg-slate-200 dark:bg-slate-600";
                  if (idx < cobaSoal) {
                    warna = (benarLokal || benarServer) ? "bg-green-400" : "bg-red-400";
                  }
                  return <div key={idx} className={`w-2 h-2 rounded-full transition-colors ${warna}`} />;
                })}
              </div>
            </div>

            <SoalBody soal={soalAktif} />

            {!soalSudahSelesai(soalAktif.id, soalAktif.tipe) ? (
              <>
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
                  <SoalJodohUnified key={soalAktif.id} soal={soalAktif}
                    onJawab={(v) => handleJawab(soalAktif.id, v)}
                    accentColor="cyan" disabled={submitting} />
                )}
                {soalAktif.tipe === "drag_drop" && (
                  <SoalDragDrop key={soalAktif.id} soal={soalAktif}
                    onJawab={(v) => handleJawab(soalAktif.id, v)} disabled={submitting} />
                )}
              </>
            ) : null}

            {/* Feedback jawaban — dari sesi ini atau dari server (resume) */}
            {(() => {
              const lokal = hasilJawab?.soal_id === soalAktif.id;
              const dariServer = !lokal && soalAktif.percobaan_ke > 0;
              const benar = lokal ? hasilJawab.adalah_benar : (dariServer ? soalAktif.sudah_benar : null);
              if (benar === null) return null;
              return (
                <div className={`mt-4 p-3 rounded-xl flex items-start gap-3 text-sm
                  ${benar
                    ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
                    : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300"}`}>
                  {benar
                    ? <CheckCircle size={18} className="flex-shrink-0 mt-0.5" />
                    : <XCircle size={18} className="flex-shrink-0 mt-0.5" />}
                  <span>{benar ? "Jawaban benar! 🎉" : "Kurang tepat."}</span>
                </div>
              );
            })()}
          </div>

          {/* ── LOGI Floating Bubble ── */}
          {(() => {
            const cobaSoal = percobaan[soalAktif.id] || 0;
            const benarPercobaan1 = hasilJawab?.soal_id === soalAktif.id && hasilJawab?.adalah_benar && cobaSoal === 1;
            const logiVisible = (cobaSoal >= 1 || hint || loadingHint) && !benarPercobaan1;
            if (!logiVisible) return null;
            return (
            <div className="fixed bottom-6 right-4 z-50 flex flex-col items-end gap-2">
              {logiTerbuka && (
                <div className="w-80 max-h-[70vh] flex flex-col rounded-2xl shadow-2xl border border-amber-200 dark:border-amber-700 bg-white dark:bg-slate-800 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 bg-amber-50 dark:bg-amber-900/30 border-b border-amber-100 dark:border-amber-800 flex-shrink-0">
                    <div className="flex items-center gap-2">
                      <Lightbulb size={15} className="text-amber-500" />
                      <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Bantuan LOGI</span>
                    </div>
                    <button onClick={() => setLogiTerbuka(false)}
                      className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-800 text-amber-500">
                      <XCircle size={16} />
                    </button>
                  </div>
                  <div className="overflow-y-auto flex-1 p-4 space-y-3">
                    {loadingHint && !hint && (
                      <div className="flex items-center gap-2 text-sm text-amber-600">
                        <LoadingSpinner size="sm" /><span>LOGI sedang berpikir...</span>
                      </div>
                    )}
                    {!hint && !loadingHint && (percobaan[soalAktif.id] || 0) >= 1 && soalAktif.tipe !== "bf" && (
                      <button onClick={handleHint}
                        className="w-full py-2.5 flex items-center justify-center gap-2 text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-colors">
                        <Lightbulb size={15} /> Minta Bantuan LOGI
                      </button>
                    )}
                    {hint && (
                      <div className={`p-3 rounded-xl text-sm leading-relaxed ${
                        hint.isKlarifikasi
                          ? "bg-orange-50 dark:bg-orange-900/20 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-700"
                          : "bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700"
                      }`}>
                        <p className="text-xs font-semibold mb-1.5 text-amber-600 dark:text-amber-400">
                          {hint.isKlarifikasi ? "Klarifikasi" : "Petunjuk"}
                        </p>
                        {hint.hint}
                      </div>
                    )}
                    {hint?.refleksi && (
                      <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-xl text-sm">
                        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1.5">🤔 Refleksi</p>
                        <p className="text-blue-800 dark:text-blue-200 italic leading-relaxed">{hint.refleksi}</p>
                      </div>
                    )}
                    {hint && !hint.isKlarifikasi && soalAktif.tipe !== "bf" && (
                      <div className="border border-amber-200 dark:border-amber-700 rounded-xl overflow-hidden">
                        <div className="px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-100 dark:border-amber-800 flex items-center justify-between">
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Tanya LOGI</span>
                          <span className="text-xs text-amber-500/70">{sisaTanya > 0 ? `${sisaTanya}x tersisa` : "Selesai"}</span>
                        </div>
                        {percakapan.length > 0 && (
                          <div className="p-2 space-y-2 max-h-40 overflow-y-auto bg-white dark:bg-slate-800">
                            {percakapan.map((p, i) => (
                              <div key={i} className={`flex items-end gap-1.5 ${p.role === "siswa" ? "flex-row-reverse" : "flex-row"}`}>
                                {p.role === "logi" && (
                                  <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                                    <Lightbulb size={10} className="text-amber-600" />
                                  </div>
                                )}
                                <div className={`max-w-[85%] px-2.5 py-1.5 text-xs leading-relaxed rounded-2xl ${
                                  p.role === "siswa"
                                    ? "bg-primary-500 text-white rounded-br-sm"
                                    : "bg-amber-50 border border-amber-100 text-amber-900 dark:bg-amber-900/20 dark:text-amber-100 rounded-bl-sm"
                                }`}>{p.teks}</div>
                              </div>
                            ))}
                            {loadingTanya && (
                              <div className="flex items-end gap-1.5">
                                <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                                  <Lightbulb size={10} className="text-amber-600" />
                                </div>
                                <div className="px-2.5 py-1.5 bg-amber-50 border border-amber-100 rounded-2xl rounded-bl-sm">
                                  <span className="flex gap-1">
                                    {[0,150,300].map(d => <span key={d} className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-bounce" style={{animationDelay:`${d}ms`}} />)}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        {sisaTanya > 0 ? (
                          <div className="flex border-t border-amber-100 dark:border-amber-800">
                            <input type="text" className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-800 outline-none placeholder-slate-400 text-slate-800 dark:text-slate-100"
                              placeholder="Ketik pertanyaanmu..." value={inputTanya}
                              onChange={e => setInputTanya(e.target.value)}
                              onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleTanya()}
                              disabled={loadingTanya} />
                            <button onClick={handleTanya} disabled={!inputTanya.trim() || loadingTanya}
                              className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium disabled:opacity-40 transition-colors flex-shrink-0">
                              Kirim
                            </button>
                          </div>
                        ) : (
                          <p className="px-3 py-2 text-xs text-slate-400 text-center bg-slate-50 dark:bg-slate-800/50 border-t border-amber-100">
                            Pertanyaan sudah digunakan
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <button
                onClick={() => {
                  setLogiTerbuka(v => !v);
                  if (!logiTerbuka && !hint && !loadingHint && soalAktif.tipe !== "bf" && (percobaan[soalAktif.id] || 0) >= 1) {
                    handleHint();
                  }
                }}
                className={`relative w-14 h-14 rounded-full shadow-lg flex items-center justify-center transition-all duration-200 ${
                  logiTerbuka ? "bg-amber-500 hover:bg-amber-600 scale-95" : "bg-amber-400 hover:bg-amber-500 hover:scale-105"
                }`}
                title="Bantuan LOGI"
              >
                {loadingHint ? <LoadingSpinner size="sm" /> : <Lightbulb size={22} className="text-white" />}
                {!logiTerbuka && !hint && (percobaan[soalAktif.id] || 0) >= 1 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-white" />
                )}
              </button>
            </div>
          );
          })()}

          {/* Navigasi */}
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => { setIndex(Math.max(0, index - 1)); resetLogiState(); }} disabled={index === 0}
              className="btn-secondary disabled:opacity-40 dark:border-slate-600">← Sebelumnya</button>
            {semuaDijawab ? (
              <button onClick={handleSelesai} disabled={submitting}
                className="flex-1 py-2 px-4 bg-cyan-500 hover:bg-cyan-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                {submitting ? "Mengumpulkan..." : "Selesai & Kumpulkan"}
              </button>
            ) : (
              <button onClick={() => { setIndex(Math.min(soalList.length - 1, index + 1)); resetLogiState(); }}
                disabled={index === soalList.length - 1}
                className="btn-secondary disabled:opacity-40 dark:border-slate-600">Berikutnya →</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center items-center min-h-screen dark:bg-slate-900">
      <LoadingSpinner size="lg" />
    </div>
  );
}
