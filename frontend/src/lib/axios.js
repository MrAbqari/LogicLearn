import axios from "axios";
import toast from "react-hot-toast";

const api = axios.create({
  baseURL: "http://localhost:8000",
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

    // 401 — token expired atau tidak valid → logout otomatis
    if (status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
      return Promise.reject(err);
    }

    // 429 — rate limit tercapai
    if (status === 429) {
      toast.error("Terlalu banyak permintaan. Coba lagi dalam beberapa saat.");
      return Promise.reject(err);
    }

    // 403 — akses ditolak (bukan role yang tepat)
    if (status === 403) {
      toast.error("Akses ditolak. Kamu tidak memiliki izin untuk tindakan ini.");
      return Promise.reject(err);
    }

    return Promise.reject(err);
  },
);

export default api;
