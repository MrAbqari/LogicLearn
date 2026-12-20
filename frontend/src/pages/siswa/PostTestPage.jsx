import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ClipboardCheck, CheckCircle, AlertTriangle, ChevronLeft, ChevronRight, X, Clock } from "lucide-react"; // ChevronLeft ChevronRight added
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import useAntiCheating from "../../hooks/useAntiCheating";
import SoalDragDrop from "../../components/quiz/SoalDragDrop";
import SoalJodohUnified from "../../components/quiz/SoalJodoh";
import SoalContent, { PilihanTeks, SoalGambar, SoalBody, PilihanWithPseudocode, SoalKodeJawaban } from "../../components/ui/SoalContent";

function SoalPG({ soal, onJawab, disabled, dipilihId }) {
  return (
    <div className="space-y-2">
      {soal.pilihan.map((p) => (
        <button
          key={p.id}
          disabled={disabled}
          onClick={() => onJawab(String(p.id))}
          className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-all text-sm font-medium
            ${
              String(dipilihId) === String(p.id)
                ? "border-primary-500 bg-primary-50 text-primary-700"
                : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-primary-300 text-slate-700 dark:text-slate-200"
            }
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
        >
          <PilihanWithPseudocode pilihan={p} />
        </button>
      ))}
    </div>
  );
}

