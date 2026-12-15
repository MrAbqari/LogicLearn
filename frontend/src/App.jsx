import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Component } from "react";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";

// Error boundary untuk menampilkan error di layar saat development
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-900 p-8">
          <div className="max-w-2xl w-full bg-red-950/50 border border-red-700 rounded-2xl p-6">
            <h2 className="text-red-400 font-bold text-lg mb-3">⚠ Error Rendering</h2>
            <pre className="text-red-300 text-xs overflow-auto whitespace-pre-wrap break-all">
              {this.state.error?.message}
              {"\n\n"}
              {this.state.error?.stack}
            </pre>
            <button
              onClick={() => { this.setState({ error: null }); window.location.reload(); }}
              className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Auth
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";
import LupaPasswordPage from "./pages/auth/LupaPasswordPage";

// Siswa
import DashboardSiswa from "./pages/siswa/DashboardSiswa";
import MateriPage from "./pages/siswa/MateriPage";
import MateriDetailPage from "./pages/siswa/MateriDetailPage";
import SubMateriPage from "./pages/siswa/SubMateriPage";
import QuizPage from "./pages/siswa/QuizPage";
import PreTestPage from "./pages/siswa/PreTestPage";
import PostTestPage from "./pages/siswa/PostTestPage";
import RemedialPage from "./pages/siswa/RemedialPage";
import PenguatanPage from "./pages/siswa/PenguatanPage";
import KuisKomprehensifPage from "./pages/siswa/KuisKomprehensifPage";
import LkpdPage from "./pages/siswa/LkpdPage";

// Guru
import DashboardGuru from "./pages/guru/DashboardGuru";
import KelolaMateri from "./pages/guru/KelolaMateri";
import KelolaSOal from "./pages/guru/KelolaSOal";
import DataSiswa from "./pages/guru/DataSiswa";
import LaporanSiswa from "./pages/guru/LaporanSiswa";
import PenilaianLkpd from "./pages/guru/PenilaianLkpd";
import NotFoundPage from "./pages/NotFoundPage";

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/lupa-password" element={<LupaPasswordPage />} />
        <Route path="/" element={<Navigate to="/login" replace />} />

        <Route
          path="/pre-test/:materiId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <PreTestPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/post-test/:materiId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <PostTestPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/remedial/:materiId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <RemedialPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/penguatan/:materiId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <PenguatanPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/kuis-komprehensif/:subMateriId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <KuisKomprehensifPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/lkpd/:lkpdId"
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <LkpdPage />
            </ProtectedRoute>
          }
        />

        <Route
          element={
            <ProtectedRoute allowedRoles={["siswa"]}>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<DashboardSiswa />} />
          <Route path="/materi" element={<MateriPage />} />
          <Route path="/materi/:id" element={<MateriDetailPage />} />
          <Route path="/materi/:id/sub/:subId" element={<SubMateriPage />} />
          <Route path="/quiz/:materiId" element={<QuizPage />} />
          <Route path="/quiz/:materiId/sub/:subMateriId" element={<QuizPage />} />
        </Route>

        <Route
          element={
            <ProtectedRoute allowedRoles={["guru", "admin"]}>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/guru/dashboard" element={<DashboardGuru />} />
          <Route path="/guru/materi" element={<KelolaMateri />} />
          <Route path="/guru/soal" element={<KelolaSOal />} />
          <Route path="/guru/siswa" element={<DataSiswa />} />
          <Route path="/guru/laporan" element={<LaporanSiswa />} />
          <Route path="/guru/lkpd/:lkpdId/penilaian" element={<PenilaianLkpd />} />
        </Route>

        {/* Fallback 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
