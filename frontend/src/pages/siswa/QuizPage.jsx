import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, ArrowLeft,
  Lightbulb,
  CheckCircle,
  XCircle,
  AlertCircle,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import SoalDragDrop from "../../components/quiz/SoalDragDrop";
import SoalJodohUnified from "../../components/quiz/SoalJodoh";
import SoalContent, { PilihanTeks, SoalGambar, SoalBody, PilihanWithPseudocode, SoalKodeJawaban } from "../../components/ui/SoalContent";

function SoalPG({ soal, onJawab, disabled }) {
  const [dipilih, setDipilih] = useState(null);
  return (
    <div className="space-y-3">
      {soal.pilihan.map((p) => (
        <button
          key={p.id}
          disabled={disabled}
          onClick={() => {
            setDipilih(p.id);
            onJawab(String(p.id));
          }}
          className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-all duration-150
            ${
              dipilih === p.id
                ? "border-primary-500 bg-primary-50 text-primary-700"
                : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-primary-300 hover:bg-primary-50/50 text-slate-700 dark:text-slate-200"
            }
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
        >
          <PilihanWithPseudocode pilihan={p} />
          {!p.teks && !p.gambar_url && !p.pseudocode_pilihan && (
            <span className="text-sm text-slate-400">-</span>
          )}
        </button>
      ))}
    </div>
  );
}

