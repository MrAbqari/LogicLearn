import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, Eye, EyeOff, CheckCircle } from "lucide-react";
import api from "../../lib/axios";
import toast from "react-hot-toast";

export default function LupaPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = cek email, 2 = isi password baru, 3 = selesai
  const [email, setEmail] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showKonfirmasi, setShowKonfirmasi] = useState(false);
  const [loading, setLoading] = useState(false);

  // Step 1 — verifikasi email
  const handleCekEmail = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/cek-email", { email: email.trim().toLowerCase() });
      setStep(2);
    } catch (err) {
      if (err.response?.status === 404) {
        toast.error("Email tidak ditemukan. Pastikan email yang kamu daftarkan sudah benar.");
      } else if (err.response?.status === 403) {
        toast.error("Reset password untuk akun ini tidak diizinkan.");
      } else {
        toast.error(err.response?.data?.detail || "Terjadi kesalahan, coba lagi.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Step 2 — ganti password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (passwordBaru !== konfirmasi) {
      toast.error("Password dan konfirmasi tidak cocok");
      return;
    }
    if (passwordBaru.length < 8) {
      toast.error("Password minimal 8 karakter");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/reset-password", {
        email: email.trim().toLowerCase(),
        password_baru: passwordBaru,
      });
      setStep(3);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Gagal mengubah password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="w-12 h-12 bg-primary-600 rounded-xl flex items-center justify-center mx-auto mb-3">
            <BookOpen size={24} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Lupa Password</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            {step === 1 && "Masukkan email akunmu untuk melanjutkan"}
            {step === 2 && "Buat password baru untuk akunmu"}
            {step === 3 && "Password berhasil diubah!"}
          </p>
        </div>

        <div className="card p-6">
          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center flex-1">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 transition-colors
                  ${s < step ? "bg-green-500 text-white" : s === step ? "bg-primary-600 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-400"}`}>
                  {s < step ? "✓" : s}
                </div>
                {s < 3 && <div className={`flex-1 h-0.5 mx-1 ${s < step ? "bg-green-400" : "bg-slate-200 dark:bg-slate-700"}`} />}
              </div>
            ))}
          </div>

          {/* Step 1 — Input email */}
          {step === 1 && (
            <form onSubmit={handleCekEmail} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email Akun
                </label>
                <input
                  type="email"
                  className="input"
                  placeholder="email@contoh.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">
                  Masukkan email yang kamu daftarkan di LogicLearn
                </p>
              </div>
              <button type="submit" className="btn-primary w-full" disabled={loading}>
                {loading ? "Memeriksa..." : "Lanjutkan →"}
              </button>
            </form>
          )}

          {/* Step 2 — Password baru */}
          {step === 2 && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="p-3 bg-primary-50 dark:bg-primary-900/20 rounded-xl text-sm text-primary-700 dark:text-primary-300 mb-2">
                Mengubah password untuk: <span className="font-semibold">{email}</span>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password Baru
                </label>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    className="input pr-10"
                    placeholder="Minimal 8 karakter"
                    value={passwordBaru}
                    onChange={(e) => setPasswordBaru(e.target.value)}
                    required
                    minLength={8}
                    autoFocus
                  />
                  <button type="button" onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {/* Indikator kekuatan password */}
                {passwordBaru && (
                  <div className="mt-1.5 flex gap-1">
                    {[8, 10, 14].map((len, i) => (
                      <div key={i} className={`flex-1 h-1 rounded-full transition-colors ${
                        passwordBaru.length >= len
                          ? i === 0 ? "bg-red-400" : i === 1 ? "bg-yellow-400" : "bg-green-500"
                          : "bg-slate-200 dark:bg-slate-700"
                      }`} />
                    ))}
                    <span className="text-[10px] text-slate-400 ml-1">
                      {passwordBaru.length < 8 ? "Terlalu pendek" : passwordBaru.length < 10 ? "Lemah" : passwordBaru.length < 14 ? "Cukup" : "Kuat"}
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Konfirmasi Password
                </label>
                <div className="relative">
                  <input
                    type={showKonfirmasi ? "text" : "password"}
                    className={`input pr-10 ${konfirmasi && konfirmasi !== passwordBaru ? "border-red-400 focus:border-red-500" : ""}`}
                    placeholder="Ulangi password baru"
                    value={konfirmasi}
                    onChange={(e) => setKonfirmasi(e.target.value)}
                    required
                  />
                  <button type="button" onClick={() => setShowKonfirmasi(!showKonfirmasi)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    {showKonfirmasi ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {konfirmasi && konfirmasi !== passwordBaru && (
                  <p className="text-xs text-red-500 mt-1">Password tidak cocok</p>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep(1)}
                  className="btn-secondary flex-shrink-0">
                  ← Kembali
                </button>
                <button type="submit" className="btn-primary flex-1"
                  disabled={loading || passwordBaru !== konfirmasi || passwordBaru.length < 8}>
                  {loading ? "Menyimpan..." : "Ubah Password"}
                </button>
              </div>
            </form>
          )}

          {/* Step 3 — Selesai */}
          {step === 3 && (
            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle size={32} className="text-green-500" />
              </div>
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">Password Berhasil Diubah</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Silakan login dengan password baru kamu.
                </p>
              </div>
              <button onClick={() => navigate("/login")} className="btn-primary w-full">
                Pergi ke Halaman Login
              </button>
            </div>
          )}

          {step !== 3 && (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-4">
              Ingat password?{" "}
              <Link to="/login" className="text-primary-600 dark:text-primary-400 hover:underline font-medium">
                Masuk
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
