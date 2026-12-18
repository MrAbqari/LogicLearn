import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, ChevronRight, Lock } from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

export default function MateriPage() {
  const [materiList, setMateriList] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get("/materi/")
      .then((res) => setMateriList(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Materi Belajar</h1>
        <p className="text-slate-500 text-sm mt-1">
          Pilih materi untuk mulai belajar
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
            const belumWaktu = materi.tersedia_mulai && new Date(materi.tersedia_mulai).getTime() > Date.now();
            const dikunci = materi.terkunci === true || belumWaktu;
            const alasanDikunci = belumWaktu
              ? `Tersedia mulai ${new Date(materi.tersedia_mulai).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
              : "Dikunci oleh guru";
            return (
            <div
              key={materi.id}
              className={`card p-5 transition-all duration-200 group
                ${dikunci
                  ? "opacity-70 cursor-not-allowed"
                  : "hover:shadow-md cursor-pointer"}`}
              onClick={() => !dikunci && navigate(`/materi/${materi.id}`)}
            >
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${dikunci ? "bg-slate-100 dark:bg-slate-700" : "bg-primary-50"}`}>
                  {dikunci ? (
                    <Lock size={18} className="text-slate-400" />
                  ) : (
                    <span className="text-primary-600 font-bold text-sm">
                      {index + 1}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className={`font-semibold ${dikunci
                    ? "text-slate-500 dark:text-slate-400"
                    : "text-slate-800 dark:text-slate-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors"}`}>
                    {materi.judul}
                  </h2>
                  {materi.deskripsi && (
                    <div
                      className="prose prose-slate dark:prose-invert prose-sm max-w-none text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2"
                      dangerouslySetInnerHTML={{ __html: materi.deskripsi }}
                    />
                  )}
                </div>
                {dikunci && (
                  <span className="text-xs font-medium text-slate-400 bg-slate-100 dark:bg-slate-700 px-2.5 py-1 rounded-full flex-shrink-0 text-center">
                    🔒 {alasanDikunci}
                  </span>
                )}
                {!dikunci && (
                  <ChevronRight
                    size={18}
                    className="text-slate-400 group-hover:text-primary-500 transition-colors flex-shrink-0"
                  />
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

