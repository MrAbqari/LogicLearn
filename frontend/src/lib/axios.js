import axios from "axios";
import toast from "react-hot-toast";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:8000",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;

    // 401: token expired atau tidak valid -> logout otomatis
    if (status === 401) {
      // Bedakan: user sedang login (token ada) vs belum login sama sekali
      const hadToken = !!localStorage.getItem("token");
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      if (hadToken) {
        // Beri notifikasi agar user tidak bingung kenapa tiba-tiba ke halaman login
        toast.error("Sesi habis - silakan login kembali.", {
          duration: 4000,
          id: "session-expired", // cegah duplikat toast jika banyak request gagal sekaligus
        });
        // Delay 1.5 detik agar toast sempat terbaca sebelum redirect
        setTimeout(() => {
          window.location.href = "/login";
        }, 1500);
      } else {
        window.location.href = "/login";
      }
      return Promise.reject(err);
    }

    // 429: rate limit tercapai
    if (status === 429) {
      toast.error("Terlalu banyak permintaan. Coba lagi dalam beberapa saat.");
      return Promise.reject(err);
    }

    // 403: akses ditolak (role tidak sesuai)
    if (status === 403) {
      toast.error("Akses ditolak. Kamu tidak memiliki izin untuk tindakan ini.");
      return Promise.reject(err);
    }

    return Promise.reject(err);
  },
);

export default api;
