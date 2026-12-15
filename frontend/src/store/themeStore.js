import { create } from "zustand";

const getDarkFromStorage = () => {
  const saved = localStorage.getItem("darkMode");
  if (saved !== null) return saved === "true";
  // Default: ikuti preferensi sistem
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
};

const applyDark = (dark) => {
  if (dark) {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
};

// Apply segera saat module di-load (sebelum render React)
applyDark(getDarkFromStorage());

const useThemeStore = create((set) => ({
  dark: getDarkFromStorage(),

  toggleDark: () =>
    set((state) => {
      const next = !state.dark;
      localStorage.setItem("darkMode", String(next));
      applyDark(next);
      return { dark: next };
    }),

  setDark: (value) =>
    set(() => {
      localStorage.setItem("darkMode", String(value));
      applyDark(value);
      return { dark: value };
    }),
}));

export default useThemeStore;
