import { useEffect, useRef, useCallback } from "react";
import api from "../lib/axios";

export default function useAntiCheating(sessionId, aktif = true) {
  const pelanggaranRef = useRef({
    tab_switch: 0,
    fullscreen_exit: 0,
    blur: 0,
  });

  const catat = useCallback(
    async (tipe) => {
      if (!aktif || !sessionId) return;
      pelanggaranRef.current[tipe] = (pelanggaranRef.current[tipe] || 0) + 1;
      try {
        await api.post(`/prepost/${sessionId}/pelanggaran`, { tipe });
      } catch {}
    },
    [sessionId, aktif],
  );

  // Detect tab switch / window blur
  useEffect(() => {
    if (!aktif) return;
    const handleBlur = () => catat("tab_switch");
    const handleVisibility = () => {
      if (document.hidden) catat("tab_switch");
    };
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [aktif, catat]);

  // Detect fullscreen exit
  useEffect(() => {
    if (!aktif) return;
    const handleFullscreen = () => {
      if (!document.fullscreenElement) catat("fullscreen_exit");
    };
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreen);
  }, [aktif, catat]);

  // Disable right click & copy
  useEffect(() => {
    if (!aktif) return;
    const prevent = (e) => e.preventDefault();
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("copy", prevent);
    document.addEventListener("cut", prevent);
    return () => {
      document.removeEventListener("contextmenu", prevent);
      document.removeEventListener("copy", prevent);
      document.removeEventListener("cut", prevent);
    };
  }, [aktif]);

  const masukFullscreen = useCallback(() => {
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen();
    }
  }, []);

  const keluarFullscreen = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen();
    }
  }, []);

  return {
    masukFullscreen,
    keluarFullscreen,
    pelanggaran: pelanggaranRef.current,
  };
}
