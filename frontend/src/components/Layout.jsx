import { useState } from "react";
import { Outlet, NavLink, useNavigate } from "react-router-dom";
import useAuthStore from "../store/authStore";
import useThemeStore from "../store/themeStore";
import api from "../lib/axios";
import {
  BookOpen, LayoutDashboard, FileQuestion, LogOut,
  Users, Menu, X, Moon, Sun, TrendingUp,
} from "lucide-react";

function DarkToggle() {
  const { dark, toggleDark } = useThemeStore();
  return (
    <button
      onClick={toggleDark}
      title={dark ? "Mode terang" : "Mode gelap"}
      className="p-2 rounded-lg transition-colors
        text-slate-500 hover:text-slate-800 hover:bg-slate-100
        dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-700"
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

export default function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Tetap logout walaupun endpoint gagal
    }
    logout();
    navigate("/login");
  };

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      setSidebarOpen(false);
      setIsClosing(false);
    }, 250);
  };

  const isGuru = user?.role === "guru" || user?.role === "admin";

  const navSiswa = [
    { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { to: "/materi", icon: BookOpen, label: "Materi" },
  ];

  const navGuru = [
    { to: "/guru/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { to: "/guru/materi", icon: BookOpen, label: "Kelola Materi" },
    { to: "/guru/soal", icon: FileQuestion, label: "Kelola Soal" },
    { to: "/guru/siswa", icon: Users, label: "Data Siswa" },
    { to: "/guru/laporan", icon: TrendingUp, label: "Laporan Riset" },
  ];

  const navItems = isGuru ? navGuru : navSiswa;

  const NavItems = ({ onClose }) => (
    <>
      {navItems.map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              isActive
                ? "bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700/50 dark:hover:text-slate-100"
            }`
          }
        >
          <Icon size={18} />
          {label}
        </NavLink>
      ))}
    </>
  );

  const UserFooter = () => (
    <div className="px-4 py-4 border-t border-slate-100 dark:border-slate-700">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-8 h-8 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center">
          <span className="text-xs font-semibold text-primary-700 dark:text-primary-300">
            {user?.nama?.charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
            {user?.nama}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{user?.role}</p>
        </div>
        <DarkToggle />
      </div>
      <button
        onClick={handleLogout}
        className="flex items-center gap-2 text-sm text-slate-500 hover:text-red-600
          dark:text-slate-400 dark:hover:text-red-400 transition-colors w-full"
      >
        <LogOut size={16} />
        Keluar
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-surface dark:bg-slate-900 transition-colors duration-200 overflow-x-hidden">

      <aside className="hidden md:flex w-60 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 flex-col fixed h-full z-30 transition-colors duration-200">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
              <BookOpen size={16} className="text-white" />
            </div>
            <span className="font-semibold text-slate-800 dark:text-slate-100">LogicLearn</span>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <NavItems onClose={() => {}} />
        </nav>
        <UserFooter />
      </aside>

      <header className="md:hidden fixed top-0 left-0 right-0 h-14 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between px-4 z-40 transition-colors duration-200">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Menu size={20} className="text-slate-600 dark:text-slate-300" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-primary-600 rounded-lg flex items-center justify-center">
              <BookOpen size={14} className="text-white" />
            </div>
            <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
              LogicLearn
            </span>
          </div>
        </div>
        <DarkToggle />
      </header>

      {(sidebarOpen || isClosing) && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className={`absolute inset-0 bg-black/40 ${isClosing ? "overlay-exit" : "overlay-enter"}`}
            onClick={handleClose}
          />
          <div
            className={`relative w-72 bg-white dark:bg-slate-800 h-full flex flex-col shadow-xl transition-colors duration-200 ${isClosing ? "drawer-exit" : "drawer-enter"}`}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 bg-primary-600 rounded-lg flex items-center justify-center">
                  <BookOpen size={14} className="text-white" />
                </div>
                <span className="font-semibold text-slate-800 dark:text-slate-100">LogicLearn</span>
              </div>
              <button
                onClick={handleClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X size={18} className="text-slate-500 dark:text-slate-400" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              <NavItems onClose={handleClose} />
            </nav>
            <UserFooter />
          </div>
        </div>
      )}

      <main className="w-full md:ml-60 pt-14 md:pt-0 min-h-screen overflow-x-hidden">
        <div className="p-4 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