function SoalBF({ onJawab, disabled, dipilih }) {
  return (
    <div className="flex gap-3">
      {[
        { label: "Benar", val: "true" },
        { label: "Salah", val: "false" },
      ].map(({ label, val }) => (
        <button
          key={val}
          disabled={disabled}
          onClick={() => onJawab(val)}
          className={`flex-1 py-3 rounded-xl border-2 font-medium text-sm transition-all
            ${
              dipilih === val
                ? val === "true"
                  ? "border-green-500 bg-green-50 text-green-700"
                  : "border-red-400 bg-red-50 text-red-700"
                : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            }
            ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SoalIsian({ onJawab, disabled, nilai }) {
  const [jawaban, setJawaban] = useState(nilai || "");
  useEffect(() => {
    setJawaban(nilai || "");
  }, [nilai]);
  return (
    <div className="flex gap-2">
      <input
        type="text"
        className="input flex-1"
        placeholder="Tulis jawaban kamu..."
        value={jawaban}
        disabled={disabled}
        onChange={(e) => {
          setJawaban(e.target.value);
          onJawab(e.target.value);
        }}
      />
    </div>
  );
}

export default function PostTestPage() {
  const navigate = useNavigate();
  const { materiId } = useParams();
  const [sessionId, setSessionId] = useState(null);
  const [soalList, setSoalList] = useState([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [jawabanLokal, setJawabanLokal] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [selesai, setSelesai] = useState(null);
  const [started, setStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60 * 60);
  const [peringatan, setPeringatan] = useState(0);
  const [showPeringatan, setShowPeringatan] = useState(false);

  const { masukFullscreen, keluarFullscreen } = useAntiCheating(
    sessionId,
    started && !selesai,
  );

  // Timer
  useEffect(() => {
    if (!started || selesai) return;
    if (timeLeft <= 0) {
      handleSelesai();
      return;
    }
    const timer = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [started, timeLeft, selesai]);

  // Detect tab switch
  useEffect(() => {
    if (!started || selesai) return;
    const handleBlur = () => {
      setPeringatan((prev) => prev + 1);
      setShowPeringatan(true);
      setTimeout(() => setShowPeringatan(false), 4000);
    };
    window.addEventListener("blur", handleBlur);
    return () => window.removeEventListener("blur", handleBlur);
  }, [started, selesai]);

  const formatTime = (detik) => {
    const m = Math.floor(detik / 60)
      .toString()
      .padStart(2, "0");
    const s = (detik % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const mulai = async () => {
    setLoading(true);
    try {
      const res = await api.post(`/prepost/mulai/post_test/${materiId}`);
      setSessionId(res.data.session_id);
      const soal = await api.get(`/prepost/${res.data.session_id}/soal`);
      setSoalList(soal.data);
      setStarted(true);
      masukFullscreen();
    } catch (err) {
      toast.error(
        err.response?.status === 404
          ? "Belum ada soal post-test untuk materi ini"
          : err.response?.data?.detail || "Gagal memulai post-test",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleJawab = (jawabanRaw) => {
    setJawabanLokal((prev) => ({
      ...prev,
      [soalList[index].id]: jawabanRaw,
    }));
  };

  const handleSelesai = async () => {
    setSubmitting(true);
    try {
      // Kirim semua jawaban
      for (const [soal_id, jawaban_raw] of Object.entries(jawabanLokal)) {
        await api.post(`/prepost/${sessionId}/jawab`, {
          soal_id: parseInt(soal_id),
          jawaban_raw,
        });
      }
      const res = await api.post(`/prepost/${sessionId}/selesai`);
      setSelesai(res.data);
      keluarFullscreen();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengumpulkan jawaban");
    } finally {
      setSubmitting(false);
    }
  };

  const soalAktif = soalList[index];
  const soalDijawab = soalList.filter((s) => {
    if (jawabanLokal[s.id] === undefined) return false;
    if (s.soal_alasan && jawabanLokal[s.soal_alasan.id] === undefined) return false;
    return true;
  }).length;
  const semuaDijawab = soalList.length > 0 && soalDijawab === soalList.length;

  if (loading)
    return (
      <div className="flex justify-center items-center min-h-screen">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (selesai)
    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-lg w-full card p-8">
          {/* Header */}
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={32} className="text-green-500" />
            </div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-1">
              Post-test Selesai!
            </h2>
            <p className="text-sm text-slate-500">Berikut hasil lengkap pengerjaanmu</p>
          </div>

          {/* Skor utama */}
          <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 mb-5 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Nilai</p>
            <div className="text-5xl font-bold text-green-600 dark:text-green-400 mb-3">
              {selesai.skor}
            </div>
            <div className="flex justify-center gap-6 text-sm">
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">{selesai.benar}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Benar</p>
              </div>
              <div className="w-px bg-slate-300 dark:bg-slate-600" />
              <div className="text-center">
                <p className="text-2xl font-bold text-red-500 dark:text-red-400">{selesai.salah ?? (selesai.total - selesai.benar)}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Salah</p>
              </div>
              <div className="w-px bg-slate-300 dark:bg-slate-600" />
              <div className="text-center">
                <p className="text-2xl font-bold text-slate-800 dark:text-white">{selesai.total}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Soal</p>
              </div>
            </div>
          </div>

          {/* Detail nomor soal */}
          {selesai.detail_soal && selesai.detail_soal.length > 0 && (
            <div className="space-y-3 mb-5">
              {/* Nomor benar */}
              {selesai.nomor_benar?.length > 0 && (
                <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4">
                  <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-2 flex items-center gap-1.5">
                    <span className="w-4 h-4 bg-green-500 text-white rounded-full flex items-center justify-center text-[10px]"><CheckCircle size={10} /></span>
                    Soal Benar ({selesai.nomor_benar.length} soal)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selesai.nomor_benar.map(n => (
                      <span key={n} className="w-8 h-8 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 rounded-lg text-xs font-bold flex items-center justify-center border border-green-200 dark:border-green-700">
                        {n}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Nomor setengah (tier2 salah) */}
              {selesai.nomor_setengah?.length > 0 && (
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                    <span className="w-4 h-4 bg-amber-400 text-white rounded-full flex items-center justify-center text-[10px]">~</span>
                    Jawaban Benar, Alasan Kurang ({selesai.nomor_setengah.length} soal)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selesai.nomor_setengah.map(n => (
                      <span key={n} className="w-8 h-8 bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-bold flex items-center justify-center border border-amber-200 dark:border-amber-700">
                        {n}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Nomor salah */}
              {selesai.nomor_salah?.length > 0 && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4">
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-2 flex items-center gap-1.5">
                    <span className="w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center text-[10px]"><X size={10} /></span>
                    Soal Salah / Tidak Dijawab ({selesai.nomor_salah.length} soal)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selesai.nomor_salah.map(n => (
                      <span key={n} className="w-8 h-8 bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 rounded-lg text-xs font-bold flex items-center justify-center border border-red-200 dark:border-red-700">
                        {n}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pelanggaran */}
          {peringatan > 0 && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 rounded-xl text-red-600 text-sm flex items-center gap-2">
              <AlertTriangle size={14} />
              {peringatan}x perpindahan tab tercatat
            </div>
          )}

          <p className="text-sm text-slate-500 mb-5 text-center">
            Terima kasih sudah menyelesaikan semua materi!
          </p>
          <button
            onClick={() => navigate(`/materi/${materiId}`)}
            className="btn-primary w-full"
          >
            Kembali ke Materi
          </button>
        </div>
      </div>
    );

  if (!started)
    return (
      <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full card p-8 text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <ClipboardCheck size={32} className="text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Post-test</h2>
          <p className="text-slate-500 mb-6 text-sm leading-relaxed">
            Selamat! Kamu sudah menyelesaikan semua materi. Kerjakan post-test
            untuk mengukur pemahamanmu.
          </p>
          <ul className="text-left text-sm text-slate-600 dark:text-slate-300 space-y-2 mb-6 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4">
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full flex-shrink-0" />
              Post-test hanya dikerjakan sekali
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full flex-shrink-0" />
              Waktu pengerjaan 60 menit
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-orange-500 rounded-full flex-shrink-0" />
              Berpindah tab akan dicatat sebagai pelanggaran
            </li>
          </ul>
          <button onClick={mulai} className="btn-primary w-full">
            Mulai Post-test
          </button>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-surface dark:bg-slate-900">
      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Banner peringatan */}
        {showPeringatan && (
          <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl flex items-center gap-3">
            <AlertTriangle size={18} className="text-red-500 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-700">
                Peringatan! Jangan berpindah tab
              </p>
              <p className="text-xs text-red-500">
                Pelanggaran ke-{peringatan} telah dicatat
              </p>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Post-test
            </span>
            <div className="flex items-center gap-3">
              {peringatan > 0 && (
                <div className="flex items-center gap-1 text-xs text-red-500 font-medium">
                  <AlertTriangle size={12} />
                  {peringatan}x pelanggaran
                </div>
              )}
              <div
                className={`text-sm font-mono font-semibold px-3 py-1 rounded-full
                ${timeLeft <= 300 ? "bg-red-100 text-red-600 animate-pulse" : "bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200"}`}
              >
                <Clock size={13} className="inline mr-1" />{formatTime(timeLeft)}
              </div>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {soalDijawab}/{soalList.length}
              </span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2">
            <div
              className="bg-green-500 h-2 rounded-full transition-all duration-500"
              style={{
                width: `${soalList.length ? (soalDijawab / soalList.length) * 100 : 0}%`,
              }}
            />
          </div>
        </div>

        {/* Navigasi nomor soal */}
        <div className="flex gap-2 mb-6 flex-wrap">
          {soalList.map((s, i) => {
            const tier1Done = jawabanLokal[s.id] !== undefined;
            const tier2Done = !s.soal_alasan || jawabanLokal[s.soal_alasan.id] !== undefined;
            const fullyDone = tier1Done && tier2Done;
            const partiallyDone = tier1Done && !tier2Done;
            return (
              <button
                key={s.id}
                onClick={() => setIndex(i)}
                className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors
                  ${
                    i === index
                      ? "bg-primary-600 text-white ring-2 ring-primary-300"
                      : fullyDone
                        ? "bg-green-100 text-green-700 hover:bg-green-200"
                        : partiallyDone
                          ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                          : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600"
                  }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>

        {/* Kartu soal */}
        {soalAktif && (
          <div className="card p-6 mb-4 select-none" onCopy={(e)=>e.preventDefault()} onCut={(e)=>e.preventDefault()} onContextMenu={(e)=>e.preventDefault()}>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
              Soal {index + 1} dari {soalList.length}
            </p>
            <SoalBody soal={soalAktif} />
            {soalAktif.tipe === "pg" && (
              <SoalPG
                key={soalAktif.id}
                soal={soalAktif}
                onJawab={handleJawab}
                dipilihId={jawabanLokal[soalAktif.id]}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "bf" && (
              <SoalBF
                key={soalAktif.id}
                onJawab={handleJawab}
                dipilih={jawabanLokal[soalAktif.id]}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "isian" && (
              <SoalIsian
                key={soalAktif.id}
                onJawab={handleJawab}
                nilai={jawabanLokal[soalAktif.id] || ""}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "jodoh" && (
              <SoalJodohUnified
                key={soalAktif.id}
                soal={soalAktif}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {soalAktif.tipe === "drag_drop" && (
              <SoalDragDrop
                key={soalAktif.id}
                soal={soalAktif}
                onJawab={handleJawab}
                disabled={submitting}
              />
            )}
            {jawabanLokal[soalAktif.id] !== undefined && (
              <p className="text-xs text-green-600 dark:text-green-400 mt-3 flex items-center gap-1">
                ✓ Sudah dijawab — kamu masih bisa mengganti jawaban
              </p>
            )}

            {/* Tier 2: Soal Alasan */}
            {soalAktif.soal_alasan && jawabanLokal[soalAktif.id] !== undefined && (
              <div className="mt-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 px-3 py-1 rounded-full whitespace-nowrap">
                    📝 Soal Alasan
                  </span>
                  <div className="flex-1 h-px bg-amber-200 dark:bg-amber-700" />
                </div>
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl p-4">
                  <p className="text-xs text-amber-600 dark:text-amber-400 mb-3 font-medium">
                    Berikan alasan mengapa kamu memilih jawaban tersebut
                  </p>
                  {soalAktif.soal_alasan.gambar_url && (
                    <SoalGambar src={soalAktif.soal_alasan.gambar_url} className="mb-4 max-h-48 object-contain w-full" />
                  )}
                  <SoalContent teks={soalAktif.soal_alasan.pertanyaan} className="font-medium text-base mb-4 text-slate-800 dark:text-slate-100" />
                  {soalAktif.soal_alasan.tipe === "pg" && (
                    <SoalPG
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      soal={soalAktif.soal_alasan}
                      onJawab={(val) =>
                        setJawabanLokal((prev) => ({
                          ...prev,
                          [soalAktif.soal_alasan.id]: val,
                        }))
                      }
                      dipilihId={jawabanLokal[soalAktif.soal_alasan.id]}
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "bf" && (
                    <SoalBF
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      onJawab={(val) =>
                        setJawabanLokal((prev) => ({
                          ...prev,
                          [soalAktif.soal_alasan.id]: val,
                        }))
                      }
                      dipilih={jawabanLokal[soalAktif.soal_alasan.id]}
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "isian" && (
                    <SoalIsian
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      onJawab={(val) =>
                        setJawabanLokal((prev) => ({
                          ...prev,
                          [soalAktif.soal_alasan.id]: val,
                        }))
                      }
                      nilai={jawabanLokal[soalAktif.soal_alasan.id] || ""}
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "jodoh" && (
                    <SoalJodohUnified
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      soal={soalAktif.soal_alasan}
                      onJawab={(val) =>
                        setJawabanLokal((prev) => ({
                          ...prev,
                          [soalAktif.soal_alasan.id]: val,
                        }))
                      }
                      disabled={submitting}
                    />
                  )}
                  {soalAktif.soal_alasan.tipe === "drag_drop" && (
                    <SoalDragDrop
                      key={`alasan-${soalAktif.soal_alasan.id}`}
                      soal={soalAktif.soal_alasan}
                      onJawab={(val) =>
                        setJawabanLokal((prev) => ({
                          ...prev,
                          [soalAktif.soal_alasan.id]: val,
                        }))
                      }
                      disabled={submitting}
                    />
                  )}
                  {jawabanLokal[soalAktif.soal_alasan.id] !== undefined && (
                    <p className="text-xs text-amber-700 mt-3 flex items-center gap-1 font-medium">
                      ✓ Alasan sudah diisi
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigasi */}
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setIndex(Math.max(0, index - 1))}
            disabled={index === 0}
            className="btn-secondary disabled:opacity-40 dark:border-slate-600"
          >
            <ChevronLeft size={15} className="inline" /> Sebelumnya
          </button>
          {semuaDijawab ? (
            <button onClick={handleSelesai} className="btn-primary flex-1">
              Selesai & Kumpulkan
            </button>
          ) : (
            <button
              onClick={() => setIndex(Math.min(soalList.length - 1, index + 1))}
              disabled={index === soalList.length - 1}
              className="btn-secondary disabled:opacity-40 dark:border-slate-600"
            >
              Berikutnya <ChevronRight size={15} className="inline" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}



