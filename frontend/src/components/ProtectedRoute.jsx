import { Navigate } from "react-router-dom";
import useAuthStore from "../store/authStore";

export default function ProtectedRoute({ children, allowedRoles, role }) {
  const { token, user } = useAuthStore();

  if (!token) return <Navigate to="/login" replace />;

  // Dukungan allowedRoles array (baru) dan role string (lama, backward compat)
  const roles = allowedRoles || (role ? [role] : null);

  if (roles) {
    const boleh =
      roles.includes(user?.role) ||
      // admin selalu bisa masuk ke area guru
      (roles.includes("guru") && user?.role === "admin");

    if (!boleh) {
      // Redirect ke halaman yang sesuai role
      const home = user?.role === "guru" || user?.role === "admin"
        ? "/guru/dashboard"
        : "/dashboard";
      return <Navigate to={home} replace />;
    }
  }

  return children;
}