function SoalBF({ onJawab, disabled }) {
  const [dipilih, setDipilih] = useState(null);
  return (
    <div className="flex gap-3">
      {[
        { label: "Benar", val: "true" },
        { label: "Salah", val: "false" },
      ].map(({ label, val }) => (
        <button
          key={val}
          disabled={disabled}
          onClick={() => {
            setDipilih(val);
            onJawab(val);
          }}
          className={`flex-1 py-3 rounded-xl border-2 font-medium text-sm transition-all duration-150
            ${
              dipilih === val
                ? val === "true"
                  ? "border-green-500 bg-green-50 text-green-700"
                  : "border-red-400 bg-red-50 text-red-700"
                : "border-slate-200 bg-white dark:bg-slate-800 hover:border-slate-300 text-slate-700 dark:text-slate-200"
            }
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}
          `}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SoalIsian({ onJawab, disabled }) {
  const [jawaban, setJawaban] = useState("");
  return (
    <div className="flex gap-2">
      <input
        type="text"
        className="input flex-1"
        placeholder="Tulis jawaban kamu..."
        value={jawaban}
        disabled={disabled}
        onChange={(e) => setJawaban(e.target.value)}
        onKeyDown={(e) =>
          e.key === "Enter" && jawaban.trim() && onJawab(jawaban.trim())
        }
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

export default function QuizPage() {
  const { materiId, subMateriId } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [soalList, setSoalList] = useState([]);
  const [indexAktif, setIndexAktif] = useState(0);
  const [soalOffset, setSoalOffset] = useState(0);
  const [totalSelesaiSebelumLevel, setTotalSelesaiSebelumLevel] = useState(0); // soal selesai dari level sebelumnya
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hasil, setHasil] = useState(null);
  const [hint, setHint] = useState(null);
  const [loadingHint, setLoadingHint] = useState(false);
  const [hintSudahDimuat, setHintSudahDimuat] = useState(false); // tier 2 baru muncul setelah hint
  const [logiTerbuka, setLogiTerbuka] = useState(false);        // floating bubble LOGI
  const [quizSelesai, setQuizSelesai] = useState(null);
  const [jawabanTerakhir, setJawabanTerakhir] = useState(null);
  const [percakapan, setPercakapan] = useState([]);
  const [inputTanya, setInputTanya] = useState("");
  const [loadingTanya, setLoadingTanya] = useState(false);
  const [sisaTanya, setSisaTanya] = useState(1);
  const [prosesLevel, setProsesLevel] = useState(false); // cegah double-call saat auto selesai
  const [nomorSoal, setNomorSoal] = useState(1); // counter nomor soal global (i++)
  const [prakiraan, setPrakiraan] = useState(null); // {arah: "naik_l3"|"selesai_l2"|"turun_l1"|"selesai"}

  useEffect(() => {
    mulaiQuiz();
  }, []);

  const mulaiQuiz = async () => {
    setLoading(true);
    try {
      const payload = { materi_id: parseInt(materiId) };
      if (subMateriId) payload.sub_materi_id = parseInt(subMateriId);
      const res = await api.post("/quiz/mulai", payload);
      // Blokir jika quiz sudah selesai sebelumnya
      if (res.data.selesai) {
        setQuizSelesai(res.data);
        setLoading(false);
        return;
      }
      setSession(res.data);
      await ambilSoal(res.data.id, 0);
    } catch (err) {
      toast.error("Gagal memulai quiz");
    } finally {
      setLoading(false);
    }
  };

  const ambilSoal = async (sessionId, offset = 0, selesaiSebelumnya = 0) => {
    const res = await api.get(`/quiz/${sessionId}/soal`);
    setSoalList(res.data);
    setSoalOffset(offset);
    setTotalSelesaiSebelumLevel(selesaiSebelumnya);
    const idx = res.data.findIndex((s) => !s.sudah_selesai);
    const idxAktif = res.data.length === 0 ? 0 : (idx === -1 ? res.data.length - 1 : idx);
    setIndexAktif(idxAktif);
    // Nomor soal dihitung dari posisi soal aktif (soal selesai sebelumnya ikut terhitung),
    // bukan selalu 1 � agar resume menampilkan nomor yang benar
    setNomorSoal(offset + idxAktif + 1);
    setPrakiraan(null);
    setHasil(null);
    setHint(null);
    setHintSudahDimuat(false);
    setLogiTerbuka(false);
    setJawabanTerakhir(null);
    setPercakapan([]);
    setInputTanya("");
    setSisaTanya(1);
    setProsesLevel(false);
  };

  const handleJawabTier2 = async (soalId, jawabanRaw) => {
    if (submitting || !session) return;
    setSubmitting(true);
    try {
      await api.post(`/quiz/${session.id}/jawab`, {
        soal_id: soalId,
        jawaban_raw: jawabanRaw,
      });
      setSoalList((prev) =>
        prev.map((s) =>
          s.soal_alasan?.id === soalId
            ? { ...s, soal_alasan: { ...s.soal_alasan, sudah_dijawab: true } }
            : s
        )
      );
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengirim jawaban alasan");
    } finally {
      setSubmitting(false);
    }
  };

  const handleJawab = async (jawabanRaw) => {
    if (submitting || !session) return;
    setSubmitting(true);
    setHasil(null);
    try {
      const res = await api.post(`/quiz/${session.id}/jawab`, {
        soal_id: soalAktif.id,
        jawaban_raw: jawabanRaw,
      });
      setHasil(res.data);
      setJawabanTerakhir(jawabanRaw);

      const isBF = soalAktif.tipe === "bf";
      const maxCoba = isBF ? 1 : 2;
      const sudahSelesai = res.data.adalah_benar || res.data.percobaan_ke >= maxCoba;

      setSoalList((prev) =>
        prev.map((s) =>
          s.id === soalAktif.id
            ? {
                ...s,
                percobaan_ke: res.data.percobaan_ke,
                sudah_selesai: sudahSelesai,
                hint_tersedia: res.data.hint_tersedia,
                mode_klarifikasi: res.data.mode_klarifikasi,
              }
            : s,
        ),
      );

      // BF salah: ambil klarifikasi otomatis langsung dengan jawaban yang baru
      if (isBF && !res.data.adalah_benar) {
        handleHintDenganJawaban(soalAktif.id, jawabanRaw);
      }

      // Non-BF benar dan punya tier 2: langsung set hintSudahDimuat agar tier 2 muncul
      // TANPA fetch hint (LOGI tidak perlu muncul saat jawaban benar)
      if (!isBF && res.data.adalah_benar && soalAktif.soal_alasan) {
        setHintSudahDimuat(true);
      }

      // Preview skor untuk level 2: setelah soal terakhir selesai, hitung arah
      if (
        session &&
        session.level_sekarang === 2 &&
        indexAktif === soalList.length - 1 &&
        sudahSelesai
      ) {
        api.get(`/quiz/${session.id}/preview-skor`)
          .then(r => setPrakiraan(r.data))
          .catch(() => {});
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengirim jawaban");
    } finally {
      setSubmitting(false);
    }
  };

  const handleHintDenganJawaban = async (soalId, jawaban) => {
    setLoadingHint(true);
    try {
      const res = await api.post(`/quiz/${session.id}/hint`, {
        soal_id: soalId,
        jawaban_siswa: jawaban || "",
      });
      setHint({ hint: res.data.hint, refleksi: res.data.refleksi || null, isKlarifikasi: true });
      setHintSudahDimuat(true);
      // Auto-buka bubble HANYA untuk BF (klarifikasi wajib dibaca)
      if (soalId && soalAktif?.tipe === "bf") {
        setLogiTerbuka(true);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengambil klarifikasi LOGI");
    } finally {
      setLoadingHint(false);
    }
  };

  const handleHint = async () => {
    if (loadingHint || !session) return;
    setLoadingHint(true);
    try {
      const res = await api.post(`/quiz/${session.id}/hint`, {
        soal_id: soalAktif.id,
        jawaban_siswa: jawabanTerakhir || "",
      });
      setHint({ hint: res.data.hint, refleksi: res.data.refleksi || null, isKlarifikasi: false });
      setHintSudahDimuat(true);
    } catch (err) {
      toast.error("Gagal mengambil hint");
    } finally {
      setLoadingHint(false);
    }
  };

  const handleTanya = async () => {
    if (!inputTanya.trim() || loadingTanya || !session || sisaTanya <= 0) return;
    const teks = inputTanya.trim();
    setInputTanya("");
    setLoadingTanya(true);
    setPercakapan((prev) => [...prev, { role: "siswa", teks }]);
    try {
      const res = await api.post(`/quiz/${session.id}/logi-tanya`, {
        soal_id: soalAktif.id,
        pertanyaan: teks,
      });
      setPercakapan((prev) => [...prev, { role: "logi", teks: res.data.balasan }]);
      setSisaTanya(res.data.sisa_tanya);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengirim pertanyaan");
      setPercakapan((prev) => prev.slice(0, -1));
    } finally {
      setLoadingTanya(false);
    }
  };

  // Auto-selesai level saat semua soal dikerjakan
  const handleSelesaiLevel = async () => {
    if (prosesLevel) return;
    setProsesLevel(true);
    try {
      const res = await api.post(`/quiz/${session.id}/selesai`);
      if (res.data.selesai) {
        setQuizSelesai(res.data);
      } else {
        // Lanjut level baru � tanpa toast level
        setSession(res.data);
        const newOffset = soalOffset + soalList.length;
        const newSelesai = totalSelesaiSebelumLevel + soalList.filter(s => s.sudah_selesai).length;
        await ambilSoal(res.data.id, newOffset, newSelesai);
      }
    } catch (err) {
      toast.error("Terjadi kesalahan");
      setProsesLevel(false);
    }
  };

  const handleNextSoal = () => {
    if (indexAktif < soalList.length - 1) {
      setIndexAktif(indexAktif + 1);
      setNomorSoal(prev => prev + 1);
      setHasil(null);
      setHint(null);
      setHintSudahDimuat(false);
      setLogiTerbuka(false);
      setJawabanTerakhir(null);
      setPercakapan([]);
      setInputTanya("");
      setSisaTanya(1);
    }
  };

  const handlePrevSoal = () => {
    if (indexAktif > 0) {
      setIndexAktif(indexAktif - 1);
      setNomorSoal(prev => prev - 1);
      setHasil(null);
      setHint(null);
      setHintSudahDimuat(false);
      setLogiTerbuka(false);
      setJawabanTerakhir(null);
      setPercakapan([]);
      setInputTanya("");
      setSisaTanya(1);
    }
  };

  const soalAktif = soalList[indexAktif];
  const soalSelesai = soalList.filter((s) => {
    if (!s.sudah_selesai) return false;
    // Untuk soal two-tier: tier 2 juga harus sudah dijawab
    if (s.soal_alasan && !s.soal_alasan.sudah_dijawab) return false;
    return true;
  }).length;
  const semuaSelesai = soalList.length > 0 && soalSelesai === soalList.length;

  // Auto-selesai level ketika semua soal di level ini sudah dikerjakan
  // DIHAPUS � sekarang manual lewat tombol agar siswa bisa lihat feedback soal terakhir dulu

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (quizSelesai) {
    const hasil = quizSelesai.hasil;

    const config = {
      tuntas_l3: {
        icon: <CheckCircle size={40} className="text-green-500" />,
        bg: "bg-green-50 dark:bg-green-900/20",
        judul: "Quiz Selesai! ??",
        deskripsi: subMateriId
          ? "Kamu menguasai sub-materi ini dengan sangat baik. Sekarang kerjakan Kuis Komprehensif untuk melanjutkan."
          : "Kamu berhasil menyelesaikan semua soal. Lanjutkan ke materi berikutnya!",
        btnLabel: subMateriId ? "Kembali ke Sub-materi" : "Lanjut ke Materi",
      },
      cukup_l2: {
        icon: <CheckCircle size={40} className="text-blue-500" />,
        bg: "bg-blue-50 dark:bg-blue-900/20",
        judul: "Quiz Selesai!",
        deskripsi: subMateriId
          ? "Kamu sudah menyelesaikan quiz sub-materi ini. Sekarang kerjakan Kuis Komprehensif untuk melanjutkan."
          : "Kamu sudah menyelesaikan quiz ini. Kamu bisa melanjutkan ke materi berikutnya.",
        btnLabel: subMateriId ? "Kembali ke Sub-materi" : "Kembali ke Materi",
      },
      perlu_belajar_ulang: {
        icon: <AlertCircle size={40} className="text-amber-500" />,
        bg: "bg-amber-50 dark:bg-amber-900/20",
        judul: "Quiz Selesai",
        deskripsi: subMateriId
          ? "Kamu sudah menyelesaikan quiz sub-materi ini. Sekarang kerjakan Kuis Komprehensif untuk melanjutkan."
          : "Kamu sudah menyelesaikan quiz ini.",
        btnLabel: subMateriId ? "Kembali ke Sub-materi" : "Kembali ke Materi",
      },
    };

    const cfg = config[hasil] || config.cukup_l2;

    return (
      <div className="max-w-lg mx-auto py-12 px-4">
        <div className="card p-8 text-center">
          <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5 ${cfg.bg}`}>
            {cfg.icon}
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">{cfg.judul}</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-5 text-sm leading-relaxed">{cfg.deskripsi}</p>

          {/* Badge level akhir */}
          {quizSelesai?.level_akhir && (
            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium mb-5 ${
              quizSelesai.level_akhir === 3 ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" :
              quizSelesai.level_akhir === 2 ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" :
              "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
            }`}>
              Level {quizSelesai.level_akhir === 3 ? "3 � Sulit" : quizSelesai.level_akhir === 2 ? "2 � Sedang" : "1 � Rendah"}
            </div>
          )}

          {hasil === "perlu_belajar_ulang" && !subMateriId && (
            <div className="text-left mb-6 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl">
              <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
                Ada beberapa bagian yang perlu diperkuat. Kembali ke halaman materi untuk lanjut ke sub-materi berikutnya atau lihat rekomendasi latihan.
              </p>
            </div>
          )}

          <button
            onClick={() => subMateriId
              ? navigate(`/materi/${materiId}/sub/${subMateriId}`)
              : navigate(`/materi/${materiId}`)
            }
            className="btn-primary w-full"
          >
            {cfg.btnLabel}
          </button>
        </div>
      </div>
    );
  }

  if (!soalAktif) return null;

  return (
    <div className="max-w-2xl mx-auto pb-24">
      {/* Header � hanya tombol kembali */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => navigate(`/materi/${materiId}`)}
          className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          <ArrowLeft size={18} className="text-slate-600 dark:text-slate-300" />
        </button>
        <div className="flex-1" />
      </div>

      {/* Kartu soal */}
      <div className="card p-6 mb-4 select-none" onCopy={(e)=>e.preventDefault()} onCut={(e)=>e.preventDefault()} onContextMenu={(e)=>e.preventDefault()}>
        {/* Titik percobaan */}
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Soal {nomorSoal}
          </span>
          <div className="flex gap-1">
            {Array.from({ length: soalAktif.tipe === "bf" ? 1 : 2 }).map((_, idx) => (
              <div
                key={idx}
                className={`w-2 h-2 rounded-full transition-colors
                  ${idx < soalAktif.percobaan_ke
                    ? (soalAktif.sudah_selesai && soalAktif.percobaan_ke === 1)
                      ? "bg-green-400"
                      : "bg-red-400"
                    : "bg-slate-200 dark:bg-slate-600"
                  }`}
              />
            ))}
          </div>
        </div>

        {/* Pertanyaan */}
        <SoalBody soal={soalAktif} />

        {/* Input jawaban sesuai tipe */}
        {!soalAktif.sudah_selesai && (
          <>
            {soalAktif.tipe === "pg" && (
              <SoalPG
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                soal={soalAktif}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "bf" && (
              <SoalBF
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "isian" && (
              <SoalIsian
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "jodoh" && (
              <SoalJodohUnified
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                soal={{...soalAktif, _butuh_konfirmasi: true}}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "drag_drop" && (
              <SoalDragDrop
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                soal={soalAktif}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "kode" && (
              <SoalKodeJawaban
                key={`${soalAktif.id}-${soalAktif.percobaan_ke}`}
                nilai={jawabanTerakhir || ""}
                onChange={v => setJawabanTerakhir(v)}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "kode" && (
              <button
                className="mt-3 btn-primary w-full"
                disabled={submitting || !jawabanTerakhir?.trim()}
                onClick={() => handleJawab(jawabanTerakhir)}
              >
                Kirim Jawaban
              </button>
            )}
          </>
        )}

        {/* Feedback jawaban � hanya tampilkan benar/salah tanpa detail percobaan */}
        {hasil && (
          <div
            className={`mt-4 p-3 rounded-xl flex items-start gap-3 text-sm
            ${hasil.adalah_benar ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300" : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300"}`}
          >
            {hasil.adalah_benar ? (
              <CheckCircle size={18} className="flex-shrink-0 mt-0.5" />
            ) : (
              <XCircle size={18} className="flex-shrink-0 mt-0.5" />
            )}
            <span>{hasil.adalah_benar ? "Jawaban benar! ??" : "Kurang tepat."}</span>
          </div>
        )}

        {/* Soal sudah selesai (benar/habis percobaan) */}
        {soalAktif.sudah_selesai && !hasil && (
          <div className="mt-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-sm text-center">
            Soal ini sudah dijawab
          </div>
        )}

        {/* Soal Alasan (Tier 2) muncul jika:
            - Benar (percobaan 1 atau 2)
            - Sudah percobaan ke-2 (dengan atau tanpa buka LOGI)
            - Sudah selesai (habis percobaan)
            - Sudah dijawab sebelumnya (reload/navigasi)
            TIDAK muncul hanya karena LOGI dibuka � siswa harus jawab dulu */}
        {soalAktif.soal_alasan && (
          soalAktif.soal_alasan.sudah_dijawab ||
          soalAktif.sudah_selesai ||
          (hasil?.adalah_benar) ||
          (soalAktif.percobaan_ke >= 2) ||
          (hasil && !hasil.adalah_benar && hasil.percobaan_ke >= 2)
        ) && (
          <div className="mt-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 px-3 py-1 rounded-full whitespace-nowrap">
                ?? Soal Alasan
              </span>
              <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-4">
              <p className="text-xs text-amber-600 dark:text-amber-400 mb-3 font-medium">
                Berikan alasan mengapa kamu memilih jawaban tersebut
              </p>
              <SoalBody soal={soalAktif.soal_alasan} />
              {!soalAktif.soal_alasan.sudah_dijawab ? (
                <>
                  {soalAktif.soal_alasan.tipe === "pg" && (
                    <SoalPG
                      soal={{...soalAktif.soal_alasan, pilihan: soalAktif.soal_alasan.pilihan?.map(p => ({...p, teks: p.teks_pilihan}))}}
                      onJawab={(v) => handleJawabTier2(soalAktif.soal_alasan.id, v)}
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "isian" && (
                    <SoalIsian onJawab={(v) => handleJawabTier2(soalAktif.soal_alasan.id, v)} disabled={submitting} />
                  )}
                  {soalAktif.soal_alasan.tipe === "bf" && (
                    <SoalBF onJawab={(v) => handleJawabTier2(soalAktif.soal_alasan.id, v)} disabled={submitting} />
                  )}
                </>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">&#10003; Alasan sudah diisi</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* -- LOGI Floating Bubble ---------------------------------------------
          Muncul hanya saat hint tersedia (jawaban salah) atau sedang loading hint.
          TIDAK muncul saat jawaban benar. */}
      {(soalAktif.hint_tersedia || hasil?.hint_tersedia || hint || (loadingHint && soalAktif.tipe === "bf")) && (
        <div className="fixed bottom-6 right-4 z-50 flex flex-col items-end gap-2">

          {/* Panel bubble � tampil saat logiTerbuka */}
          {logiTerbuka && (
            <div className="w-80 max-h-[70vh] flex flex-col rounded-2xl shadow-2xl border border-amber-200 dark:border-amber-700 bg-white dark:bg-slate-800 overflow-hidden animate-in slide-in-from-bottom-2 duration-200">

              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 bg-amber-50 dark:bg-amber-900/30 border-b border-amber-100 dark:border-amber-800 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <Lightbulb size={15} className="text-amber-500" />
                  <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Bantuan LOGI</span>
                </div>
                <button
                  onClick={() => setLogiTerbuka(false)}
                  className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-800 text-amber-500 transition-colors"
                >
                  <XCircle size={16} />
                </button>
              </div>

              {/* Konten scrollable */}
              <div className="overflow-y-auto flex-1 p-4 space-y-3">

                {/* Loading state */}
                {loadingHint && !hint && (
                  <div className="flex items-center gap-2 text-sm text-amber-600">
                    <LoadingSpinner size="sm" />
                    <span>LOGI sedang berpikir...</span>
                  </div>
                )}

                {/* Tombol minta hint (non-BF, belum dimuat) */}
                {!hint && !loadingHint && (soalAktif.hint_tersedia || hasil?.hint_tersedia) && soalAktif.tipe !== "bf" && (
                  <button
                    onClick={handleHint}
                    className="w-full py-2.5 flex items-center justify-center gap-2 text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-colors"
                  >
                    <Lightbulb size={15} />
                    Minta Bantuan LOGI
                  </button>
                )}

                {/* Hint / Klarifikasi */}
                {hint && (
                  <div className={`p-3 rounded-xl text-sm leading-relaxed ${
                    hint.isKlarifikasi
                      ? "bg-orange-50 dark:bg-orange-900/20 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-700"
                      : "bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700"
                  }`}>
                    <p className={`text-xs font-semibold mb-1.5 ${hint.isKlarifikasi ? "text-orange-600 dark:text-orange-400" : "text-amber-600 dark:text-amber-400"}`}>
                      {hint.isKlarifikasi ? "Klarifikasi" : "Petunjuk"}
                    </p>
                    {hint.hint}
                  </div>
                )}

                {/* Refleksi */}
                {hint?.refleksi && (
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-xl text-sm">
                    <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1.5">?? Refleksi</p>
                    <p className="text-blue-800 dark:text-blue-200 italic leading-relaxed">{hint.refleksi}</p>
                  </div>
                )}

                {/* Chat tanya-jawab � hanya non-BF, hanya 1x */}
                {hint && !hint.isKlarifikasi && soalAktif.tipe !== "bf" && (
                  <div className="border border-amber-200 dark:border-amber-700 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-100 dark:border-amber-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Tanya LOGI</span>
                      <span className="text-xs text-amber-500/70">
                        {sisaTanya > 0 ? `${sisaTanya}x tersisa` : "Selesai"}
                      </span>
                    </div>

                    {/* Riwayat percakapan */}
                    {percakapan.length > 0 && (
                      <div className="p-2 space-y-2 max-h-40 overflow-y-auto bg-white dark:bg-slate-800">
                        {percakapan.map((p, i) => (
                          <div key={i} className={`flex items-end gap-1.5 ${p.role === "siswa" ? "flex-row-reverse" : "flex-row"}`}>
                            {p.role === "logi" && (
                              <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                                <Lightbulb size={10} className="text-amber-600" />
                              </div>
                            )}
                            <div className={`max-w-[85%] px-2.5 py-1.5 text-xs leading-relaxed rounded-2xl
                              ${p.role === "siswa"
                                ? "bg-primary-500 text-white rounded-br-sm"
                                : "bg-amber-50 border border-amber-100 text-amber-900 dark:bg-amber-900/20 dark:text-amber-100 rounded-bl-sm"
                              }`}>
                              {p.teks}
                            </div>
                          </div>
                        ))}
                        {loadingTanya && (
                          <div className="flex items-end gap-1.5">
                            <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                              <Lightbulb size={10} className="text-amber-600" />
                            </div>
                            <div className="px-2.5 py-1.5 bg-amber-50 border border-amber-100 rounded-2xl rounded-bl-sm">
                              <span className="flex gap-1">
                                {[0, 150, 300].map(d => (
                                  <span key={d} className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />
                                ))}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Input tanya */}
                    {sisaTanya > 0 ? (
                      <div className="flex border-t border-amber-100 dark:border-amber-800">
                        <input
                          type="text"
                          className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-800 outline-none placeholder-slate-400 text-slate-800 dark:text-slate-100"
                          placeholder="Ketik pertanyaanmu..."
                          value={inputTanya}
                          onChange={(e) => setInputTanya(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleTanya()}
                          disabled={loadingTanya}
                        />
                        <button
                          onClick={handleTanya}
                          disabled={!inputTanya.trim() || loadingTanya}
                          className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium disabled:opacity-40 transition-colors flex-shrink-0"
                        >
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

          {/* Tombol bubble utama */}
          <button
            onClick={() => {
              setLogiTerbuka(v => !v);
              // Auto-request hint saat buka pertama kali (non-BF, belum ada hint)
              if (!logiTerbuka && !hint && !loadingHint && soalAktif.tipe !== "bf" &&
                  (soalAktif.hint_tersedia || hasil?.hint_tersedia)) {
                handleHint();
              }
            }}
            className={`relative w-14 h-14 rounded-full shadow-lg flex items-center justify-center transition-all duration-200
              ${logiTerbuka
                ? "bg-amber-500 hover:bg-amber-600 scale-95"
                : "bg-amber-400 hover:bg-amber-500 hover:scale-105"
              }`}
            title="Bantuan LOGI"
          >
            {loadingHint ? (
              <LoadingSpinner size="sm" />
            ) : (
              <Lightbulb size={22} className="text-white" />
            )}
            {/* Badge notif: hint tersedia tapi belum dibuka */}
            {!logiTerbuka && !hint && (soalAktif.hint_tersedia || hasil?.hint_tersedia) && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-white" />
            )}
          </button>
        </div>
      )}

      {/* Tombol navigasi */}
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={handlePrevSoal}
          disabled={indexAktif === 0}
          className="btn-secondary disabled:opacity-40 dark:border-slate-600"
        >
          <ChevronLeft size={15} className="inline" /> Sebelumnya
        </button>

        {indexAktif < soalList.length - 1 ? (
          // Masih ada soal berikutnya di level ini
          <button
            onClick={handleNextSoal}
            disabled={!soalAktif?.sudah_selesai && !hasil?.adalah_benar}
            className="btn-secondary disabled:opacity-40 dark:border-slate-600 flex-1"
          >
            Berikutnya <ChevronRight size={15} className="inline" />
          </button>
        ) : (() => {
          // Soal terakhir — trigger evaluasi level
          // Level 1/3 — pasti selesai
          // Level 2 — cek prakiraan:
          //   selesai_l2 — "Selesai" (primary), naik/turun — "Berikutnya" (secondary)
          //   belum ada prakiraan — "Berikutnya" sebagai default
          const akanSelesai =
            session?.level_sekarang !== 2 ||
            prakiraan?.arah === "selesai_l2";
          const bisaKlik = soalAktif?.sudah_selesai || hasil?.adalah_benar;
          return (
            <button
              onClick={handleSelesaiLevel}
              disabled={prosesLevel || !bisaKlik}
              className={`flex-1 flex items-center justify-center gap-2 disabled:opacity-50 ${
                akanSelesai ? "btn-primary" : "btn-secondary dark:border-slate-600"
              }`}
            >
              {prosesLevel ? (
                <>
                  <LoadingSpinner size="sm" />
                  Memproses...
                </>
              ) : akanSelesai ? (
                "Selesai"
              ) : (
                <>Berikutnya <ChevronRight size={15} className="inline" /></>
              )}
            </button>
          );
        })()}
      </div>
    </div>
  );
}


