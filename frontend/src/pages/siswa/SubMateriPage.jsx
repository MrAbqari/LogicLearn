import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, PlayCircle, CheckCircle, RefreshCw, Layers } from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

export default function SubMateriPage() {
  const { id, subId } = useParams();
  const navigate = useNavigate();
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sudahBaca, setSudahBaca] = useState(false);
  const [statusQuizSub, setStatusQuizSub] = useState(null);
  const [statusKomprehensif, setStatusKomprehensif] = useState(null);
  const bottomRef = useRef(null);
  const timerRef = useRef(null);

  // Fungsi reload status quiz & komprehensif — dipanggil saat navigasi kembali ke halaman ini
  const refreshStatus = useCallback(() => {
    api.get(`/quiz/status/${id}?sub_materi_id=${subId}`)
      .then(r => setStatusQuizSub(r.data))
      .catch(() => {});
    api.get(`/kuis-komprehensif/status/${subId}`)
      .then(r => setStatusKomprehensif(r.data))
      .catch(() => {});
  }, [id, subId]);

  useEffect(() => {
    setLoading(true);
    setSudahBaca(false);
    setStatusQuizSub(null);
    setStatusKomprehensif(null);

    api.get(`/materi/${id}`)
      .then((res) => {
        const found = res.data.sub_materi?.find((s) => s.id === parseInt(subId));
        setSub(found || null);
      })
      .catch(() => setSub(null))
      .finally(() => setLoading(false));

    api.get(`/materi/sub/${subId}/status-baca`)
      .then(r => { if (r.data.sudah_baca) setSudahBaca(true); })
      .catch(() => {});

    refreshStatus();
  }, [id, subId, refreshStatus]);

  // Tandai sudah baca saat scroll ke bawah ATAU timer 5 detik
  useEffect(() => {
    if (!sub) return;

    const hanyaSatuBlok = sub.konten_blok?.length <= 1;
    if (hanyaSatuBlok) {
      timerRef.current = setTimeout(() => setSudahBaca(true), 5000);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSudahBaca(true);
          if (timerRef.current) clearTimeout(timerRef.current);
        }
      },
      { threshold: 0.5 }
    );

    if (bottomRef.current) observer.observe(bottomRef.current);

    return () => {
      observer.disconnect();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [sub]);

  // Catat ke backend saat sudah baca
  useEffect(() => {
    if (sudahBaca && sub) {
      api.post(`/materi/sub/${subId}/selesai`).catch(() => {});
    }
  }, [sudahBaca, subId, sub]);

  // Refresh status saat halaman mendapat focus kembali (setelah dari quiz/komprehensif)
  useEffect(() => {
    const onFocus = () => refreshStatus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshStatus]);

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (!sub)
    return (
      <div className="text-center py-20 text-slate-500 dark:text-slate-400">
        Sub-materi tidak ditemukan
      </div>
    );

  const quizSelesai = statusQuizSub?.status === "selesai";
  const quizAktif = statusQuizSub?.status === "aktif";
  const komprehensifSelesai = statusKomprehensif?.komprehensif_selesai === true;
  const adaptifSelesai = statusKomprehensif?.adaptive_selesai === true;

  // Sub ini "benar-benar selesai" jika quiz adaptif DAN komprehensif sudah selesai
  const subSelesaiSempurna = quizSelesai && komprehensifSelesai;

  return (
    <div className="max-w-3xl mx-auto">
      <button
        onClick={() => navigate(`/materi/${id}`)}
        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 mb-6 transition-colors"
      >
        <ArrowLeft size={16} /> Kembali ke materi
      </button>

      <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-6">{sub.judul}</h1>

      {/* Render konten blok */}
      <div className="space-y-4 mb-8">
        {sub.konten_blok?.length === 0 && (
          <div className="card p-8 text-center text-slate-400">
            Belum ada konten untuk sub-materi ini
          </div>
        )}
        {sub.konten_blok?.map((blok) => (
          <div key={blok.id} className={blok.tipe === "pdf" ? "" : "card p-5"}>
            {blok.tipe === "teks" && (
              <div
                className="prose prose-slate dark:prose-invert max-w-none text-slate-700 dark:text-slate-200 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: blok.konten }}
              />
            )}
            {blok.tipe === "gambar" && blok.url && (
              <figure className="text-center">
                <img
                  src={blok.url}
                  alt={blok.keterangan || ""}
                  className="w-full rounded-xl object-contain max-h-96 mx-auto"
                />
                {blok.keterangan && (
                  <figcaption className="mt-2 text-xs text-slate-500 dark:text-slate-400 italic">
                    {blok.keterangan}
                  </figcaption>
                )}
              </figure>
            )}
            {blok.tipe === "video" && blok.url && (
              <video src={blok.url} controls className="w-full rounded-xl max-h-96" />
            )}
            {blok.tipe === "pdf" && blok.url && (
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between p-3 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2">
                    <span className="text-red-500">📄</span>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Dokumen PDF</span>
                  </div>
                  <a href={blok.url} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-primary-600 hover:underline">
                    Download ↓
                  </a>
                </div>
                <iframe
                  src={`https://docs.google.com/viewer?url=${encodeURIComponent(blok.url)}&embedded=true`}
                  className="w-full"
                  style={{ height: "600px", border: "none" }}
                  title="PDF Viewer"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Sentinel bawah untuk deteksi scroll */}
      <div ref={bottomRef} className="h-1" />

      {/* ── Kartu Quiz Adaptif ─────────────────────────────────────────────── */}
      <div className={`card p-5 transition-all ${
        quizSelesai
          ? "bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800"
          : sudahBaca
            ? "bg-primary-50 border-primary-200"
            : "bg-slate-50 dark:bg-slate-800/50 border-slate-200"
      }`}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              {quizSelesai
                ? <><CheckCircle size={16} className="text-green-500" /> Quiz Adaptif selesai</>
                : sudahBaca
                  ? <><CheckCircle size={16} className="text-green-500" /> Materi selesai dibaca</>
                  : "Sudah selesai membaca?"
              }
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {quizSelesai
                ? `Selesai di Level ${statusQuizSub?.level_akhir ?? "–"}${komprehensifSelesai ? "" : " — kerjakan Kuis Komprehensif untuk lanjut"}`
                : sudahBaca
                  ? "Kamu bisa lanjut mengerjakan quiz sub-materi ini"
                  : "Baca sampai bawah untuk melanjutkan"
              }
            </p>
          </div>
          {!quizSelesai ? (
            <button
              onClick={() => navigate(`/quiz/${id}/sub/${subId}`)}
              disabled={!sudahBaca}
              className="btn-primary flex items-center gap-2 flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {quizAktif
                ? <><RefreshCw size={16} /> Lanjutkan Quiz</>
                : <><PlayCircle size={18} /> Mulai Quiz</>
              }
            </button>
          ) : komprehensifSelesai ? (
            <button
              onClick={() => navigate(`/materi/${id}`)}
              className="btn-secondary flex-shrink-0 text-sm"
            >
              Kembali ke Materi →
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Kartu Kuis Komprehensif — wajib setelah quiz adaptif selesai ─── */}
      {quizSelesai && (
        <div className={`card p-5 mt-3 transition-all ${
          komprehensifSelesai
            ? "bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800"
            : "bg-cyan-50 dark:bg-cyan-900/10 border-cyan-300 dark:border-cyan-700"
        }`}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                {komprehensifSelesai
                  ? <><CheckCircle size={16} className="text-green-500" /> Kuis Komprehensif selesai</>
                  : <><Layers size={16} className="text-cyan-500" /> Kuis Komprehensif</>
                }
                {!komprehensifSelesai && (
                  <span className="text-xs font-normal text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 px-2 py-0.5 rounded-full">
                    Wajib
                  </span>
                )}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {komprehensifSelesai
                  ? `Skor: ${statusKomprehensif?.sesi_selesai_skor ?? "–"}% — semua level sudah dikerjakan`
                  : statusKomprehensif?.sesi_aktif_id
                    ? "Lanjutkan kuis komprehensif (semua level L1–L3)"
                    : statusKomprehensif?.jumlah_soal === 0
                      ? "Belum ada soal — hubungi guru"
                      : "Kerjakan semua soal dari Level 1 sampai Level 3"
                }
              </p>
            </div>
            {!komprehensifSelesai && (
              <button
                onClick={() => navigate(`/kuis-komprehensif/${subId}`)}
                disabled={statusKomprehensif?.jumlah_soal === 0}
                className="flex items-center gap-2 flex-shrink-0 text-sm font-medium px-4 py-2
                  bg-cyan-500 hover:bg-cyan-600 text-white rounded-xl transition-colors
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {statusKomprehensif?.sesi_aktif_id
                  ? <><RefreshCw size={16} /> Lanjutkan</>
                  : <><PlayCircle size={18} /> Mulai</>
                }
              </button>
            )}
            {komprehensifSelesai && (
              <button
                onClick={() => navigate(`/materi/${id}`)}
                className="btn-secondary flex-shrink-0 text-sm"
              >
                Kembali ke Materi →
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
