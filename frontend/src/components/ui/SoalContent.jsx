/**
 * SoalContent — render pertanyaan soal sebagai HTML (dari rich editor).
 * - Menampilkan formatting: bold, italic, underline, list, alignment
 * - Auto-konversi notasi LaTeX simbol umum → karakter Unicode
 * - Anti-copy: user-select none + mencegah context menu + onCopy/onCut handler
 *   + CSS ::selection override (teks tidak terhighlight meski dipaksa select)
 *   + Gambar tidak bisa di-drag (draggable=false, pointer-events on drag blocked)
 * - Backward compatible: jika konten bukan HTML (tidak ada tag), tampilkan plain text
 *
 * PENTING: AI (LOGI) membaca soal dari BACKEND (teks dikirim ke OpenAI/Groq),
 * bukan dari DOM — proteksi ini tidak mempengaruhi kemampuan AI sama sekali.
 */

import { useRef, useEffect } from "react";

// Peta konversi LaTeX → Unicode untuk simbol yang umum dipakai di soal
const LATEX_MAP = [
  // Panah
  [/\$\\rightarrow\$/g,  "→"],
  [/\$\\leftarrow\$/g,   "←"],
  [/\$\\Rightarrow\$/g,  "⇒"],
  [/\$\\Leftarrow\$/g,   "⇐"],
  [/\$\\leftrightarrow\$/g, "↔"],
  [/\$\\uparrow\$/g,     "↑"],
  [/\$\\downarrow\$/g,   "↓"],
  // Matematika umum
  [/\$\\times\$/g,       "×"],
  [/\$\\div\$/g,         "÷"],
  [/\$\\pm\$/g,          "±"],
  [/\$\\neq\$/g,         "≠"],
  [/\$\\leq\$/g,         "≤"],
  [/\$\\geq\$/g,         "≥"],
  [/\$\\approx\$/g,      "≈"],
  [/\$\\infty\$/g,       "∞"],
  [/\$\\sqrt\$/g,        "√"],
  [/\$\\pi\$/g,          "π"],
  [/\$\\alpha\$/g,       "α"],
  [/\$\\beta\$/g,        "β"],
  [/\$\\gamma\$/g,       "γ"],
  [/\$\\delta\$/g,       "δ"],
  [/\$\\mu\$/g,          "μ"],
  [/\$\\sigma\$/g,       "σ"],
  [/\$\\sum\$/g,         "∑"],
  [/\$\\degree\$/g,      "°"],
  // Logika
  [/\$\\land\$/g,        "∧"],
  [/\$\\lor\$/g,         "∨"],
  [/\$\\neg\$/g,         "¬"],
  [/\$\\forall\$/g,      "∀"],
  [/\$\\exists\$/g,      "∃"],
  // Himpunan
  [/\$\\in\$/g,          "∈"],
  [/\$\\notin\$/g,       "∉"],
  [/\$\\subset\$/g,      "⊂"],
  [/\$\\supset\$/g,      "⊃"],
  [/\$\\cup\$/g,         "∪"],
  [/\$\\cap\$/g,         "∩"],
  [/\$\\emptyset\$/g,    "∅"],
  // Karakter yang kadang datang sebagai HTML entities (versi escape yang salah)
  [/&rarr;/g, "→"], [/&larr;/g, "←"], [/&harr;/g, "↔"],
  [/&le;/g, "≤"], [/&ge;/g, "≥"], [/&ne;/g, "≠"],
  [/&times;/g, "×"], [/&divide;/g, "÷"], [/&plusmn;/g, "±"],
  [/&deg;/g, "°"], [/&infin;/g, "∞"], [/&pi;/g, "π"],
  [/&alpha;/g, "α"], [/&beta;/g, "β"], [/&gamma;/g, "γ"],
  [/&delta;/g, "δ"], [/&#x2192;/g, "→"], [/&#x2190;/g, "←"],
  [/&#8594;/g, "→"], [/&#8592;/g, "←"], [/&#8804;/g, "≤"],
  [/&#8805;/g, "≥"],
  // Karakter replacement char yang muncul saat encoding rusak
  [/\uFFFD/g, ""],
];

function konversiLatex(teks) {
  if (!teks) return teks;
  let hasil = teks;
  for (const [pola, ganti] of LATEX_MAP) {
    hasil = hasil.replace(pola, ganti);
  }
  return hasil;
}

// Decode HTML entities (mis: &rarr; &#8594;) menjadi karakter Unicode asli.
// Entity markup (&lt; &gt; &amp; &quot;) dilindungi placeholder agar tidak
// merusak struktur HTML saat hasilnya di-render ulang lewat innerHTML.
const _MARKUP_ENTITIES = [
  [/&amp;/g, "\u0000amp\u0000"],
  [/&lt;/g,  "\u0000lt\u0000"],
  [/&gt;/g,  "\u0000gt\u0000"],
  [/&quot;/g, "\u0000quot\u0000"],
  [/&#39;/g, "\u0000#39\u0000"],
  [/&apos;/g, "\u0000apos\u0000"],
];
const _MARKUP_RESTORE = [
  [/\u0000amp\u0000/g, "&amp;"],
  [/\u0000lt\u0000/g,  "&lt;"],
  [/\u0000gt\u0000/g,  "&gt;"],
  [/\u0000quot\u0000/g, "&quot;"],
  [/\u0000#39\u0000/g, "&#39;"],
  [/\u0000apos\u0000/g, "&apos;"],
];

function decodeHtmlEntities(str) {
  if (typeof document === "undefined" || !str) return str;
  let protectedStr = str;
  for (const [pola, ganti] of _MARKUP_ENTITIES) protectedStr = protectedStr.replace(pola, ganti);
  const txt = document.createElement("textarea");
  txt.innerHTML = protectedStr;
  let hasil = txt.value;
  for (const [pola, ganti] of _MARKUP_RESTORE) hasil = hasil.replace(pola, ganti);
  return hasil;
}

// Style inline yang mencegah seleksi dan dragging gambar secara kuat.
// Tailwind select-none bisa di-override lewat DevTools; inline style tidak bisa.
const ANTI_COPY_STYLE = {
  userSelect: "none",
  WebkitUserSelect: "none",
  MozUserSelect: "none",
  msUserSelect: "none",
  pointerEvents: "auto",   // tetap bisa di-klik (untuk pilihan PG)
};

// Handler yang memblokir semua cara copy
const blockCopy = (e) => { e.preventDefault(); return false; };

/**
 * PilihanTeks — render teks pilihan jawaban yang bisa berisi HTML (dari InlineEditor)
 * atau plain text (soal lama). Dipakai di semua halaman siswa.
 * Ikut dilindungi anti-copy karena teks pilihan juga bagian dari soal.
 */
export function PilihanTeks({ teks, className = "" }) {
  if (!teks) return null;
  const isHtmlContent = /<[a-z][\s\S]*>/i.test(teks);
  if (isHtmlContent) {
    return (
      <span
        className={`prose prose-slate dark:prose-invert max-w-none text-sm leading-snug select-none ${className}`}
        dangerouslySetInnerHTML={{ __html: decodeHtmlEntities(konversiLatex(teks)) }}
        onCopy={blockCopy}
        onCut={blockCopy}
        onContextMenu={blockCopy}
        style={ANTI_COPY_STYLE}
      />
    );
  }
  return (
    <span
      className={`text-sm select-none ${className}`}
      onCopy={blockCopy}
      onCut={blockCopy}
      onContextMenu={blockCopy}
      style={ANTI_COPY_STYLE}
    >
      {decodeHtmlEntities(konversiLatex(teks))}
    </span>
  );
}

/**
 * SoalGambar — gambar dalam soal yang tidak bisa di-drag / klik-kanan / save.
 */
export function SoalGambar({ src, alt = "", className = "" }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      onContextMenu={blockCopy}
      onDragStart={blockCopy}
      className={`max-w-full rounded-lg select-none ${className}`}
      style={{ ...ANTI_COPY_STYLE, pointerEvents: "none" }}
    />
  );
}

export default function SoalContent({ teks, className = "" }) {
  if (!teks) return null;

  const teksKonversi = konversiLatex(teks);
  const isHtml = /<[a-z][\s\S]*>/i.test(teksKonversi);

  const baseClass = `leading-relaxed select-none ${className}`;

  if (isHtml) {
    return (
      <div
        className={`prose prose-slate dark:prose-invert max-w-none ${baseClass}`}
        dangerouslySetInnerHTML={{ __html: decodeHtmlEntities(teksKonversi) }}
        onCopy={blockCopy}
        onCut={blockCopy}
        onContextMenu={blockCopy}
        style={ANTI_COPY_STYLE}
      />
    );
  }

  return (
    <p
      className={baseClass}
      onCopy={blockCopy}
      onCut={blockCopy}
      onContextMenu={blockCopy}
      style={ANTI_COPY_STYLE}
    >
      {decodeHtmlEntities(teksKonversi)}
    </p>
  );
}

/**
 * SoalBody � render lengkap badan soal: pertanyaan, gambar, pseudocode, flowchart.
 * Dipakai di semua halaman siswa agar konsisten tanpa perlu update tiap halaman.
 */
export function SoalBody({ soal, className = "" }) {
  if (!soal) return null;
  return (
    <>
      {soal.gambar_url && (
        <SoalGambar src={soal.gambar_url} className="mb-4 max-h-48 object-contain w-full" />
      )}
      {soal.flowchart_soal && (
        <div className="mb-4">
          <p className="text-xs text-teal-500 font-medium mb-1">?? Flowchart Soal:</p>
          <SoalGambar src={soal.flowchart_soal} className="max-h-64 object-contain w-full rounded-xl border border-slate-200 dark:border-slate-600" />
        </div>
      )}
      <SoalContent
        teks={soal.pertanyaan}
        className={`font-medium text-base mb-4 text-slate-800 dark:text-slate-100 ${className}`}
      />
      {soal.pseudocode_soal && (
        <div className="mb-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600 select-none"
          onCopy={blockCopy} onCut={blockCopy} onContextMenu={blockCopy}>
          <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
            <span className="text-xs text-slate-400 font-mono">Pseudocode</span>
            <div className="flex gap-1 ml-auto">
              {["bg-red-500","bg-yellow-400","bg-green-500"].map((c,i) => (
                <div key={i} className={`w-2.5 h-2.5 rounded-full ${c}`} />
              ))}
            </div>
          </div>
          <pre className="bg-slate-900 text-green-400 font-mono text-sm p-4 whitespace-pre-wrap leading-relaxed overflow-x-auto max-h-72"
            style={ANTI_COPY_STYLE}
            onCopy={blockCopy} onContextMenu={blockCopy}>
            {soal.pseudocode_soal}
          </pre>
        </div>
      )}
    </>
  );
}

/**
 * PilihanWithPseudocode � render teks pilihan PG yang bisa mengandung pseudocode.
 */
export function PilihanWithPseudocode({ pilihan, className = "" }) {
  // Handle both field names: pilihan dari quiz.py pakai "teks", dari prepost/penguatan pakai "teks_pilihan"
  const teks = pilihan.teks_pilihan || pilihan.teks || "";
  const hasTeks = teks.trim();
  const hasPseudo = pilihan.pseudocode_pilihan;
  const hasGambar = pilihan.gambar_url;
  return (
    <div className={className}>
      {hasTeks && <PilihanTeks teks={teks} />}
      {hasGambar && <SoalGambar src={pilihan.gambar_url} className="mt-2 max-h-32 object-contain w-full" />}
      {hasPseudo && (
        <div className="mt-2 rounded-lg overflow-hidden border border-slate-600 select-none"
          onCopy={blockCopy} onCut={blockCopy} onContextMenu={blockCopy}>
          <div className="bg-slate-800 px-2 py-1 text-[10px] text-slate-400 font-mono flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            <span className="w-2 h-2 rounded-full bg-yellow-400" />
            <span className="w-2 h-2 rounded-full bg-green-500" />
            <span className="ml-1">Pseudocode</span>
          </div>
          <pre className="bg-slate-900 text-green-400 font-mono text-xs p-2.5 whitespace-pre-wrap overflow-x-auto max-h-48"
            style={ANTI_COPY_STYLE} onCopy={blockCopy} onContextMenu={blockCopy}>
            {pilihan.pseudocode_pilihan}
          </pre>
        </div>
      )}
    </div>
  );
}

/**
 * SoalKodeJawaban � kolom jawaban pseudocode untuk siswa (tipe soal "kode").
 */
export function SoalKodeJawaban({ nilai, onChange, disabled }) {
  const ref = useRef(null);
  const cursorRef = useRef(null);

  useEffect(() => {
    if (cursorRef.current !== null && ref.current) {
      ref.current.selectionStart = ref.current.selectionEnd = cursorRef.current;
      cursorRef.current = null;
    }
  });

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600">
      <div className="bg-slate-800 px-4 py-2 flex items-center gap-2">
        <span className="text-xs text-slate-400 font-mono">Jawaban Pseudocode</span>
        <span className="text-[10px] text-slate-500 ml-2">Tab = indentasi 2 spasi</span>
        <div className="flex gap-1 ml-auto">
          {["bg-red-500","bg-yellow-400","bg-green-500"].map((c,i) => (
            <div key={i} className={`w-2.5 h-2.5 rounded-full ${c}`} />
          ))}
        </div>
      </div>
      <textarea
        ref={ref}
        className="w-full bg-slate-900 text-green-400 font-mono text-sm p-4 min-h-[200px] resize-y outline-none border-0 leading-relaxed"
        placeholder={"PROGRAM NamaProgram\nDEKLARASI\n  A, B : integer\nALGORITMA\n  ..."}
        value={nilai || ""}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = ref.current;
            const s = el.selectionStart, en = el.selectionEnd;
            const newVal = (nilai || "").slice(0, s) + "  " + (nilai || "").slice(en);
            cursorRef.current = s + 2;
            onChange(newVal);
          }
        }}
        disabled={disabled}
        spellCheck={false}
      />
    </div>
  );
}