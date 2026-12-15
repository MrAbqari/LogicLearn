/**
 * SoalJodoh — Komponen menjodohkan yang konsisten di semua halaman.
 * - Selalu grid 2 kolom (tidak ada dropdown)
 * - Anti-copy (select-none)
 * - Warna dark mode yang benar
 * - Decode HTML entities via dangerouslySetInnerHTML
 */
import { useState } from "react";

function KolomItem({ item, side }) {
  return (
    <div
      className="flex flex-col items-center gap-1 select-none"
      style={{ userSelect: "none", WebkitUserSelect: "none" }}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {item[`${side}_gambar`] && (
        <img
          src={item[`${side}_gambar`]}
          alt=""
          className="max-h-20 max-w-full rounded-lg object-contain border border-slate-200 dark:border-slate-600 select-none"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          style={{ userSelect: "none", WebkitUserSelect: "none", pointerEvents: "none" }}
        />
      )}
      {item[side] && (
        <span
          className="text-sm font-medium text-inherit leading-snug"
          dangerouslySetInnerHTML={{ __html: item[side] }}
        />
      )}
    </div>
  );
}

export default function SoalJodoh({ soal, onJawab, disabled, accentColor = "primary" }) {
  const items = soal.pasangan_jodoh;
  const [pasangan, setPasangan] = useState({});
  const [dikonfirmasi, setDikonfirmasi] = useState(false);

  const [kananAcak] = useState(() =>
    items.map((_, i) => i).sort(() => Math.random() - 0.5)
  );

  const pilih = (idxKiri, idxKanan) => {
    if (dikonfirmasi || disabled) return;
    const baru = { ...pasangan };
    if (baru[idxKiri] === idxKanan) {
      delete baru[idxKiri];
    } else {
      Object.keys(baru).forEach((k) => { if (baru[k] === idxKanan) delete baru[k]; });
      baru[idxKiri] = idxKanan;
    }
    setPasangan(baru);

    // PreTest/PostTest: auto-submit saat semua terpasang (tidak perlu konfirmasi)
    // Quiz adaptive: perlu konfirmasi tombol
    // Kita deteksi dari prop: jika onJawab dipanggil langsung (tanpa tombol konfirmasi)
    // → caller yang menentukan kapan submit, kita hanya emit saat semua terpasang
    if (Object.keys(baru).length === items.length && !soal._butuh_konfirmasi) {
      _emitJawaban(baru);
    }
  };

  const _emitJawaban = (p) => {
    onJawab(
      JSON.stringify(
        Object.entries(p).map(([ki, ka]) => {
          const kiriTeks = items[ki]?.kiri;
          const kananTeks = items[ka]?.kanan;
          if (kiriTeks) return { kiri: kiriTeks, kanan: kananTeks || "" };
          return { idx_kiri: parseInt(ki), kanan: kananTeks || "", idx_kanan: parseInt(ka) };
        })
      )
    );
  };

  const handleKonfirmasi = () => {
    if (Object.keys(pasangan).length !== items.length) return;
    setDikonfirmasi(true);
    _emitJawaban(pasangan);
  };

  const kananTerpakai = new Set(Object.values(pasangan));
  const semuaTerpasang = Object.keys(pasangan).length === items.length;

  // Warna berdasarkan accent
  const warnaTerpasang = accentColor === "orange"
    ? "border-orange-400 bg-orange-900/30 text-orange-100"
    : "border-primary-400 bg-primary-900/30 text-primary-100";
  const warnaKosong = "border-slate-600 bg-slate-800 text-slate-200";
  const warnaTombolKanan = accentColor === "orange"
    ? "border-orange-500 bg-orange-900/20 text-orange-200"
    : "border-green-500 bg-green-900/20 text-green-200";
  const warnaTombolKosong = "border-slate-600 bg-slate-800 text-slate-200 hover:border-primary-400";
  const warnaKonfirmasi = accentColor === "orange"
    ? "bg-orange-500 hover:bg-orange-600"
    : "bg-primary-600 hover:bg-primary-700";

  return (
    <div
      className="space-y-3 select-none"
      style={{ userSelect: "none", WebkitUserSelect: "none" }}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="grid grid-cols-2 gap-3">
        {/* Kolom kiri */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-400 text-center mb-1">
            Pasangkan dengan →
          </p>
          {items.map((item, i) => (
            <div
              key={i}
              className={`px-3 py-2.5 rounded-lg border-2 text-center transition-colors cursor-default
                ${pasangan[i] !== undefined ? warnaTerpasang : warnaKosong}`}
            >
              <KolomItem item={item} side="kiri" />
              {pasangan[i] !== undefined && (
                <p
                  className="text-xs mt-1 opacity-80"
                  dangerouslySetInnerHTML={{
                    __html: "→ " + (items[pasangan[i]]?.kanan || items[pasangan[i]]?.kiri || "✓")
                  }}
                />
              )}
            </div>
          ))}
        </div>

        {/* Kolom kanan — tombol pilihan */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-400 text-center mb-1">
            Pilih pasangan
          </p>
          {kananAcak.map((idxKanan) => {
            const terpasang = kananTerpakai.has(idxKanan);
            const pasanganKiriStr = Object.entries(pasangan).find(([, v]) => v === idxKanan)?.[0];
            return (
              <button
                key={idxKanan}
                type="button"
                disabled={disabled || dikonfirmasi}
                onClick={() => {
                  const kiriKosong = items.findIndex((_, i) => pasangan[i] === undefined);
                  if (terpasang && pasanganKiriStr !== undefined) {
                    pilih(parseInt(pasanganKiriStr), idxKanan);
                  } else if (kiriKosong !== -1) {
                    pilih(kiriKosong, idxKanan);
                  }
                }}
                className={`w-full px-3 py-2.5 rounded-lg border-2 text-center transition-colors
                  ${terpasang ? warnaTombolKanan : warnaTombolKosong}
                  ${disabled || dikonfirmasi ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}
                  select-none`}
                style={{ userSelect: "none", WebkitUserSelect: "none" }}
              >
                <KolomItem item={items[idxKanan]} side="kanan" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tombol konfirmasi — hanya untuk quiz yang butuh konfirmasi eksplisit */}
      {soal._butuh_konfirmasi && !disabled && !dikonfirmasi && (
        <button
          onClick={handleKonfirmasi}
          disabled={!semuaTerpasang}
          className={`w-full py-2.5 rounded-xl text-sm font-medium text-white transition-all
            ${semuaTerpasang
              ? `${warnaKonfirmasi}`
              : "bg-slate-700 text-slate-400 cursor-not-allowed"
            }`}
        >
          {semuaTerpasang
            ? "✓ Konfirmasi Pasangan Ini"
            : `Pasangkan semua dulu (${Object.keys(pasangan).length}/${items.length})`}
        </button>
      )}
    </div>
  );
}
