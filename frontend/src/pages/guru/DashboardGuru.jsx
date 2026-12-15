import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen, FileQuestion, Users,
  Lightbulb, Award, BarChart2, ArrowRight, TrendingUp
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

function StatCard({ label, value, icon: Icon, color, sub, onClick }) {
  return (
    <div
      onClick={onClick}
      className={`card p-5 ${onClick ? "cursor-pointer hover:shadow-md" : ""} transition-all duration-200`}
    >
      <div className="flex items-center gap-4">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${color}`}>
          <Icon size={22} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value ?? "–"}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
        {onClick && <ArrowRight size={16} className="text-slate-300" />}
      </div>
    </div>
  );
}

function DistribusiLevel({ data }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0);
  if (total === 0) return <p className="text-sm text-slate-400">Belum ada data quiz selesai</p>;

  const config = {
    1: { label: "Rendah", color: "bg-red-400" },
    2: { label: "Sedang", color: "bg-yellow-400" },
    3: { label: "Sulit", color: "bg-green-400" },
  };

  return (
    <div className="space-y-2">
      {Object.entries(config).map(([level, { label, color }]) => {
        const jumlah = data[parseInt(level)] || 0;
        const persen = total > 0 ? Math.round((jumlah / total) * 100) : 0;
        return (
          <div key={level}>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>L{level} – {label}</span>
              <span className="font-medium">{jumlah} siswa ({persen}%)</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2">
              <div
                className={`${color} h-2 rounded-full transition-all duration-500`}
                style={{ width: `${persen}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardGuru() {
  const [stats, setStats] = useState(null);
  const [statsRiset, setStatsRiset] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([
      api.get("/materi/"),
      api.get("/soal/"),
      api.get("/auth/siswa-list"),
      api.get("/laporan/statistik"),
    ])
      .then(([materi, soal, siswa, riset]) => {
        setStats({
          materi: materi.data.length,
          soal: soal.data.length,
          siswa: siswa.data.length,
        });
        setStatsRiset(riset.data);
      })
      .catch(() => {
        setStats({ materi: 0, soal: 0, siswa: 0 });
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Dashboard Guru</h1>
        <p className="text-slate-500 text-sm mt-1">Ringkasan konten dan data penelitian</p>
      </div>

      {/* Stat konten */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard
          label="Total Materi"
          value={stats?.materi}
          icon={BookOpen}
          color="bg-blue-50 text-blue-600"
          onClick={() => navigate("/guru/materi")}
        />
        <StatCard
          label="Total Soal"
          value={stats?.soal}
          icon={FileQuestion}
          color="bg-purple-50 text-purple-600"
          onClick={() => navigate("/guru/soal")}
        />
        <StatCard
          label="Total Siswa"
          value={stats?.siswa}
          icon={Users}
          color="bg-green-50 text-green-600"
          onClick={() => navigate("/guru/siswa")}
        />
      </div>

      {/* Stat penelitian */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Siswa Selesai Pre+Post"
          value={statsRiset?.siswa_selesai_pre_post}
          icon={Award}
          color="bg-indigo-50 text-indigo-600"
          sub={`dari ${stats?.siswa} siswa terdaftar`}
        />
        <StatCard
          label="Siswa Belum Selesai"
          value={
            stats?.siswa !== undefined && statsRiset?.siswa_selesai_pre_post !== undefined
              ? stats.siswa - statsRiset.siswa_selesai_pre_post
              : "–"
          }
          icon={Users}
          color="bg-rose-50 text-rose-500"
          sub="belum selesai pre+post test"
          onClick={() => navigate("/guru/laporan")}
        />
        <StatCard
          label="N-Gain Kelas"
          value={(() => {
            const ng = statsRiset?.rata_ngain_kelas;
            const delta = statsRiset?.rata_rata_peningkatan;
            if (ng !== null && ng !== undefined) return ng.toFixed(2);
            if (delta !== null && delta !== undefined)
              return delta > 0 ? `+${delta}` : String(delta);
            return "–";
          })()}
          icon={BarChart2}
          color="bg-violet-50 text-violet-600"
          sub={(() => {
            const selesai = statsRiset?.siswa_selesai_pre_post ?? 0;
            const ceiling = statsRiset?.siswa_ceiling_effect ?? 0;
            const ng = statsRiset?.rata_ngain_kelas;
            const delta = statsRiset?.rata_rata_peningkatan;
            if (selesai === 0) return "belum ada siswa selesai pre+post";
            if (ng !== null && ng !== undefined) {
              const persen = statsRiset?.persen_meningkat;
              return `${statsRiset.kategori_ngain_kelas}${persen != null ? ` · ${persen}% siswa meningkat` : ""}`;
            }
            if (ceiling > 0 && delta !== null && delta !== undefined) {
              return `Δ skor rata-rata · ceiling effect (${ceiling} siswa pre=100%)`;
            }
            if (ceiling > 0) return `${ceiling} siswa pre=100% — ceiling effect`;
            return "data belum cukup untuk dihitung";
          })()}
          onClick={() => navigate("/guru/laporan")}
        />
        <StatCard
          label="Total LOGI Digunakan"
          value={statsRiset?.total_hint_ai_digunakan}
          icon={Lightbulb}
          color="bg-amber-50 text-amber-600"
          sub="seluruh siswa"
        />
      </div>

      {/* Distribusi level quiz */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-700 flex items-center gap-2">
              <BarChart2 size={18} className="text-slate-400" />
              Distribusi Level Quiz Akhir
            </h2>
          </div>
          {statsRiset && <DistribusiLevel data={statsRiset.distribusi_level_quiz} />}
        </div>

        {/* Aksi cepat */}
        <div className="card p-5">
          <h2 className="font-semibold text-slate-700 mb-4">Aksi Cepat</h2>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => navigate("/guru/materi")}
              className="btn-primary flex items-center justify-center gap-2 text-sm"
            >
              <BookOpen size={15} /> Kelola Materi
            </button>
            <button
              onClick={() => navigate("/guru/soal")}
              className="btn-secondary flex items-center justify-center gap-2 text-sm"
            >
              <FileQuestion size={15} /> Kelola Soal
            </button>
            <button
              onClick={() => navigate("/guru/siswa")}
              className="btn-secondary flex items-center justify-center gap-2 text-sm"
            >
              <Users size={15} /> Data Siswa
            </button>
            <button
              onClick={() => navigate("/guru/laporan")}
              className="btn-secondary flex items-center justify-center gap-2 text-sm bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
            >
              <TrendingUp size={15} /> Laporan Riset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

