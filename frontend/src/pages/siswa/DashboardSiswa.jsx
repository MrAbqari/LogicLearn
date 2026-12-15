import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, ChevronRight, CheckCircle, TrendingUp, TrendingDown, Minus } from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import useAuthStore from "../../store/authStore";

function ProgressStep({ done, label }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 
        ${done ? "bg-green-400" : "bg-slate-200"}`}>
        {done && <CheckCircle size={10} className="text-white" />}
      </div>
      <span className={`text-xs ${done ? "text-green-600" : "text-slate-400"}`}>{label}</span>
    </div>
  );
}

export default function DashboardSiswa() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [materiList, setMateriList] = useState([]);
  const [progressMap, setProgressMap] = useState({});
  const [skorMap, setSkorMap] = useState({}); // {materi_id: {pre, post}}
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await api.get("/materi/");
        setMateriList(res.data);
        const progResults = await Promise.allSettled(
          res.data.map(m => api.get(`/prepost/status/${m.id}`))
        );
        const map = {};
        const skor = {};
        for (let i = 0; i < res.data.length; i++) {
          const m = res.data[i];
          if (progResults[i].status === "fulfilled") {
            map[m.id] = progResults[i].value.data;
          }
        }
        setProgressMap(map);

        // Ambil skor pre/post untuk materi yang sudah selesai keduanya
        const skorResults = await Promise.allSettled(
          res.data
            .filter(m => map[m.id]?.pre_test_selesai)
            .map(m => api.get(`/prepost/skor/${m.id}`))
        );
        res.data
          .filter(m => map[m.id]?.pre_test_selesai)
          .forEach((m, i) => {
            if (skorResults[i]?.status === "fulfilled") {
              skor[m.id] = skorResults[i].value.data;
            }
          });
        setSkorMap(skor);
      } catch {}
      setLoading(false);
    };
    fetchData();
  }, []);

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  const totalSelesai = Object.values(progressMap).filter(p => p.post_test_selesai).length;

  return (
    <div className="max-w-3xl mx-auto">
      {/* Greeting */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
          Halo, {user?.nama?.split(" ")[0]} 👋
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          {totalSelesai > 0
            ? `Kamu sudah menyelesaikan ${totalSelesai} dari ${materiList.length} materi.`
            : "Mulai belajar dengan mengerjakan pre-test terlebih dahulu."}
        </p>
      </div>

      {materiList.length === 0 ? (
        <div className="card p-12 text-center">
          <BookOpen size={40} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 dark:text-slate-400">Belum ada materi tersedia</p>
        </div>
      ) : (
        <div className="space-y-3">
          {materiList.map((materi, index) => {
            const prog = progressMap[materi.id];
            const preSelesai = prog?.pre_test_selesai || false;
            const postSelesai = prog?.post_test_selesai || false;
            const quizSelesai = prog?.quiz_selesai || false;
            const materiSelesai = prog?.materi_selesai || false;

            // Tentukan status dan reminder langkah berikutnya
            let statusLabel = "Belum dimulai";
            let statusColor = "text-slate-400";
            let reminder = null;

            if (postSelesai) {
              statusLabel = "Selesai ✓";
              statusColor = "text-green-600";
            } else if (quizSelesai) {
              statusLabel = "Menunggu post-test";
              statusColor = "text-blue-600";
              reminder = "📝 Kerjakan post-test untuk menyelesaikan materi ini";
            } else if (materiSelesai) {
              statusLabel = "Siap quiz";
              statusColor = "text-purple-600";
              reminder = "🎯 Materi sudah dibaca, kerjakan quiz sekarang!";
            } else if (preSelesai) {
              statusLabel = "Sedang belajar";
              statusColor = "text-primary-600";
              reminder = "📖 Baca dan pelajari materi terlebih dahulu";
            } else {
              reminder = "🚀 Mulai dengan mengerjakan pre-test";
            }

            return (
              <div
                key={materi.id}
                className="card p-5 hover:shadow-md transition-all duration-200 cursor-pointer group"
                onClick={() => navigate(`/materi/${materi.id}`)}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0
                    ${postSelesai ? "bg-green-100" : "bg-primary-50"}`}>
                    {postSelesai
                      ? <CheckCircle size={20} className="text-green-600" />
                      : <span className="text-primary-600 font-bold text-sm">{index + 1}</span>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-1">
                      <h2 className="font-semibold text-slate-800 dark:text-slate-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors truncate min-w-0">
                        {materi.judul}
                      </h2>
                      <span className={`text-xs flex-shrink-0 whitespace-nowrap ${statusColor}`}>{statusLabel}</span>
                    </div>
                    {/* Progress steps */}
                    <div className="flex gap-3 flex-wrap mb-1">
                      <ProgressStep done={preSelesai} label="Pre-test" />
                      <ProgressStep done={materiSelesai} label="Materi" />
                      <ProgressStep done={quizSelesai} label="Quiz" />
                      <ProgressStep done={postSelesai} label="Post-test" />
                    </div>
                    {/* Reminder langkah berikutnya */}
                    {reminder && !postSelesai && (
                      <p className="text-xs text-slate-500 mt-1">{reminder}</p>
                    )}
                    {/* Performa pre vs post — hanya tampil jika post sudah selesai */}
                    {postSelesai && skorMap[materi.id] && (
                      <div className="flex items-center gap-3 mt-2 text-xs">
                        <span className="text-slate-400">Pre: <span className="font-semibold text-slate-600 dark:text-slate-300">{skorMap[materi.id].pre ?? "–"}%</span></span>
                        <span className="text-slate-300">→</span>
                        <span className="text-slate-400">Post: <span className="font-semibold text-slate-600 dark:text-slate-300">{skorMap[materi.id].post ?? "–"}%</span></span>
                        {skorMap[materi.id].pre != null && skorMap[materi.id].post != null && (() => {
                          const delta = skorMap[materi.id].post - skorMap[materi.id].pre;
                          if (delta > 0) return <span className="text-green-600 flex items-center gap-0.5 font-semibold"><TrendingUp size={12} />+{delta}%</span>;
                          if (delta < 0) return <span className="text-red-500 flex items-center gap-0.5 font-semibold"><TrendingDown size={12} />{delta}%</span>;
                          return <span className="text-slate-400 flex items-center gap-0.5"><Minus size={12} />0%</span>;
                        })()}
                      </div>
                    )}
                  </div>
                  <ChevronRight size={18} className="text-slate-300 group-hover:text-primary-500 transition-colors flex-shrink-0" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

