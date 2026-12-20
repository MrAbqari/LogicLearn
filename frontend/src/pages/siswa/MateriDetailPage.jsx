import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  PlayCircle,
  BookOpen,
  ChevronRight,
  Lock,
  CheckCircle,
  ClipboardList,
  ClipboardCheck,
  Dumbbell,
  Eye,
  RefreshCw,
  Zap,
  FileText,
  Clock,
  Star,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

export default function MateriDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [materi, setMateri] = useState(null);
  const [progress, setProgress] = useState(null);
  const [analisisPenguatan, setAnalisisPenguatan] = useState(null);
  const [statusQuiz, setStatusQuiz] = useState(null);
  const [progressSubMap, setProgressSubMap] = useState({}); // {sub_id: {selesai, quiz_selesai}}
  const [komprehensifSubMap, setKomprehensifSubMap] = useState({}); // {sub_id: {komprehensif_selesai}}
  const [lkpdList, setLkpdList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subBacaUlang, setSubBacaUlang] = useState({});
  const [showLatihanInfo, setShowLatihanInfo] = useState(false);
  const [showPenguatanInfo, setShowPenguatanInfo] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const materiRes = await api.get(`/materi/${id}`);
        setMateri(materiRes.data);

        // Ambil progress per sub-materi sekaligus — satu request batch
        const subIds = materiRes.data.sub_materi?.map(s => s.id) || [];
        if (subIds.length > 0) {
          try {
            const progRes = await api.get(`/materi/${id}/progress-sub`);
            setProgressSubMap(progRes.data);
          } catch {
            // fallback kosong
          }
          // Ambil status kuis komprehensif per sub-materi secara paralel
          try {
            const kompResults = await Promise.allSettled(
              subIds.map(sid => api.get(`/kuis-komprehensif/status/${sid}`))
            );
            const kompMap = {};
            kompResults.forEach((res, idx) => {
              if (res.status === "fulfilled") {
                kompMap[subIds[idx]] = res.value.data;
              }
            });
            setKomprehensifSubMap(kompMap);
          } catch {
            // fallback kosong
          }
        }
      } catch {
        setMateri(null);
      }
      // Ambil daftar LKPD untuk materi ini
      try {
        const lkpdRes = await api.get(`/lkpd/materi/${id}`);
        setLkpdList(lkpdRes.data || []);
      } catch {
        setLkpdList([]);
      }      try {
        const progressRes = await api.get(`/prepost/status/${id}`);
        const progData = progressRes.data;
        setProgress(progData);

        // Ambil analisis penguatan/remedial jika sudah quiz selesai (dari progress atau sub-materi)
        // Cek dulu dari progress utama, atau akan di-trigger ulang setelah progressSubMap selesai
        if (progData?.quiz_selesai) {
          api.get(`/penguatan/analisis/${id}`)
            .then(r => setAnalisisPenguatan(r.data))
            .catch(() => {});
        }
      } catch {
        setProgress(null);
      }
      try {
        const statusRes = await api.get(`/quiz/status/${id}`);
        setStatusQuiz(statusRes.data);
      } catch {
        setStatusQuiz(null);
      }
      setLoading(false);
    };
    fetchData();
  }, [id]);

  // Trigger analisis penguatan/remedial saat semua sub quiz selesai
  const analisisFetchedRef = useRef(false);
  // Reset flag saat materi berubah
  useEffect(() => {
    analisisFetchedRef.current = false;
  }, [id]);
  useEffect(() => {
    if (!id || !materi) return;
    const subList = materi.sub_materi || [];
    if (subList.length === 0) return;
    const semua = subList.every(s =>
      progressSubMap[s.id]?.quiz_selesai === true &&
      komprehensifSubMap[s.id]?.komprehensif_selesai === true
    );
    if (semua && !analisisFetchedRef.current) {
      analisisFetchedRef.current = true;
      api.get(`/penguatan/analisis/${id}`)
        .then(r => setAnalisisPenguatan(r.data))
        .catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(progressSubMap), JSON.stringify(komprehensifSubMap), materi?.id]);

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (!materi)
    return (
      <div className="text-center py-20 text-slate-500 dark:text-slate-400">
        Materi tidak ditemukan
      </div>
    );

  const preTestSelesai = progress?.pre_test_selesai || false;
  const postTestSelesai = progress?.post_test_selesai || false;
  const punya_sub = materi.sub_materi?.length > 0;

  // Quiz selesai = semua sub-materi sudah quiz adaptif DAN komprehensif selesai
  const semuaSubQuizSelesai = punya_sub
    ? materi.sub_materi.every(s =>
        progressSubMap[s.id]?.quiz_selesai === true &&
        komprehensifSubMap[s.id]?.komprehensif_selesai === true
      )
    : false;
  const quizSelesai = progress?.quiz_selesai || semuaSubQuizSelesai;
  const quizAdaSessionAktif = statusQuiz?.status === "aktif";

  return (
    <div className="max-w-3xl mx-auto">
      {/* Back */}
      <button
        onClick={() => navigate("/materi")}
        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 mb-6 transition-colors"
      >
        <ArrowLeft size={16} /> Kembali ke daftar materi
      </button>

      {/* Header */}
      <div className="card p-6 mb-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-primary-50 rounded-xl flex items-center justify-center flex-shrink-0">
            <BookOpen size={22} className="text-primary-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{materi.judul}</h1>
            {materi.deskripsi && (
              <div
                className="prose prose-slate dark:prose-invert prose-sm max-w-none text-slate-500 dark:text-slate-400 mt-1"
                dangerouslySetInnerHTML={{ __html: materi.deskripsi }}
              />
            )}
          </div>
        </div>
      </div>

      {/* STEP 1: Pre-test */}
      <div
        className={`card p-5 mb-3 ${preTestSelesai ? "border-green-200" : "border-primary-200"}`}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${preTestSelesai ? "bg-green-100" : "bg-orange-50"}`}
            >
              {preTestSelesai ? (
                <CheckCircle size={20} className="text-green-600" />
              ) : (
                <ClipboardList size={20} className="text-orange-500" />
              )}
            </div>
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-100">Pre-test</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {preTestSelesai
                  ? "Sudah dikerjakan"
                  : "Wajib dikerjakan sebelum belajar"}
              </p>
            </div>
          </div>
          {!preTestSelesai && materi.terkunci !== true && (
            <button
              onClick={() => navigate(`/pre-test/${id}`)}
              className="btn-primary flex items-center gap-2 flex-shrink-0 text-sm"
            >
              Mulai Pre-test
            </button>
          )}
          {!preTestSelesai && materi.terkunci === true && (
            <Lock size={18} className="text-slate-300" />
          )}
        </div>
      </div>

      {/* STEP 2: Sub-materi & Quiz */}
      {/* STEP 2: Materi & Quiz (Unified — sub-materi + LKPD dicampur sesuai urutan) */}
      <div className="card p-5 mb-3">
        <h2 className="font-semibold text-slate-700 dark:text-slate-200 mb-3">Materi & Quiz</h2>
        {!punya_sub && lkpdList.length === 0 ? (
          /* Materi tanpa sub-materi dan tanpa LKPD */
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${!preTestSelesai ? "bg-slate-100 dark:bg-slate-700" : "bg-primary-50"}`}>
                <BookOpen size={20} className={!preTestSelesai ? "text-slate-300" : "text-primary-500"} />
              </div>
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">Materi & Quiz</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {!preTestSelesai ? "Selesaikan pre-test terlebih dahulu"
                    : quizSelesai && !quizAdaSessionAktif ? "Quiz sudah dikerjakan"
                    : quizAdaSessionAktif ? `Sedang berjalan — Level ${statusQuiz.level_sekarang}`
                    : "Pelajari materi lalu kerjakan quiz"}
                </p>
              </div>
            </div>
            {preTestSelesai && !quizSelesai && (
              <button onClick={() => navigate(`/quiz/${id}`)} className="btn-primary flex items-center gap-2 flex-shrink-0 text-sm">
                {quizAdaSessionAktif ? <><RefreshCw size={16} /> Lanjutkan Quiz</> : <><PlayCircle size={16} /> Mulai Quiz</>}
              </button>
            )}
            {!preTestSelesai && <Lock size={18} className="text-slate-300" />}
          </div>
        ) : (
          /* Unified list: sub-materi + LKPD dicampur */
          <div className="space-y-2">
            {(() => {
              // Gabungkan sub-materi dan LKPD, urutkan by urutan_global
              const subItems = (materi.sub_materi || []).map((s, i) => ({
                tipe: "sub", id: s.id, judul: s.judul,
                urutan_global: s.urutan_global ?? s.urutan * 2,
                data: s, idx_sub: i,
              }));
              const lkpdItems = lkpdList.map((l, i) => ({
                tipe: "lkpd", id: l.id, judul: l.judul,
                urutan_global: l.urutan_global ?? l.urutan * 2 + 1,
                data: l, idx_lkpd: i,
              }));
              const allItems = [...subItems, ...lkpdItems].sort((a, b) => a.urutan_global - b.urutan_global);

              // Track index sub-materi untuk locking sequential
              let subIdx = -1;
              return allItems.map((item) => {
                if (item.tipe === "sub") {
                  subIdx++;
                  const curSubIdx = subIdx;
                  const sub = item.data;
                  // Cari sub sebelumnya (hanya sesama sub-materi, bukan LKPD)
                  const subSebelumnya = curSubIdx > 0 ? materi.sub_materi[curSubIdx - 1] : null;
                  const subSebelumnyaSempurna = subSebelumnya
                    ? progressSubMap[subSebelumnya.id]?.quiz_selesai === true &&
                      komprehensifSubMap[subSebelumnya.id]?.komprehensif_selesai === true
                    : true;
                  const subBelumWaktu = sub.tersedia_mulai && new Date(sub.tersedia_mulai).getTime() > Date.now();
                  const terkunci = materi.terkunci === true || sub.terkunci === true || subBelumWaktu || !preTestSelesai || !subSebelumnyaSempurna;
                  const alasanTerkunci = materi.terkunci === true
                    ? "Materi ini dikunci oleh guru"
                    : sub.terkunci === true && !subBelumWaktu
                    ? "Materi ini dikunci oleh guru"
                    : subBelumWaktu
                    ? `Tersedia mulai ${new Date(sub.tersedia_mulai).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : !preTestSelesai
                      ? "Kerjakan pre-test terlebih dahulu"
                      : !subSebelumnyaSempurna
                        ? "Selesaikan sub-materi sebelumnya dulu"
                        : null;
                  const progSub = progressSubMap[sub.id] || {};
                  const subQuizSelesai = progSub.quiz_selesai === true;
                  const subKomprehensifSelesai = komprehensifSubMap[sub.id]?.komprehensif_selesai === true;
                  const subSelesaiSempurna = subQuizSelesai && subKomprehensifSelesai;
                  const subDibaca = progSub.selesai === true;

                  return (
                    <div key={`sub-${sub.id}`}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition-all
                        ${terkunci ? "border-slate-100 bg-slate-50 dark:bg-slate-800/30 opacity-60"
                          : "border-slate-200 hover:border-primary-300 hover:bg-primary-50/30 dark:hover:bg-primary-900/10 cursor-pointer"}`}
                      onClick={() => !terkunci && navigate(`/materi/${id}/sub/${sub.id}`)}>
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold
                        ${terkunci ? "bg-slate-200 text-slate-400"
                          : subSelesaiSempurna ? "bg-green-100 text-green-700"
                          : subQuizSelesai ? "bg-cyan-100 text-cyan-700"
                          : "bg-primary-100 text-primary-700"}`}>
                        {subSelesaiSempurna ? "✓" : curSubIdx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${terkunci ? "text-slate-400" : "text-slate-700 dark:text-slate-200"}`}>{sub.judul}</p>
                        <p className="text-xs text-slate-400">
                          {terkunci ? (alasanTerkunci || "Terkunci")
                            : subSelesaiSempurna ? "Selesai"
                            : subQuizSelesai ? "Quiz selesai — kerjakan Kuis Komprehensif"
                            : subDibaca ? "Materi sudah dibaca — kerjakan quiz"
                            : `${sub.konten_blok?.length || 0} konten`}
                        </p>
                      </div>
                      {terkunci ? <Lock size={15} className="text-slate-300" />
                        : subSelesaiSempurna ? <CheckCircle size={15} className="text-green-500" />
                        : <ChevronRight size={15} className="text-slate-400" />}
                    </div>
                  );
                } else {
                  // LKPD item
                  const lkpd = item.data;
                  const sekarang = Date.now();
                  // Cek lock manual + jadwal buka
                  const lkpdBelumWaktu = lkpd.tersedia_mulai && new Date(lkpd.tersedia_mulai).getTime() > sekarang;
                  // LKPD ke-2+ terkunci sampai LKPD sebelumnya dikumpulkan
                  const lkpdSebelumnya = lkpdList[item.idx_lkpd - 1];
                  const terkunciKarenaLkpdSebelum = lkpdSebelumnya
                    ? lkpdSebelumnya.status_siswa !== "dikumpulkan" && lkpdSebelumnya.status_siswa !== "dinilai"
                    : false;
                  // LKPD terkunci karena kunci_sub_materi_id belum selesai
                  const kunciSubId = lkpd.kunci_sub_materi_id;
                  const kunciSub = kunciSubId ? (materi.sub_materi || []).find(s => s.id === kunciSubId) : null;
                  const terkunciKarenaSubMateri = kunciSub
                    ? progressSubMap[kunciSubId]?.quiz_selesai !== true
                    : false;
                  const terkunci = materi.terkunci === true || lkpd.terkunci === true || lkpdBelumWaktu || !preTestSelesai || terkunciKarenaLkpdSebelum || terkunciKarenaSubMateri;
                  const alasanTerkunci = materi.terkunci === true
                    ? "Materi ini dikunci oleh guru"
                    : lkpd.terkunci === true && !lkpdBelumWaktu
                    ? "LKPD ini dikunci oleh guru"
                    : lkpdBelumWaktu
                    ? `Tersedia mulai ${new Date(lkpd.tersedia_mulai).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : !preTestSelesai
                    ? "Kerjakan pre-test terlebih dahulu"
                    : terkunciKarenaSubMateri
                      ? `Selesaikan sub-materi "${kunciSub?.judul || "?"}" terlebih dahulu`
                      : terkunciKarenaLkpdSebelum
                        ? "Kumpulkan LKPD sebelumnya dulu"
                        : null;

                  const statusCfg = {
                    belum:        { label: "Belum dikerjakan",    icon: null,                                        color: "text-slate-400" },
                    draft:        { label: "Draf tersimpan",      icon: <Clock size={12} className="text-amber-500" />, color: "text-amber-600" },
                    dikumpulkan:  { label: "Menunggu penilaian",  icon: <Clock size={12} className="text-blue-500" />,  color: "text-blue-600" },
                    dinilai:      { label: "Sudah dinilai",       icon: <Star size={12} className="text-green-500" />,  color: "text-green-600" },
                  }[lkpd.status_siswa] || { label: "–", icon: null, color: "text-slate-400" };

                  return (
                    <div key={`lkpd-${lkpd.id}`}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition-all
                        ${terkunci ? "border-slate-100 bg-slate-50 dark:bg-slate-800/30 opacity-60"
                          : "border-teal-100 dark:border-teal-800 hover:border-teal-300 hover:bg-teal-50/30 dark:hover:bg-teal-900/10 cursor-pointer"}`}
                      onClick={() => !terkunci && navigate(`/lkpd/${lkpd.id}`)}>
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-semibold
                        ${terkunci ? "bg-slate-200 text-slate-400"
                          : lkpd.status_siswa === "dinilai" ? "bg-green-100 text-green-700"
                          : lkpd.status_siswa === "dikumpulkan" ? "bg-blue-100 text-blue-700"
                          : lkpd.status_siswa === "draft" ? "bg-amber-100 text-amber-700"
                          : "bg-teal-100 text-teal-700"}`}>
                        {lkpd.status_siswa === "dinilai" ? "✓" : <FileText size={12} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium flex items-center gap-1.5 ${terkunci ? "text-slate-400" : "text-slate-700 dark:text-slate-200"}`}>
                          <span className="text-[10px] bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 px-1 py-0.5 rounded font-semibold">LKPD</span>
                          {lkpd.judul}
                        </p>
                        <p className={`text-xs flex items-center gap-1 ${terkunci ? "text-slate-400" : statusCfg.color}`}>
                          {alasanTerkunci
                            ? <><Lock size={12} className="text-slate-400" />{alasanTerkunci}</>
                            : <>{statusCfg.icon}{statusCfg.label}</>
                          }
                          {!terkunci && lkpd.nilai !== null && lkpd.nilai !== undefined && (
                            <span className="ml-1 font-semibold text-green-600">— Nilai: {lkpd.nilai}/100</span>
                          )}
                        </p>
                      </div>
                      {terkunci ? <Lock size={15} className="text-slate-300" />
                        : <ChevronRight size={15} className="text-slate-400" />}
                    </div>
                  );
                }
              });
            })()}
          </div>
        )}
      </div>
      {/* STEP 3: Kuis Penguatan (Wajib jika ada sub-materi lemah) */}
      {quizSelesai && analisisPenguatan?.perlu_penguatan && (
        <div className={`card p-5 mb-3 ${
          analisisPenguatan.penguatan_selesai
            ? "border-green-200 dark:border-green-800"
            : "border-orange-300 dark:border-orange-700"
        }`}>
          {/* Header — bisa di-expand */}
          <div
            className="flex items-center justify-between gap-4 cursor-pointer"
            onClick={() => !analisisPenguatan.penguatan_selesai && setShowPenguatanInfo(v => !v)}
          >
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                analisisPenguatan.penguatan_selesai
                  ? "bg-green-100 dark:bg-green-900/30"
                  : "bg-orange-100 dark:bg-orange-900/30"
              }`}>
                {analisisPenguatan.penguatan_selesai
                  ? <CheckCircle size={20} className="text-green-600" />
                  : <Zap size={20} className="text-orange-600 dark:text-orange-400" />
                }
              </div>
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  Kuis Penguatan
                  <span className="text-xs font-normal text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 px-2 py-0.5 rounded-full">
                    Wajib
                  </span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {analisisPenguatan.penguatan_selesai
                    ? "Sudah diselesaikan"
                    : analisisPenguatan.semua_l3_indikator_lemah
                      ? "Ada indikator berpikir yang perlu diperkuat — post-test terkunci"
                      : `${analisisPenguatan.sub_materi_lemah?.length || 0} sub-bab perlu diperkuat — post-test terkunci`}
                </p>
              </div>
            </div>
            {!analisisPenguatan.penguatan_selesai && (
              <ChevronRight
                size={18}
                className={`text-slate-400 transition-transform flex-shrink-0 ${showPenguatanInfo ? "rotate-90" : ""}`}
              />
            )}
          </div>

          {/* Konten expand — rekomendasi baca (hanya jika ada sub L1/L2) + tombol mulai */}
          {showPenguatanInfo && !analisisPenguatan.penguatan_selesai && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
              {/* Rekomendasi baca ulang HANYA untuk kondisi ada sub-materi L1/L2 */}
              {!analisisPenguatan.semua_l3_indikator_lemah && analisisPenguatan.sub_materi_lemah?.length > 0 && (
                <>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
                    Sub-bab berikut disarankan untuk <strong>dibaca ulang</strong> sebelum kuis penguatan:
                  </p>
                  <div className="space-y-2 mb-4">
                    {analisisPenguatan.sub_materi_lemah.map((sub) => (
                      <button
                        key={sub.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSubBacaUlang(prev => ({ ...prev, [sub.id]: true }));
                          navigate(`/materi/${id}/sub/${sub.id}`);
                        }}
                        className="w-full flex items-center gap-2 p-2.5 rounded-lg border text-left text-sm transition-colors
                          border-slate-200 dark:border-slate-600 hover:border-orange-300 dark:hover:border-orange-600
                          bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <Eye size={14} className="text-slate-400 flex-shrink-0" />
                        <span className="flex-1 truncate">{sub.judul}</span>
                        {subBacaUlang[sub.id] && (
                          <CheckCircle size={14} className="text-green-500 flex-shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Kondisi semua L3 tapi indikator lemah — tanpa rekomendasi baca */}
              {analisisPenguatan.semua_l3_indikator_lemah && (
                <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                  Kamu sudah mencapai level tertinggi di semua sub-materi, namun ada indikator berpikir yang perlu diperkuat lebih lanjut.
                </p>
              )}

              <button
                onClick={(e) => { e.stopPropagation(); navigate(`/penguatan/${id}`); }}
                className="w-full py-2.5 flex items-center justify-center gap-2 text-sm font-medium
                  bg-orange-500 hover:bg-orange-600 text-white rounded-xl transition-colors"
              >
                <Zap size={15} /> Mulai Kuis Penguatan
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 4: Latihan Tambahan (opsional) — tanpa rekomendasi baca ulang */}
      {quizSelesai && (
        <div className="card p-5 mb-3 border-violet-200 dark:border-violet-800">
          <div
            className="flex items-center justify-between gap-4 cursor-pointer"
            onClick={() => setShowLatihanInfo(!showLatihanInfo)}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-violet-50 dark:bg-violet-900/30">
                <Dumbbell size={20} className="text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Latihan Tambahan
                  <span className="ml-2 text-xs font-normal text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-900/30 px-2 py-0.5 rounded-full">opsional</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Latihan soal untuk mempersiapkan post-test
                </p>
              </div>
            </div>
            <ChevronRight
              size={18}
              className={`text-slate-400 transition-transform flex-shrink-0 ${showLatihanInfo ? "rotate-90" : ""}`}
            />
          </div>

          {showLatihanInfo && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                Kerjakan soal-soal latihan untuk memperkuat pemahaman sebelum post-test.
              </p>
              <button
                onClick={(e) => { e.stopPropagation(); navigate(`/remedial/${id}`); }}
                className="w-full py-2.5 flex items-center justify-center gap-2 text-sm font-medium
                  bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition-colors"
              >
                <Dumbbell size={15} /> Mulai Latihan Tambahan
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 5: Post-test */}
      {(() => {
        const penguatanBlokir = analisisPenguatan?.perlu_penguatan && !analisisPenguatan?.penguatan_selesai;
        const bisaPostTest = quizSelesai && preTestSelesai && !penguatanBlokir;
        return (
          <div className={`card p-5 ${!bisaPostTest ? "opacity-60" : ""}`}>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0
                  ${postTestSelesai ? "bg-green-100" : "bg-green-50"}`}>
                  {postTestSelesai
                    ? <CheckCircle size={20} className="text-green-600" />
                    : <ClipboardCheck size={20} className={bisaPostTest ? "text-green-500" : "text-slate-300"} />
                  }
                </div>
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">Post-test</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {postTestSelesai
                      ? "Sudah dikerjakan"
                      : penguatanBlokir
                        ? "Selesaikan Kuis Penguatan terlebih dahulu"
                        : !quizSelesai || !preTestSelesai
                          ? "Selesaikan materi & quiz terlebih dahulu"
                          : "Uji pemahaman setelah belajar"}
                  </p>
                </div>
              </div>
              {bisaPostTest && !postTestSelesai && (
                <button
                  onClick={() => navigate(`/post-test/${id}`)}
                  className="btn-primary flex items-center gap-2 flex-shrink-0 text-sm"
                >
                  Mulai Post-test
                </button>
              )}
              {!bisaPostTest && !postTestSelesai && (
                <Lock size={18} className="text-slate-300" />
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

