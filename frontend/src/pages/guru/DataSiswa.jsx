import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Users, UserPlus, X, Save, Eye, EyeOff, Shield, TrendingUp, Trash2, Crown } from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import toast from "react-hot-toast";
import useAuthStore from "../../store/authStore";

function FormTambahGuru({ onSuccess, onClose, isAdmin }) {
  const [form, setForm] = useState({ nama: "", email: "", password: "", role: "guru" });
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) {
      toast.error("Password minimal 8 karakter");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/register-guru", form);
      toast.success(`Akun ${form.role} berhasil dibuat untuk ${form.nama}`);
      onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal membuat akun");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card p-5 mb-6 border-primary-200 dark:border-primary-800">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Shield size={18} className="text-primary-600" />
          Tambah Akun Guru / Admin
        </h2>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg"
        >
          <X size={18} className="text-slate-500 dark:text-slate-400" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Lengkap *
            </label>
            <input
              className="input"
              value={form.nama}
              onChange={(e) => setForm({ ...form, nama: e.target.value })}
              placeholder="Nama guru"
              required
              minLength={2}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Email *
            </label>
            <input
              type="email"
              className="input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="email@contoh.com"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Password *
            </label>
            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                className="input pr-10"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Minimal 8 karakter"
                required
                minLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Role *
            </label>
            <select
              className="input"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="guru">Guru</option>
              {isAdmin && <option value="admin">Admin</option>}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">
            Batal
          </button>
          <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2">
            <Save size={16} />
            {loading ? "Menyimpan..." : "Buat Akun"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function DataSiswa() {
  const [tab, setTab] = useState("siswa");
  const [siswaList, setSiswaList] = useState([]);
  const [guruList, setGuruList] = useState([]);
  const [laporanData, setLaporanData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [pelanggaranMap, setPelanggaranMap] = useState({});
  const navigate = useNavigate();

  // Info user yang sedang login
  const { user: currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === "admin";

  const fetchSiswa = () => api.get("/auth/siswa-list").then((r) => setSiswaList(r.data));
  const fetchGuru = () => api.get("/auth/guru-list").then((r) => setGuruList(r.data));
  const fetchLaporan = () =>
    api.get("/laporan/siswa").then((r) => setLaporanData(r.data)).catch(() => {});

  useEffect(() => {
    Promise.all([fetchSiswa(), fetchGuru(), fetchLaporan()]).finally(() => setLoading(false));
  }, []);

  const handleSuccess = () => { setShowForm(false); fetchGuru(); };

  const handleHapusSiswa = async (siswa) => {
    if (!confirm(`Hapus akun siswa "${siswa.nama}"? Semua data progress akan ikut terhapus.`)) return;
    try {
      await api.delete(`/auth/siswa/${siswa.id}`);
      toast.success(`Akun ${siswa.nama} dihapus`);
      fetchSiswa();
      fetchLaporan();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menghapus");
    }
  };
  const handleHapusGuru = async (guru) => {
    if (!confirm(`Hapus akun ${guru.role} "${guru.nama}"? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      await api.delete(`/auth/guru/${guru.id}`);
      toast.success(`Akun ${guru.nama} dihapus`);
      fetchGuru();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal menghapus");
    }
  };

  const getRekapSiswa = (siswaId) =>
    laporanData?.data?.find((d) => d.siswa_id === siswaId);

  const progressLabel = (rekap) => {
    if (!rekap) return null;
    const r = rekap.rekap || [];
    const steps = ["pre_test_selesai", "materi_selesai", "quiz_selesai", "post_test_selesai"];
    const labels = ["Pre-test", "Materi", "Quiz", "Post-test"];
    return r.map((m) => ({
      judul: m.materi_judul,
      steps: steps.map((s, i) => ({ label: labels[i], done: m[s] })),
      pre: m.pre_test_skor,
      post: m.post_test_skor,
      ngain: m.ngain,
      kategori_ngain: m.kategori_ngain,
    }));
  };

  if (loading)
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Manajemen Pengguna</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            {siswaList.length} siswa · {guruList.length} guru/admin
          </p>
        </div>
        {tab === "guru" && isAdmin && !showForm && (
          <button onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
            <UserPlus size={16} /> Tambah Guru
          </button>
        )}
      </div>

      {showForm && tab === "guru" && isAdmin && (
        <FormTambahGuru onSuccess={handleSuccess} onClose={() => setShowForm(false)} isAdmin={isAdmin} />
      )}

      <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit mb-5">
        {[
          { key: "siswa", label: `Siswa (${siswaList.length})`, icon: Users },
          ...(isAdmin ? [{ key: "guru", label: `Guru/Admin (${guruList.length})`, icon: Shield }] : []),
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === key
                ? "bg-white dark:bg-slate-700 shadow text-slate-800 dark:text-slate-100"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Siswa */}
      {tab === "siswa" && (
        <>
          {siswaList.length === 0 ? (
            <div className="card p-12 text-center">
              <Users size={40} className="text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 dark:text-slate-400">Belum ada siswa terdaftar</p>
            </div>
          ) : (
            <div className="space-y-2">
              {siswaList.map((s, i) => {
                const rekap = getRekapSiswa(s.id);
                const progres = progressLabel(rekap);
                const isExpanded = expandedId === s.id;
                const totalMateri = progres?.length || 0;
                const selesaiAll = progres?.filter((m) => m.steps.every((x) => x.done)).length || 0;
                const adaNgain = progres?.filter((m) => m.ngain !== null && m.ngain !== undefined);

                return (
                  <div key={s.id} className="card overflow-hidden">
                    <div
                      className="p-4 flex items-center gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      onClick={() => {
                        const newId = isExpanded ? null : s.id;
                        setExpandedId(newId);
                        if (newId && !pelanggaranMap[s.id]) {
                          api.get(`/laporan/pelanggaran/siswa/${s.id}`)
                            .then(r => setPelanggaranMap(prev => ({ ...prev, [s.id]: r.data })))
                            .catch(() => {});
                        }
                      }}
                    >
                      <span className="text-sm text-slate-400 w-6 flex-shrink-0">{i + 1}</span>
                      <div className="w-9 h-9 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                        <span className="text-sm font-bold text-primary-700 dark:text-primary-300">
                          {s.nama.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{s.nama}</p>
                        <p className="text-xs text-slate-400">{s.email}</p>
                      </div>

                      <div className="hidden sm:flex items-center gap-4 flex-shrink-0">
                        {totalMateri > 0 ? (
                          <>
                            <div className="text-center">
                              <p className="text-xs text-slate-400">Selesai</p>
                              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                {selesaiAll}/{totalMateri} materi
                              </p>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-slate-300">Belum ada aktivitas</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => navigate(`/guru/laporan?siswa=${s.id}`)}
                          className="text-xs text-primary-600 hover:underline font-medium hidden sm:block px-2"
                        >
                          Laporan →
                        </button>
                        <button
                          onClick={() => handleHapusSiswa(s)}
                          className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-400 hover:text-red-600 transition-colors"
                          title="Hapus akun siswa"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <span className="text-slate-400 text-xs flex-shrink-0">
                        {isExpanded ? "▲" : "▼"}
                      </span>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-slate-100 dark:border-slate-700 px-4 pb-4 pt-3 bg-slate-50/50 dark:bg-slate-800/30">
                        {!progres || progres.length === 0 ? (
                          <p className="text-sm text-slate-400 py-2">Siswa belum memulai aktivitas apapun.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {progres.map((m, mi) => (
                              <div key={mi} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                                <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm mb-3 truncate">{m.judul}</p>
                                <div className="flex gap-1 mb-3">
                                  {m.steps.map((step) => (
                                    <div key={step.label} className="flex-1 text-center">
                                      <div className={`h-1.5 rounded-full mb-1 ${step.done ? "bg-green-400" : "bg-slate-200"}`} />
                                      <span className={`text-[10px] ${step.done ? "text-green-600" : "text-slate-400"}`}>{step.label}</span>
                                    </div>
                                  ))}
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                                  <div className="bg-orange-50 dark:bg-orange-900/20 rounded-lg py-1.5">
                                    <p className="text-slate-400">Pre-test</p>
                                    <p className="font-bold text-orange-600">{m.pre !== null ? `${m.pre}%` : "–"}</p>
                                  </div>
                                  <div className="bg-green-50 dark:bg-green-900/20 rounded-lg py-1.5">
                                    <p className="text-slate-400">Post-test</p>
                                    <p className="font-bold text-green-600">{m.post !== null ? `${m.post}%` : "–"}</p>
                                  </div>
                                  <div className={`rounded-lg py-1.5 ${
                                    m.ngain == null ? "bg-slate-50 dark:bg-slate-700/30" :
                                    m.ngain > 0.7 ? "bg-green-100 dark:bg-green-900/20" :
                                    m.ngain >= 0.3 ? "bg-blue-100 dark:bg-blue-900/20" :
                                    m.ngain > 0 ? "bg-yellow-100 dark:bg-yellow-900/20" : "bg-red-50 dark:bg-red-900/20"
                                  }`}>
                                    <p className="text-slate-400">N-Gain</p>
                                    <p className={`font-bold ${
                                      m.ngain == null ? "text-slate-300" :
                                      m.ngain > 0.7 ? "text-green-700" :
                                      m.ngain >= 0.3 ? "text-blue-700" :
                                      m.ngain > 0 ? "text-yellow-700" : "text-red-600"
                                    }`}>{m.ngain != null ? m.ngain.toFixed(2) : "–"}</p>
                                    {m.kategori_ngain && m.kategori_ngain !== "–" && (
                                      <p className="text-[10px] text-slate-400 mt-0.5">{m.kategori_ngain}</p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        {/* Pelanggaran Pre/Post Test */}
                        {pelanggaranMap[s.id] && pelanggaranMap[s.id].length > 0 && (
                          <div className="mt-3 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
                            <p className="text-xs font-semibold text-red-700 dark:text-red-300 mb-2 flex items-center gap-1">
                              ⚠️ Pelanggaran Terdeteksi
                            </p>
                            <div className="space-y-1.5">
                              {pelanggaranMap[s.id].map((p, pi) => {
                                const tipeLabel = {
                                  tab_switch: "Pindah Tab",
                                  fullscreen_exit: "Keluar Fullscreen",
                                  blur: "Blur Window",
                                };
                                return (
                                  <div key={pi} className="flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-2">
                                      <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                                        p.tipe_test === "pre_test"
                                          ? "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                                          : "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300"
                                      }`}>
                                        {p.tipe_test === "pre_test" ? "Pre-test" : "Post-test"}
                                      </span>
                                      <span className="text-slate-600 dark:text-slate-300">{p.materi_judul}</span>
                                    </div>
                                    <div className="flex gap-2">
                                      {p.pelanggaran.map((pel, peli) => (
                                        <span key={peli} className="text-red-600 dark:text-red-400">
                                          {tipeLabel[pel.tipe] || pel.tipe}: <strong>{pel.jumlah}x</strong>
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {pelanggaranMap[s.id] && pelanggaranMap[s.id].length === 0 && (
                          <p className="text-xs text-green-600 dark:text-green-400 mt-2 flex items-center gap-1">
                            ✓ Tidak ada pelanggaran terdeteksi
                          </p>
                        )}

                        <div className="mt-3 flex justify-between items-center">
                          <button
                            onClick={() => handleHapusSiswa(s)}
                            className="text-xs text-red-500 hover:underline flex items-center gap-1"
                          >
                            <Trash2 size={12} /> Hapus akun siswa ini
                          </button>
                          <button
                            onClick={() => navigate(`/guru/laporan?siswa=${s.id}`)}
                            className="text-xs text-primary-600 hover:underline font-medium flex items-center gap-1"
                          >
                            <TrendingUp size={12} /> Lihat laporan lengkap
                          </button>
                        </div>                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tab Guru/Admin */}
      {tab === "guru" && (
        <>
          {guruList.length === 0 ? (
            <div className="card p-12 text-center">
              <Shield size={40} className="text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 dark:text-slate-400">Belum ada akun guru</p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-700/50 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">#</th>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">Nama</th>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">Email</th>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">Role</th>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">Terdaftar</th>
                    {isAdmin && (
                      <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {guruList.map((g, i) => {
                    const isSelf = String(g.id) === String(currentUser?.id);
                    const isAdminRow = g.role === "admin";
                    return (
                      <tr key={g.id} className={`hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors ${isAdminRow ? "bg-red-50/30 dark:bg-red-900/10" : ""}`}>
                        <td className="px-4 py-3 text-slate-400">{i + 1}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                              isAdminRow ? "bg-red-100 dark:bg-red-900/40" : "bg-indigo-100 dark:bg-indigo-900/40"
                            }`}>
                              {isAdminRow
                                ? <Crown size={14} className="text-red-600 dark:text-red-300" />
                                : <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">{g.nama.charAt(0).toUpperCase()}</span>
                              }
                            </div>
                            <div>
                              <span className="font-medium text-slate-800 dark:text-slate-100">{g.nama}</span>
                              {isSelf && <span className="ml-2 text-xs text-slate-400">(kamu)</span>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{g.email}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                            isAdminRow
                              ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                              : "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300"
                          }`}>
                            {isAdminRow ? "👑 admin" : "guru"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                          {new Date(g.dibuat_at).toLocaleDateString("id-ID", {
                            day: "numeric", month: "short", year: "numeric",
                          })}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3">
                            {!isSelf ? (
                              <button
                                onClick={() => handleHapusGuru(g)}
                                className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-400 hover:text-red-600 transition-colors"
                                title={`Hapus akun ${g.role} ini`}
                              >
                                <Trash2 size={14} />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-300">–</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
