import { useNavigate } from "react-router-dom";
import useAuthStore from "../store/authStore";

export default function NotFoundPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const home = user?.role === "guru" || user?.role === "admin"
    ? "/guru/dashboard"
    : user
    ? "/dashboard"
    : "/login";

  return (
    <div className="min-h-screen bg-surface dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <p className="text-8xl font-bold text-primary-200 dark:text-primary-900 mb-4">404</p>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-2">
          Halaman tidak ditemukan
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mb-8">
          Halaman yang kamu cari tidak ada atau sudah dipindahkan.
        </p>
        <button
          onClick={() => navigate(home)}
          className="btn-primary"
        >
          Kembali ke Beranda
        </button>
      </div>
    </div>
  );
}
