import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, TrendingUp, TrendingDown, Minus,
  ChevronDown, ChevronRight, Lightbulb,
  Download, MessageSquare, AlertTriangle, CheckCircle, Users,
  FileSpreadsheet,
} from "lucide-react";
import api from "../../lib/axios";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import * as XLSX from "xlsx";

// ─── Helpers ─────────────────────────────────────────────────────────────────
function ngainKategori(v) {
  if (v === null || v === undefined) return "–";
  if (v > 0.7) return "Tinggi";
  if (v >= 0.3) return "Sedang";
  if (v > 0)   return "Rendah";
  return "Tidak Meningkat";
}

function LevelBadge({ level }) {
  if (!level) return <span className="text-xs text-slate-400">–</span>;
  const map = { 1: "bg-red-100 text-red-700", 2: "bg-yellow-100 text-yellow-700", 3: "bg-green-100 text-green-700" };
  const label = { 1: "Rendah", 2: "Sedang", 3: "Sulit" };
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[level]}`}>L{level} {label[level]}</span>;
}

function IndikatorBadge({ ind }) {
  if (!ind) return <span className="text-xs text-slate-400">–</span>;
  const map = { keruntutan: "bg-blue-100 text-blue-700", argumentasi: "bg-purple-100 text-purple-700", kesimpulan: "bg-teal-100 text-teal-700" };
  const label = { keruntutan: "Keruntutan", argumentasi: "Argumentasi", kesimpulan: "Kesimpulan" };
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[ind] || "bg-slate-100 text-slate-600"}`}>{label[ind] || ind}</span>;
}

function DeltaSkor({ nilai }) {
  if (nilai === null || nilai === undefined) return <span className="text-slate-300 text-sm">–</span>;
  if (nilai > 0) return <span className="flex items-center gap-1 text-green-600 font-semibold text-sm"><TrendingUp size={14} /> +{nilai}</span>;
  if (nilai < 0) return <span className="flex items-center gap-1 text-red-500 font-semibold text-sm"><TrendingDown size={14} /> {nilai}</span>;
  return <span className="flex items-center gap-1 text-slate-400 text-sm"><Minus size={14} /> 0</span>;
}

function NGainBadge({ nilai, kategori, compact = false }) {
  if (nilai === null || nilai === undefined) return <span className="text-xs text-slate-300">–</span>;
  const map = {
    "Tinggi":          "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
    "Sedang":          "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    "Rendah":          "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
    "Tidak Meningkat": "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
  };
  // Format: 0,50 (koma, 2 desimal) — konvensi Indonesia
  const indeks = nilai.toFixed(2).replace(".", ",");
  const persen = Math.round(nilai * 100);

  if (compact) {
    // Versi ringkas untuk kolom tabel yang sempit
    return (
      <div className="text-center space-y-0.5">
        <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">{indeks}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{persen}%</p>
        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${map[kategori] || "bg-slate-100 text-slate-600"}`}>{kategori}</span>
      </div>
    );
  }

  // Versi penuh — 3 kolom mini: Indeks | % | Kategori
  return (
    <div className="flex items-center justify-center gap-2 flex-wrap">
      <div className="text-center">
        <p className="text-[10px] text-slate-400 leading-none mb-0.5">Indeks</p>
        <p className="font-bold text-slate-800 dark:text-slate-100 text-sm leading-none">{indeks}</p>
      </div>
      <div className="w-px h-6 bg-slate-200 dark:bg-slate-600 flex-shrink-0" />
      <div className="text-center">
        <p className="text-[10px] text-slate-400 leading-none mb-0.5">N-Gain (%)</p>
        <p className="font-bold text-slate-800 dark:text-slate-100 text-sm leading-none">{persen}%</p>
      </div>
      <div className="w-px h-6 bg-slate-200 dark:bg-slate-600 flex-shrink-0" />
      <div className="text-center">
        <p className="text-[10px] text-slate-400 leading-none mb-0.5">Kategori</p>
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${map[kategori] || "bg-slate-100 text-slate-600"}`}>{kategori}</span>
      </div>
    </div>
  );
}

// ─── Export Excel Komprehensif ────────────────────────────────────────────────
async function exportSemuaData(materiList) {
  // Fetch semua data yang dibutuhkan paralel
  const [rekapRes, ngainRes, ngainIndRes, riwayatAiRes] = await Promise.all([
    api.get("/laporan/siswa"),
    api.get("/laporan/ngain"),
    api.get("/laporan/ngain/indikator"),
    api.get("/laporan/riwayat-ai"),
  ]);
  const rekap = rekapRes.data;
  const ngain = ngainRes.data;

  const wb = XLSX.utils.book_new();

  // ── Sheet 1: Rekap Skor Pre/Post ───────────────────────────────────────────
  const sh1 = [["No", "Nama", "Email", "Materi", "Pre-test (%)", "Post-test (%)", "Delta Skor", "N-Gain (Indeks)", "N-Gain (%)", "Kategori N-Gain", "Peningkatan", "Level Quiz Akhir", "LOGI Digunakan (x)", "Pre Selesai", "Materi Selesai", "Quiz Selesai", "Post Selesai"]];
  let no = 1;
  rekap.data.forEach(s => {
    s.rekap.forEach(r => {
      const delta = r.pre_test_skor != null && r.post_test_skor != null ? r.post_test_skor - r.pre_test_skor : null;
      const ng = r.ngain;
      const ngPersen = ng != null ? Math.round(ng * 100) : null;
      sh1.push([no++, s.nama, s.email, r.materi_judul,
        r.pre_test_skor ?? "–", r.post_test_skor ?? "–",
        delta != null ? delta : "–",
        ng != null ? ng.toFixed(2) : (r.pre_test_skor >= 100 ? "ceiling" : "–"),
        ngPersen != null ? `${ngPersen}%` : (r.pre_test_skor >= 100 ? "ceiling" : "–"),
        r.kategori_ngain ?? "–",
        ng == null ? (r.pre_test_skor >= 100 ? "Ceiling Effect (pre=100%)" : "–") : ng > 0 ? "Meningkat" : "Tidak Meningkat",
        r.quiz_level_akhir ?? "–", r.jumlah_hint_ai,
        r.pre_test_selesai ? "Ya" : "Tidak", r.materi_selesai ? "Ya" : "Tidak",
        r.quiz_selesai ? "Ya" : "Tidak", r.post_test_selesai ? "Ya" : "Tidak"]);
    });
  });
  const ws1 = XLSX.utils.aoa_to_sheet(sh1);
  ws1["!cols"] = sh1[0].map(h => ({ wch: Math.max(String(h).length + 2, 14) }));
  XLSX.utils.book_append_sheet(wb, ws1, "Rekap Pre-Post & N-Gain");

  // ── Sheet 2: N-Gain Per Siswa (detail per materi) ─────────────────────────
  const sh2Head = ["No", "Nama", "Email"];
  ngain.materi_list.forEach(m => {
    sh2Head.push(
      `Pre ${m.judul} (%)`, `Post ${m.judul} (%)`, `Delta ${m.judul}`,
      `N-Gain ${m.judul} (Indeks)`, `N-Gain ${m.judul} (%)`, `Kategori ${m.judul}`,
      `Ceiling ${m.judul}`
    );
  });
  sh2Head.push("Rata N-Gain (Indeks)", "Rata N-Gain (%)", "Kategori Rata", "Status");
  const sh2 = [sh2Head];
  ngain.data.forEach((s, i) => {
    const row = [i + 1, s.nama, s.email];
    ngain.materi_list.forEach(m => {
      const r = s.ngain_per_materi.find(x => x.materi_id === m.id);
      const delta = r?.pre_skor != null && r?.post_skor != null ? r.post_skor - r.pre_skor : "–";
      const ngVal = r?.ngain;
      row.push(
        r?.pre_skor ?? "–", r?.post_skor ?? "–", delta,
        ngVal != null ? ngVal.toFixed(2) : (r?.ceiling_effect ? "ceiling" : "–"),
        ngVal != null ? `${Math.round(ngVal * 100)}%` : (r?.ceiling_effect ? "ceiling" : "–"),
        r?.kategori ?? "–",
        r?.ceiling_effect ? "Ya (pre=100%)" : "Tidak"
      );
    });
    const rn = s.rata_ngain;
    row.push(
      rn != null ? rn.toFixed(2) : (s.ceiling_effect ? "ceiling" : "–"),
      rn != null ? `${Math.round(rn * 100)}%` : (s.ceiling_effect ? "ceiling" : "–"),
      s.kategori_rata ?? "–",
      rn == null ? (s.ceiling_effect ? "Ceiling Effect" : "–") : rn > 0 ? "Meningkat" : "Tidak Meningkat"
    );
    sh2.push(row);
  });
  sh2.push([]);
  const rataKelas = ngain.rata_ngain_kelas;
  sh2.push(["", "Rata-rata Kelas", "",
    ...ngain.materi_list.flatMap(() => ["","","","","","",""]),
    rataKelas != null ? rataKelas.toFixed(2) : "–",
    rataKelas != null ? `${Math.round(rataKelas * 100)}%` : "–",
    ngain.kategori_kelas ?? "–", ""]);
  const ws2 = XLSX.utils.aoa_to_sheet(sh2);
  ws2["!cols"] = sh2Head.map(h => ({ wch: Math.max(String(h).length + 2, 14) }));
  XLSX.utils.book_append_sheet(wb, ws2, "N-Gain Per Siswa");

  // ── Sheet 3: N-Gain Per Indikator ─────────────────────────────────────────
  const sh3 = [["Indikator", "Rata-rata N-Gain (Indeks)", "Rata-rata N-Gain (%)", "Kategori", "Jumlah Data", "Status"]];
  const labelInd = { keruntutan: "Keruntutan Berpikir", argumentasi: "Kemampuan Berargumen", kesimpulan: "Penarikan Kesimpulan" };
  Object.entries(ngainIndRes.data.ringkasan_per_indikator).forEach(([ind, r]) => {
    const rv = r.rata_ngain;
    sh3.push([
      labelInd[ind] || ind,
      rv != null ? rv.toFixed(2) : "–",
      rv != null ? `${Math.round(rv * 100)}%` : "–",
      r.kategori ?? "–",
      r.jumlah_data ?? 0,
      rv == null ? "–" : rv > 0 ? "Meningkat" : "Tidak Meningkat"
    ]);
  });
  sh3.push([]);
  sh3.push(["Rumus", "g = (S_post − S_pre) / (S_max − S_pre)", "", "S_max = 100"]);
  sh3.push(["Kategori Tinggi", "> 0,70", "> 70%"]);
  sh3.push(["Kategori Sedang", "0,30 – 0,70", "30% – 70%"]);
  sh3.push(["Kategori Rendah", "< 0,30", "< 30%"]);
  sh3.push(["Tidak Meningkat", "≤ 0", "≤ 0%"]);
  const ws3 = XLSX.utils.aoa_to_sheet(sh3);
  ws3["!cols"] = [{ wch: 28 }, { wch: 24 }, { wch: 18 }, { wch: 22 }, { wch: 14 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws3, "N-Gain Per Indikator");

  return wb;
}

// ─── Rekap siswa baris expandable ────────────────────────────────────────────
function BarisSiswa({ siswa, materi_list, onDetail }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors" onClick={() => setExpanded(!expanded)}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-bold text-primary-700 dark:text-primary-300">{siswa.nama.charAt(0).toUpperCase()}</span>
            </div>
            <div>
              <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
              <p className="text-xs text-slate-400">{siswa.email}</p>
            </div>
          </div>
        </td>
        {materi_list.map(m => {
          const r = siswa.rekap.find(x => x.materi_id === m.id);
          return (
            <td key={m.id} className="px-4 py-3 text-center">
              {r ? (
                <div className="space-y-1">
                  <div className="flex justify-center gap-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">{r.pre_test_skor !== null ? `Pre: ${r.pre_test_skor}%` : "Pre: –"}</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-slate-500 dark:text-slate-400">{r.post_test_skor !== null ? `Post: ${r.post_test_skor}%` : "Post: –"}</span>
                  </div>
                  <div className="flex justify-center"><DeltaSkor nilai={r.peningkatan} /></div>
                </div>
              ) : <span className="text-xs text-slate-300">Belum mulai</span>}
            </td>
          );
        })}
        <td className="px-4 py-3 text-center">
          <button onClick={e => { e.stopPropagation(); onDetail(siswa.siswa_id); }}
            className="text-xs text-primary-600 hover:underline font-medium">Detail →</button>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-slate-50 dark:bg-slate-800/50">
          <td colSpan={materi_list.length + 2} className="px-6 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {siswa.rekap.map(r => (
                <div key={r.materi_id} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 text-sm">
                  <p className="font-semibold text-slate-700 dark:text-slate-200 mb-2 truncate">{r.materi_judul}</p>
                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between"><span>Pre-test</span><span className="font-medium">{r.pre_test_skor !== null ? `${r.pre_test_skor}%` : "–"}</span></div>
                    <div className="flex justify-between"><span>Post-test</span><span className="font-medium">{r.post_test_skor !== null ? `${r.post_test_skor}%` : "–"}</span></div>
                    <div className="flex justify-between items-center"><span>Peningkatan</span><DeltaSkor nilai={r.peningkatan} /></div>
                    <div className="flex justify-between items-center"><span>Level quiz</span><LevelBadge level={r.quiz_level_akhir} /></div>
                    <div className="flex justify-between"><span>LOGI diminta</span><span className="font-medium flex items-center gap-1"><Lightbulb size={12} className="text-amber-500" />{r.jumlah_hint_ai}x</span></div>
                  </div>
                  <div className="mt-3 flex gap-1">
                    {[{key:"pre_test_selesai",label:"Pre"},{key:"materi_selesai",label:"Materi"},{key:"quiz_selesai",label:"Quiz"},{key:"post_test_selesai",label:"Post"}].map(({key,label}) => (
                      <div key={key} className="flex-1 text-center">
                        <div className={`h-1.5 rounded-full mb-1 ${r[key] ? "bg-green-400" : "bg-slate-200"}`} />
                        <span className={`text-[10px] ${r[key] ? "text-green-600" : "text-slate-400"}`}>{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ─── Tab N-Gain ───────────────────────────────────────────────────────────────
function TabNGain({ materiList }) {
  const [data, setData] = useState(null);
  const [dataInd, setDataInd] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [subTab, setSubTab] = useState("siswa");

  const fetchData = (mid = "") => {
    setLoading(true);
    const q = mid ? `?materi_id=${mid}` : "";
    Promise.all([api.get(`/laporan/ngain${q}`), api.get(`/laporan/ngain/indikator${q}`)])
      .then(([r1, r2]) => { setData(r1.data); setDataInd(r2.data); })
      .finally(() => setLoading(false));
  };
  useEffect(() => { fetchData(); }, []);

  const exportExcel = () => {
    if (!data || !dataInd) return;
    const wb = XLSX.utils.book_new();

    // Sheet 1 — Per Siswa
    const head = ["No", "Nama", "Email"];
    data.materi_list.forEach(m => {
      head.push(
        `Pre ${m.judul} (%)`, `Post ${m.judul} (%)`, `Delta ${m.judul}`,
        `N-Gain ${m.judul} (Indeks)`, `N-Gain ${m.judul} (%)`,
        `Kategori ${m.judul}`, `Ceiling ${m.judul}`
      );
    });
    head.push("Rata N-Gain (Indeks)", "Rata N-Gain (%)", "Kategori Rata", "Status");
    const rows = [head];
    data.data.forEach((s, i) => {
      const row = [i + 1, s.nama, s.email];
      data.materi_list.forEach(m => {
        const r = s.ngain_per_materi.find(x => x.materi_id === m.id);
        const delta = r?.pre_skor != null && r?.post_skor != null ? r.post_skor - r.pre_skor : "–";
        const ngVal = r?.ngain;
        row.push(
          r?.pre_skor ?? "–", r?.post_skor ?? "–", delta,
          ngVal != null ? ngVal.toFixed(2) : (r?.ceiling_effect ? "ceiling" : "–"),
          ngVal != null ? `${Math.round(ngVal * 100)}%` : (r?.ceiling_effect ? "ceiling" : "–"),
          r?.kategori ?? "–",
          r?.ceiling_effect ? "Ya (pre=100%)" : "Tidak"
        );
      });
      const rn = s.rata_ngain;
      row.push(
        rn != null ? rn.toFixed(2) : (s.ceiling_effect ? "ceiling" : "–"),
        rn != null ? `${Math.round(rn * 100)}%` : (s.ceiling_effect ? "ceiling" : "–"),
        s.kategori_rata ?? "–",
        rn == null ? (s.ceiling_effect ? "Ceiling Effect" : "–") : rn > 0 ? "Meningkat" : "Tidak Meningkat"
      );
      rows.push(row);
    });
    const rataKelas = data.rata_ngain_kelas;
    rows.push([], ["", "Rata-rata Kelas", "",
      ...data.materi_list.flatMap(() => ["","","","","","",""]),
      rataKelas != null ? rataKelas.toFixed(2) : "–",
      rataKelas != null ? `${Math.round(rataKelas * 100)}%` : "–",
      data.kategori_kelas ?? "–", ""]);
    const ws1 = XLSX.utils.aoa_to_sheet(rows);
    ws1["!cols"] = head.map(h => ({ wch: Math.max(String(h).length + 2, 14) }));
    XLSX.utils.book_append_sheet(wb, ws1, "N-Gain Per Siswa");

    // Sheet 2 — Per Indikator
    const labelInd = { keruntutan: "Keruntutan Berpikir", argumentasi: "Kemampuan Berargumen", kesimpulan: "Penarikan Kesimpulan" };
    const rows2 = [["Indikator", "Rata-rata N-Gain (Indeks)", "Rata-rata N-Gain (%)", "Kategori", "Jumlah Data", "Status"]];
    Object.entries(dataInd.ringkasan_per_indikator).forEach(([ind, r]) => {
      const rv = r.rata_ngain;
      rows2.push([
        labelInd[ind] || ind,
        rv != null ? rv.toFixed(2) : "–",
        rv != null ? `${Math.round(rv * 100)}%` : "–",
        r.kategori ?? "–",
        r.jumlah_data ?? 0,
        rv == null ? "–" : rv > 0 ? "Meningkat" : "Tidak Meningkat"
      ]);
    });
    rows2.push([]);
    rows2.push(["Rumus", "g = (S_post − S_pre) / (S_max − S_pre)", "", "S_max = 100"]);
    rows2.push(["Tinggi", "> 0,70", "> 70%"]);
    rows2.push(["Sedang", "0,30 – 0,70", "30% – 70%"]);
    rows2.push(["Rendah", "< 0,30", "< 30%"]);
    rows2.push(["Tidak Meningkat", "≤ 0", "≤ 0%"]);
    const ws2 = XLSX.utils.aoa_to_sheet(rows2);
    ws2["!cols"] = [{ wch: 28 }, { wch: 24 }, { wch: 18 }, { wch: 22 }, { wch: 14 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws2, "N-Gain Per Indikator");

    XLSX.writeFile(wb, filterMateri ? `ngain_materi${filterMateri}.xlsx` : "ngain_semua.xlsx");
  };

  if (loading) return <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (!data || !dataInd) return null;

  const IND_CFG = {
    keruntutan:  { label: "Keruntutan Berpikir",  color: "bg-blue-500",   light: "bg-blue-50 border-blue-100" },
    argumentasi: { label: "Kemampuan Berargumen", color: "bg-purple-500", light: "bg-purple-50 border-purple-100" },
    kesimpulan:  { label: "Penarikan Kesimpulan", color: "bg-teal-500",   light: "bg-teal-50 border-teal-100" },
  };

  const siswaData = data.data;
  const jumlahMeningkat = siswaData.filter(s => s.rata_ngain != null && s.rata_ngain > 0).length;
  const jumlahDihitung  = siswaData.filter(s => s.rata_ngain != null).length;
  const persenMeningkat = jumlahDihitung > 0 ? Math.round((jumlahMeningkat / jumlahDihitung) * 100) : null;

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-64 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {[{key:"siswa",label:"Per Siswa"},{key:"indikator",label:"Per Indikator"}].map(({key,label}) => (
            <button key={key} onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${subTab===key?"bg-white dark:bg-slate-700 shadow text-slate-800 dark:text-slate-100":"text-slate-500 dark:text-slate-400"}`}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={exportExcel}
          className="flex items-center gap-2 text-sm font-medium px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors ml-auto">
          <FileSpreadsheet size={15} /> Export Excel
        </button>
      </div>

      {/* Ringkasan kelas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card p-4 text-center bg-primary-50 dark:bg-primary-900/20 border-primary-100 dark:border-primary-800">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Rata-rata N-Gain Kelas</p>
          {data.rata_ngain_kelas != null ? (
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-3">
                <div className="text-center">
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-none mb-1">Indeks</p>
                  <p className="text-2xl font-bold text-primary-700 dark:text-primary-300 leading-none">
                    {data.rata_ngain_kelas.toFixed(2).replace(".", ",")}
                  </p>
                </div>
                <div className="w-px h-8 bg-primary-200 dark:bg-primary-700" />
                <div className="text-center">
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-none mb-1">N-Gain (%)</p>
                  <p className="text-2xl font-bold text-primary-700 dark:text-primary-300 leading-none">
                    {Math.round(data.rata_ngain_kelas * 100)}%
                  </p>
                </div>
              </div>
              <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full mt-1 ${
                data.kategori_kelas==="Tinggi"?"bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300":
                data.kategori_kelas==="Sedang"?"bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300":
                data.kategori_kelas==="Rendah"?"bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300":
                "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400"
              }`}>{data.kategori_kelas}</span>
            </div>
          ) : (
            <p className="text-2xl font-bold text-slate-300 dark:text-slate-600">–</p>
          )}
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">{data.jumlah_siswa_dihitung} siswa dihitung
            {data.jumlah_ceiling_effect > 0 && (
              <span className="ml-1 text-amber-500">· {data.jumlah_ceiling_effect} ceiling ⚠️</span>
            )}
          </p>
        </div>

        {/* Card delta skor rata-rata — selalu tampil */}
        {(() => {
          const allDeltas = data.data
            .flatMap(s => s.ngain_per_materi)
            .filter(r => r.pre_skor != null && r.post_skor != null)
            .map(r => r.post_skor - r.pre_skor);
          const avgDelta = allDeltas.length > 0
            ? Math.round(allDeltas.reduce((a,b)=>a+b,0) / allDeltas.length * 10) / 10
            : null;
          const meningkatCount = allDeltas.filter(d => d > 0).length;
          const persen = allDeltas.length > 0 ? Math.round(meningkatCount / allDeltas.length * 100) : null;
          return (
            <div className={`card p-4 text-center border ${avgDelta === null ? "bg-slate-50" : avgDelta > 0 ? "bg-green-50 border-green-100" : avgDelta < 0 ? "bg-red-50 border-red-100" : "bg-slate-50"}`}>
              <p className="text-xs text-slate-500 mb-1">Rata-rata Δ Skor</p>
              <p className={`text-2xl font-bold ${avgDelta === null ? "text-slate-300" : avgDelta > 0 ? "text-green-700" : avgDelta < 0 ? "text-red-600" : "text-slate-400"}`}>
                {avgDelta != null ? (avgDelta > 0 ? `+${avgDelta}` : avgDelta === 0 ? "±0" : avgDelta) : "–"}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {persen != null ? `${persen}% siswa meningkat` : "belum ada data"}
              </p>
            </div>
          );
        })()}

        <div className={`card p-4 text-center border ${persenMeningkat===null?"bg-slate-50":persenMeningkat>=70?"bg-green-50 border-green-100":persenMeningkat>=40?"bg-yellow-50 border-yellow-100":"bg-red-50 border-red-100"}`}>
          <p className="text-xs text-slate-500 mb-1">Siswa N-Gain Meningkat</p>
          <p className={`text-2xl font-bold ${persenMeningkat===null?"text-slate-300":persenMeningkat>=70?"text-green-700":persenMeningkat>=40?"text-yellow-700":"text-red-600"}`}>{persenMeningkat!=null?`${persenMeningkat}%`:"–"}</p>
          <p className="text-xs text-slate-400 mt-0.5">{jumlahMeningkat}/{jumlahDihitung} siswa</p>
        </div>

        {Object.entries(data.distribusi_kategori).slice(0,1).map(([kat,jumlah]) => {
          const cm = {"Tinggi":"bg-green-50 border-green-100 text-green-700","Sedang":"bg-blue-50 border-blue-100 text-blue-700","Rendah":"bg-yellow-50 border-yellow-100 text-yellow-700","Tidak Meningkat":"bg-red-50 border-red-100 text-red-600"};
          return (
            <div key={kat} className={`card p-4 text-center border ${cm[kat]||"bg-slate-50"}`}>
              <p className="text-2xl font-bold">{jumlah}</p>
              <p className="text-xs font-medium mt-1">{kat}</p>
              <p className="text-xs text-slate-400">siswa</p>
            </div>
          );
        })}
      </div>

      {/* Sub-tab Per Siswa */}
      {subTab === "siswa" && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm min-w-[500px]">
            <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs">Siswa</th>
                {data.materi_list.map(m => (
                  <th key={m.id} className="text-center px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs min-w-[150px]">{m.judul}</th>
                ))}
                <th className="text-center px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs min-w-[180px]">Rata-rata</th>
                <th className="text-center px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {data.data.map(siswa => {
                const meningkat = siswa.rata_ngain != null && siswa.rata_ngain > 0;
                return (
                  <tr key={siswa.siswa_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
                      <p className="text-xs text-slate-400">{siswa.email}</p>
                    </td>
                    {data.materi_list.map(m => {
                      const r = siswa.ngain_per_materi.find(x => x.materi_id === m.id);
                      const delta = r?.pre_skor != null && r?.post_skor != null ? r.post_skor - r.pre_skor : null;
                      return (
                        <td key={m.id} className="px-4 py-3">
                          {r && r.pre_skor !== null && r.post_skor !== null ? (
                            <div className="text-center space-y-0.5">
                              <p className="text-xs text-slate-500 dark:text-slate-400">{r.pre_skor}% → {r.post_skor}%</p>
                              {r.ceiling_effect ? (
                                <div>
                                  <p className={`text-sm font-bold ${delta > 0 ? "text-green-600" : delta < 0 ? "text-red-500" : "text-slate-400"}`}>
                                    {delta != null ? (delta > 0 ? `+${delta}` : delta === 0 ? "±0" : delta) : "–"}
                                  </p>
                                  <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
                                    Δ skor · pre=100%
                                  </span>
                                </div>
                              ) : (
                                <>
                                  <NGainBadge nilai={r.ngain} kategori={r.kategori} compact />
                                  {delta !== null && (
                                    <p className={`text-xs font-semibold ${delta>0?"text-green-600":delta<0?"text-red-500":"text-slate-400"}`}>
                                      Δ {delta>0?`+${delta}`:delta===0?"0":delta}
                                    </p>
                                  )}
                                </>
                              )}
                            </div>
                          ) : <span className="text-xs text-slate-300 block text-center">Belum selesai</span>}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 min-w-[180px]"><NGainBadge nilai={siswa.rata_ngain} kategori={siswa.kategori_rata} /></td>
                    <td className="px-4 py-3 text-center">
                      {siswa.ceiling_effect ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 bg-slate-100 dark:bg-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-full">
                          ⚠️ Ceiling Effect
                        </span>
                      ) : siswa.rata_ngain == null ? (
                        <span className="text-xs text-slate-300">–</span>
                      ) : meningkat ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-50 px-2 py-0.5 rounded-full"><TrendingUp size={11} /> Meningkat</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full"><TrendingDown size={11} /> Tidak Meningkat</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {data.data.length === 0 && <tr><td colSpan={99} className="py-10 text-center text-slate-400 text-sm">Belum ada data</td></tr>}
            </tbody>
          </table>
          {data.jumlah_ceiling_effect > 0 && (
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-700 bg-amber-50 dark:bg-amber-900/20 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
              <span className="flex-shrink-0 mt-0.5">⚠️</span>
              <span>
                <strong>{data.jumlah_ceiling_effect} siswa</strong> memiliki pre-test = 100% sehingga N-Gain tidak dapat dihitung
                (ceiling effect — pembagi = 0). Siswa tersebut sudah menguasai materi sebelum pembelajaran.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab Per Indikator */}
      {subTab === "indikator" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Object.entries(IND_CFG).map(([ind, cfg]) => {
              const r = dataInd.ringkasan_per_indikator[ind];
              return (
                <div key={ind} className={`card p-5 border ${cfg.light}`}>
                  <div className="flex items-center gap-2 mb-3">
                    <div className={`w-2.5 h-2.5 rounded-full ${cfg.color}`} />
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{cfg.label}</p>
                  </div>
                  {r?.rata_ngain != null ? (
                    <div className="flex items-center gap-2 mt-1 mb-1">
                      <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                        {r.rata_ngain.toFixed(2).replace(".", ",")}
                      </span>
                      <div className="w-px h-5 bg-slate-200 dark:bg-slate-600" />
                      <span className="text-lg font-bold text-slate-600 dark:text-slate-300">
                        {Math.round(r.rata_ngain * 100)}%
                      </span>
                    </div>
                  ) : (
                    <p className="text-4xl font-bold text-slate-300 dark:text-slate-600 mb-1">–</p>
                  )}
                  <p className={`text-sm font-semibold ${r?.kategori==="Tinggi"?"text-green-600":r?.kategori==="Sedang"?"text-blue-600":r?.kategori==="Rendah"?"text-yellow-600":"text-red-500"}`}>{r?.kategori||"–"}</p>
                  <p className="text-xs text-slate-400 mt-1">{r?.jumlah_data||0} data</p>
                  <div className={`mt-2 inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${r?.rata_ngain==null?"bg-slate-100 text-slate-400":r.rata_ngain>0?"bg-green-100 text-green-700":"bg-red-100 text-red-600"}`}>
                    {r?.rata_ngain==null?"–":r.rata_ngain>0?<><TrendingUp size={11}/> Meningkat</>:<><TrendingDown size={11}/> Tidak Meningkat</>}
                  </div>
                  {r?.rata_ngain != null && (
                    <div className="mt-3 w-full bg-slate-100 rounded-full h-2">
                      <div className={`${cfg.color} h-2 rounded-full`} style={{width:`${Math.min(Math.max(r.rata_ngain*100,0),100)}%`}} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {dataInd.detail_per_materi.map(m => (
            <div key={m.materi_id} className="card overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-700">
                <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm">{m.materi_judul}</p>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {Object.entries(IND_CFG).map(([ind, cfg]) => {
                  const r = m.per_indikator[ind];
                  return (
                    <div key={ind} className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.light}`}><div className={`w-2 h-2 rounded-full ${cfg.color}`}/></div>
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 truncate">{cfg.label}</p>
                        <p className="font-bold text-slate-800 dark:text-slate-100">
                          {r?.rata_ngain!=null
                            ? `${r.rata_ngain.toFixed(2).replace(".",",")} / ${Math.round(r.rata_ngain*100)}%`
                            : "–"}
                          <span className={`text-xs font-normal ml-1 ${r?.kategori==="Tinggi"?"text-green-600":r?.kategori==="Sedang"?"text-blue-600":r?.kategori==="Rendah"?"text-yellow-600":r?.kategori==="Tidak Meningkat"?"text-red-500":"text-slate-400"}`}>{r?.kategori||"–"}</span>
                        </p>
                        <div className={`mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${r?.rata_ngain==null?"bg-slate-100 text-slate-400":r.rata_ngain>0?"bg-green-100 text-green-700":"bg-red-100 text-red-600"}`}>
                          {r?.rata_ngain==null?"–":r.rata_ngain>0?"↑ Meningkat":"↓ Tidak Meningkat"}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{r?.jumlah_siswa||0} siswa</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
            <p className="font-semibold mb-1">📌 Catatan Metodologi</p>
            <p>{dataInd.catatan}</p>
            <p className="mt-1">Rumus: <strong>g = (S<sub>post</sub> − S<sub>pre</sub>) / (S<sub>max</sub> − S<sub>pre</sub>)</strong> &nbsp;|&nbsp; S<sub>max</sub> = 100</p>
            <p className="mt-1">Tampilan: Indeks (0,xx) · N-Gain (%) = Indeks × 100 &nbsp;|&nbsp; Tinggi: &gt;0,70 (70%) &nbsp;|&nbsp; Sedang: 0,30–0,70 (30–70%) &nbsp;|&nbsp; Rendah: &lt;0,30 (30%)</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tab Riwayat AI ──────────────────────────────────────────────────────────
function TabRiwayatAI({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [filterInd, setFilterInd] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const fetch = (mid = "", ind = "") => {
    setLoading(true);
    const params = new URLSearchParams();
    if (mid) params.append("materi_id", mid);
    if (ind) params.append("indikator", ind);
    api.get(`/laporan/riwayat-ai${params.toString() ? "?" + params : ""}`)
      .then(r => setData(r.data)).finally(() => setLoading(false));
  };
  useEffect(() => { fetch(); }, []);

  const IND_CFG = {
    keruntutan:  { label: "Keruntutan Berpikir",  color: "bg-blue-100 text-blue-700" },
    argumentasi: { label: "Kemampuan Berargumen", color: "bg-purple-100 text-purple-700" },
    kesimpulan:  { label: "Penarikan Kesimpulan", color: "bg-teal-100 text-teal-700" },
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <select className="input w-56 text-sm" value={filterMateri} onChange={e => { setFilterMateri(e.target.value); fetch(e.target.value, filterInd); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <select className="input w-56 text-sm" value={filterInd} onChange={e => { setFilterInd(e.target.value); fetch(filterMateri, e.target.value); }}>
          <option value="">Semua Indikator</option>
          <option value="keruntutan">Keruntutan Berpikir</option>
          <option value="argumentasi">Kemampuan Berargumen</option>
          <option value="kesimpulan">Penarikan Kesimpulan</option>
        </select>
        {data && <span className="text-sm text-slate-500 dark:text-slate-400">{data.total_soal_dengan_hint} soal pernah diminta hint</span>}
      </div>
      {loading ? <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div> : (
        <div className="space-y-3">
          {data?.data.map(soal => (
            <div key={soal.soal_id} className="card overflow-hidden">
              <div className="p-4 flex items-start gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                onClick={() => setExpandedId(expandedId === soal.soal_id ? null : soal.soal_id)}>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    {soal.indikator && <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${IND_CFG[soal.indikator]?.color||"bg-slate-100 text-slate-600"}`}>{IND_CFG[soal.indikator]?.label||soal.indikator}</span>}
                    <LevelBadge level={soal.level} />
                    <span className="text-xs font-bold text-amber-600 flex items-center gap-1"><Lightbulb size={12} /> {soal.jumlah_hint}x hint</span>
                  </div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100 leading-relaxed">{soal.pertanyaan}</p>
                  {soal.jawaban_salah_umum?.length > 0 && (
                    <p className="text-xs text-slate-400 mt-1">Jawaban salah terbanyak: {soal.jawaban_salah_umum.slice(0,3).map(j=>`"${j.jawaban}" (${j.frekuensi}x)`).join(", ")}</p>
                  )}
                </div>
                {expandedId===soal.soal_id ? <ChevronDown size={16} className="text-slate-400 mt-1 flex-shrink-0"/> : <ChevronRight size={16} className="text-slate-400 mt-1 flex-shrink-0"/>}
              </div>
              {expandedId === soal.soal_id && (
                <div className="border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 space-y-3">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Riwayat LOGI ({soal.riwayat.length} siswa)</p>
                  {soal.riwayat.map((r, i) => (
                    <div key={i} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{r.nama_siswa}</p>
                        <p className="text-xs text-slate-400">{new Date(r.waktu).toLocaleDateString("id-ID")}</p>
                      </div>
                      {r.jawaban_salah && <p className="text-xs text-red-500 mb-2">Jawaban salah: <span className="font-medium">"{r.jawaban_salah}"</span></p>}
                      <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded-lg mb-2">
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1 flex items-center gap-1"><Lightbulb size={12}/> LOGI</p>
                        <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">{r.hint}</p>
                      </div>
                      {r.refleksi && (
                        <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg mb-2">
                          <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 mb-1">🤔 Refleksi AI</p>
                          <p className="text-xs text-blue-800 dark:text-blue-200 italic leading-relaxed">{r.refleksi}</p>
                        </div>
                      )}
                      {r.percakapan?.length > 0 && (
                        <div className="mt-2">
                          <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1"><MessageSquare size={11}/> Tanya-jawab lanjutan ({Math.floor(r.percakapan.length/2)} putaran)</p>
                          <div className="space-y-1.5 pl-2 border-l-2 border-slate-200 dark:border-slate-600">
                            {r.percakapan.map((p, pi) => (
                              <div key={pi} className={`flex gap-2 ${p.role==="siswa"?"justify-end":"justify-start"}`}>
                                <div className={`max-w-[90%] px-2.5 py-1.5 rounded-xl text-xs leading-relaxed ${p.role==="siswa"?"bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-br-none":"bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-bl-none"}`}>
                                  <span className={`font-semibold mr-1 ${p.role==="siswa"?"text-slate-500":"text-amber-600"}`}>{p.role==="siswa"?"Siswa:":"LOGI:"}</span>{p.teks}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {data?.data.length === 0 && (
            <div className="card p-12 text-center">
              <MessageSquare size={32} className="text-slate-300 mx-auto mb-3"/>
              <p className="text-slate-400">Belum ada siswa yang meminta LOGI</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Tab Insight ─────────────────────────────────────────────────────────────
function TabInsight({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");

  const fetchData = (mid = "") => {
    setLoading(true);
    api.get(`/laporan/insight${mid ? `?materi_id=${mid}` : ""}`)
      .then(r => setData(r.data)).finally(() => setLoading(false));
  };
  useEffect(() => { fetchData(); }, []);

  const ICON_MAP = {
    "⚠️": <AlertTriangle size={20} className="text-amber-500" />,
    "📉": <TrendingDown size={20} className="text-red-400" />,
    "👥": <Users size={20} className="text-blue-500" />,
    "📊": <CheckCircle size={20} className="text-green-500" />,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-56 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
      </div>
      {loading ? <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div> : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {data?.insights.map((ins, i) => (
              <div key={i} className={`card p-5 border ${ins.tipe==="soal_sulit"?"border-amber-200 bg-amber-50/30":ins.tipe==="indikator_lemah"?"border-red-100 bg-red-50/20":ins.tipe==="siswa_perhatian"?"border-blue-100 bg-blue-50/20":"border-green-100 bg-green-50/20"}`}>
                <div className="flex items-start gap-3 mb-3">
                  <div className="mt-0.5">{ICON_MAP[ins.ikon]||<span>{ins.ikon}</span>}</div>
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{ins.judul}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{ins.deskripsi}</p>
                  </div>
                </div>
                {ins.tipe==="soal_sulit"&&Array.isArray(ins.data)&&(<div className="space-y-1 mt-2">{ins.data.slice(0,3).map(s=>(<div key={s.soal_id} className="flex items-center justify-between text-xs bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-amber-100"><span className="text-slate-600 dark:text-slate-300 truncate flex-1 mr-2">{s.pertanyaan}</span><span className="font-bold text-amber-600 flex-shrink-0">{s.jumlah_hint}x</span></div>))}</div>)}
                {ins.tipe==="indikator_lemah"&&Array.isArray(ins.data)&&(<div className="space-y-1 mt-2">{ins.data.map(d=>(<div key={d.indikator} className="flex items-center justify-between text-xs bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-red-100"><span className="text-slate-600 dark:text-slate-300 capitalize">{d.indikator}</span><span className="font-bold text-red-500">{d.jumlah_hint}x hint</span></div>))}</div>)}
                {ins.tipe==="progres_kelas"&&ins.data&&(<div className="mt-2"><div className="flex justify-between text-xs text-slate-500 mb-1"><span>{ins.data.selesai} selesai</span><span>{ins.data.persen}%</span></div><div className="w-full bg-slate-100 rounded-full h-2"><div className="bg-green-400 h-2 rounded-full" style={{width:`${ins.data.persen}%`}}/></div></div>)}
              </div>
            ))}
          </div>
          {data?.rekomendasi?.length > 0 && (
            <div className="card p-5 border-l-4 border-primary-400">
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-3">📋 Rekomendasi Tindak Lanjut</p>
              <ul className="space-y-2">
                {data.rekomendasi.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                    <span className="text-primary-500 font-bold flex-shrink-0 mt-0.5">{i+1}.</span>{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Tab Analisis LOGI (Per Siswa — Detail Penelitian) ───────────────────────
function TabHintAI({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [filterSiswa, setFilterSiswa] = useState("");
  const [expandedSiswa, setExpandedSiswa] = useState(null);
  const [expandedInteraksi, setExpandedInteraksi] = useState({});

  const fetchData = (mid = "") => {
    setLoading(true);
    const url = mid ? `/laporan/logi-per-siswa?materi_id=${mid}` : "/laporan/logi-per-siswa";
    api.get(url).then(r => setData(r.data)).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const toggleInteraksi = (fbId) => {
    setExpandedInteraksi(prev => ({ ...prev, [fbId]: !prev[fbId] }));
  };

  const IND_COLOR = {
    keruntutan:  "bg-blue-100 text-blue-700",
    argumentasi: "bg-purple-100 text-purple-700",
    kesimpulan:  "bg-teal-100 text-teal-700",
  };
  const IND_LABEL = {
    keruntutan: "Keruntutan", argumentasi: "Argumentasi", kesimpulan: "Kesimpulan",
  };

  const filteredData = data?.data?.filter(s =>
    !filterSiswa || s.nama.toLowerCase().includes(filterSiswa.toLowerCase()) || s.email.toLowerCase().includes(filterSiswa.toLowerCase())
  ) ?? [];

  return (
    <div className="space-y-4">
      {/* Filter + ringkasan */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-56 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <input type="text" className="input w-56 text-sm" placeholder="Cari nama / email siswa..."
          value={filterSiswa} onChange={e => setFilterSiswa(e.target.value)} />
        {data && (
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {data.total_siswa_pakai_logi} siswa pernah pakai LOGI
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>
      ) : filteredData.length === 0 ? (
        <div className="card p-12 text-center">
          <Lightbulb size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-400">Belum ada siswa yang menggunakan LOGI</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredData.map(siswa => (
            <div key={siswa.siswa_id} className="card overflow-hidden">
              {/* Header siswa */}
              <div
                className="p-4 flex items-center gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                onClick={() => setExpandedSiswa(expandedSiswa === siswa.siswa_id ? null : siswa.siswa_id)}
              >
                <div className="w-9 h-9 bg-amber-100 dark:bg-amber-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-bold text-amber-700 dark:text-amber-300">
                    {siswa.nama.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
                  <p className="text-xs text-slate-400">{siswa.email}</p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <div className="text-center">
                    <p className="text-lg font-bold text-amber-600">{siswa.jumlah_interaksi_logi}</p>
                    <p className="text-[10px] text-slate-400">interaksi LOGI</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-bold text-blue-600">
                      {siswa.interaksi.filter(i => i.ada_tanya_lanjutan).length}
                    </p>
                    <p className="text-[10px] text-slate-400">ada tanya lanjutan</p>
                  </div>
                  {expandedSiswa === siswa.siswa_id
                    ? <ChevronDown size={16} className="text-slate-400" />
                    : <ChevronRight size={16} className="text-slate-400" />}
                </div>
              </div>

              {/* Detail interaksi per soal */}
              {expandedSiswa === siswa.siswa_id && (
                <div className="border-t border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
                  {siswa.interaksi.map((item, idx) => (
                    <div key={item.feedback_id} className="p-4">
                      {/* Header soal */}
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">#{idx + 1}</span>
                        <span className="text-xs bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full">
                          {item.materi_judul}
                        </span>
                        <LevelBadge level={item.soal_level} />
                        {item.soal_indikator && (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${IND_COLOR[item.soal_indikator] || "bg-slate-100 text-slate-600"}`}>
                            {IND_LABEL[item.soal_indikator] || item.soal_indikator}
                          </span>
                        )}
                        <span className="text-xs text-slate-400 ml-auto">
                          {new Date(item.waktu).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                        </span>
                      </div>

                      {/* Pertanyaan soal */}
                      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 mb-3">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Pertanyaan Soal ({item.soal_tipe})</p>
                        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{item.soal_pertanyaan}</p>
                      </div>

                      {/* Jawaban salah siswa */}
                      {item.jawaban_salah_siswa && (
                        <div className="flex items-start gap-2 mb-3 p-2.5 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-100 dark:border-red-800">
                          <span className="text-red-500 text-xs flex-shrink-0 font-semibold mt-0.5">✗ Jawaban siswa:</span>
                          <span className="text-xs text-red-700 dark:text-red-300 font-medium">{item.jawaban_salah_siswa}</span>
                        </div>
                      )}

                      {/* LOGI hint pertama */}
                      <div className="mb-3 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl">
                        <div className="flex items-center gap-1.5 mb-2">
                          <Lightbulb size={13} className="text-amber-500 flex-shrink-0" />
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">LOGI (Respon Pertama)</span>
                        </div>
                        <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">{item.logi_hint}</p>
                        {item.logi_refleksi && (
                          <div className="mt-2 pt-2 border-t border-amber-200 dark:border-amber-700">
                            <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 mb-1">🤔 Refleksi LOGI:</p>
                            <p className="text-xs text-blue-700 dark:text-blue-300 italic leading-relaxed">{item.logi_refleksi}</p>
                          </div>
                        )}
                      </div>

                      {/* Tanya-jawab lanjutan */}
                      {item.ada_tanya_lanjutan ? (
                        <div>
                          <button
                            onClick={() => toggleInteraksi(item.feedback_id)}
                            className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 mb-2"
                          >
                            {expandedInteraksi[item.feedback_id]
                              ? <ChevronDown size={13} />
                              : <ChevronRight size={13} />}
                            {item.jumlah_tanya_lanjutan} pertanyaan lanjutan dari siswa
                          </button>

                          {expandedInteraksi[item.feedback_id] && (
                            <div className="space-y-2 pl-3 border-l-2 border-blue-200 dark:border-blue-700">
                              {item.percakapan_lanjutan.map((p) => (
                                <div key={p.urutan} className="space-y-1.5">
                                  {/* Siswa tanya */}
                                  <div className="flex items-start gap-2 justify-end">
                                    <div className="max-w-[85%] bg-slate-200 dark:bg-slate-600 rounded-xl rounded-br-none px-3 py-2">
                                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                        Siswa (Pertanyaan #{p.urutan}):
                                      </p>
                                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{p.siswa_tanya}</p>
                                    </div>
                                  </div>
                                  {/* LOGI jawab */}
                                  {p.logi_jawab && (
                                    <div className="flex items-start gap-2">
                                      <div className="w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                                        <Lightbulb size={10} className="text-amber-600" />
                                      </div>
                                      <div className="max-w-[85%] bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded-xl rounded-bl-none px-3 py-2">
                                        <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 mb-0.5">LOGI:</p>
                                        <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">{p.logi_jawab}</p>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 italic">Siswa tidak mengajukan pertanyaan lanjutan.</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Detail Siswa ─────────────────────────────────────────────────────────────
function DetailSiswa({ siswaId, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/laporan/siswa/${siswaId}`).then(r => setData(r.data)).finally(() => setLoading(false));
  }, [siswaId]);

  if (loading) return <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (!data) return null;

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 mb-6">
        <ArrowLeft size={16} /> Kembali ke laporan
      </button>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center">
          <span className="font-bold text-primary-700 dark:text-primary-300">{data.siswa.nama.charAt(0).toUpperCase()}</span>
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{data.siswa.nama}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{data.siswa.email}</p>
        </div>
      </div>
      <div className="space-y-6">
        {data.detail.map(m => (
          <div key={m.materi_id} className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between">
              <p className="font-semibold text-slate-800 dark:text-slate-100">{m.materi_judul}</p>
              {m.peningkatan !== null && (<div className="flex items-center gap-1"><span className="text-xs text-slate-500">Δ skor:</span><DeltaSkor nilai={m.peningkatan} /></div>)}
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pre/Post Test</p>
                <div className="flex gap-3">
                  <div className="flex-1 bg-orange-50 dark:bg-orange-900/20 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Pre-test</p>
                    <p className="text-2xl font-bold text-orange-600">{m.pre_test.skor !== null ? `${m.pre_test.skor}%` : "–"}</p>
                  </div>
                  <div className="flex-1 bg-green-50 dark:bg-green-900/20 rounded-xl p-3 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Post-test</p>
                    <p className="text-2xl font-bold text-green-600">{m.post_test.skor !== null ? `${m.post_test.skor}%` : "–"}</p>
                  </div>
                </div>
                {m.pre_test.skor != null && m.post_test.skor != null && (
                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-2 text-center font-medium">N-Gain</p>
                    {m.pre_test.skor >= 100 ? (
                      <div className="text-center">
                        <p className={`text-lg font-bold ${m.peningkatan > 0 ? "text-green-600" : m.peningkatan < 0 ? "text-red-500" : "text-slate-400"}`}>
                          {m.peningkatan > 0 ? `+${m.peningkatan}` : m.peningkatan ?? "–"}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Delta skor</p>
                        <p className="text-[10px] text-amber-500 mt-1">⚠️ Pre=100% — N-Gain tidak berlaku</p>
                      </div>
                    ) : (
                      <NGainBadge nilai={m.ngain} kategori={m.kategori_ngain} />
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Riwayat Quiz Adaptif</p>
                {m.quiz_sesi.length === 0 ? <p className="text-xs text-slate-400">Belum mengerjakan quiz</p> : (
                  <div className="space-y-3">
                    {m.quiz_sesi.map(s => {
                      const lvlColor = { 1:"bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300", 2:"bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300", 3:"bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" };
                      const lvlLabel = { 1:"L1 Rendah", 2:"L2 Sedang", 3:"L3 Sulit" };
                      const detail = s.detail_soal || [];
                      const benarTanpaLogi = detail.filter(d=>d.benar&&!d.minta_logi).length;
                      const benarDgLogi = detail.filter(d=>d.benar&&d.minta_logi).length;
                      const salah = detail.filter(d=>!d.benar).length;
                      return (
                        <details key={s.sesi_ke} className="bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700">
                          <summary className="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none">
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-slate-500 dark:text-slate-400">Sesi {s.sesi_ke}</span>
                              {s.level_akhir && <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${lvlColor[s.level_akhir]||"bg-slate-100 text-slate-600"}`}>{lvlLabel[s.level_akhir]}</span>}
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{s.skor}%</span>
                              <div className="flex gap-1 text-xs">
                                <span className="text-green-600">✓{benarTanpaLogi}</span>
                                <span className="text-amber-600">✓{benarDgLogi}🔆</span>
                                <span className="text-red-500">✗{salah}</span>
                              </div>
                            </div>
                          </summary>
                          {detail.length > 0 && (
                            <div className="px-3 pb-3 space-y-2 border-t border-slate-200 dark:border-slate-700 mt-1 pt-2">
                              {detail.map((d, di) => (
                                <div key={di} className={`rounded-lg p-2.5 text-xs border ${d.benar?"bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800":"bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800"}`}>
                                  <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className={d.benar?"text-green-600":"text-red-500"}>{d.benar?"✓":"✗"}</span>
                                      <span className="text-slate-500 dark:text-slate-400">L{d.level}</span>
                                      {d.indikator && <span className="text-slate-400 capitalize">{d.indikator}</span>}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <span className="text-slate-400">{d.percobaan}x coba</span>
                                      {d.minta_logi && <span className="text-amber-600 flex items-center gap-0.5"><Lightbulb size={10}/> LOGI</span>}
                                    </div>
                                  </div>
                                  {d.minta_logi && (d.logi_hint || d.logi_percakapan?.length > 0) && (
                                    <div className="mt-1.5 pl-2 border-l-2 border-amber-200 dark:border-amber-700 space-y-1">
                                      {d.logi_hint && <div><span className="text-amber-600 font-semibold">LOGI: </span><span className="text-slate-600 dark:text-slate-300">{d.logi_hint}</span></div>}
                                      {d.logi_refleksi && <div className="text-blue-600 dark:text-blue-400 italic">🤔 {d.logi_refleksi}</div>}
                                      {d.logi_percakapan?.map((p, pi) => (
                                        <div key={pi} className={p.role==="siswa"?"text-slate-500 dark:text-slate-400":"text-amber-700 dark:text-amber-300"}>
                                          <span className="font-semibold">{p.role==="siswa"?"Siswa: ":"LOGI: "}</span>{p.teks}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </details>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Bantuan LOGI ({m.hint_ai.length}x)</p>
                {m.hint_ai.length === 0
                  ? <p className="text-xs text-slate-400">Tidak pernah minta bantuan LOGI</p>
                  : <p className="text-xs text-slate-500 dark:text-slate-400">Siswa meminta bantuan LOGI sebanyak {m.hint_ai.length} kali. Detail riwayat dapat dilihat di bagian Quiz di atas.</p>}
              </div>
            </div>

            {/* Sesi Latihan Tambahan */}
            {m.latihan_sesi?.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-700 p-5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-3">
                  Sesi Latihan Tambahan ({m.latihan_sesi.length} sesi)
                </p>
                <div className="space-y-3">
                  {m.latihan_sesi.map((ls) => (
                    <details key={ls.sesi_ke} className="bg-violet-50 dark:bg-violet-900/20 rounded-xl border border-violet-200 dark:border-violet-700">
                      <summary className="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400">Sesi Latihan {ls.sesi_ke}</span>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                            ls.selesai ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" : "bg-slate-100 text-slate-500"
                          }`}>
                            {ls.selesai ? "Selesai" : "Belum selesai"}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {ls.benar}/{ls.total} benar
                          </span>
                          <span className="text-xs text-violet-600 dark:text-violet-400 font-medium">
                            {ls.total > 0 ? Math.round(ls.benar / ls.total * 100) : 0}%
                          </span>
                        </div>
                      </summary>
                      {ls.detail_soal?.length > 0 && (
                        <div className="px-3 pb-3 space-y-1.5 border-t border-violet-200 dark:border-violet-700 mt-1 pt-2">
                          {ls.detail_soal.map((d, di) => (
                            <div key={di} className={`rounded-lg p-2.5 text-xs border ${
                              d.benar
                                ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800"
                                : "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800"
                            }`}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={d.benar ? "text-green-600" : "text-red-500"}>{d.benar ? "✓" : "✗"}</span>
                                  {d.indikator && (
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                      d.indikator === "keruntutan" ? "bg-blue-100 text-blue-700" :
                                      d.indikator === "argumentasi" ? "bg-purple-100 text-purple-700" :
                                      "bg-teal-100 text-teal-700"
                                    }`}>{d.indikator}</span>
                                  )}
                                  <span className="text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 px-1.5 rounded">{d.tipe}</span>
                                </div>
                              </div>
                              <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">{d.pertanyaan}</p>
                              {d.jawaban_siswa && (
                                <p className="text-slate-400 dark:text-slate-500 mt-0.5">
                                  Jawaban: <span className="font-medium text-slate-600 dark:text-slate-300">{d.jawaban_siswa.length > 60 ? d.jawaban_siswa.slice(0,60)+"..." : d.jawaban_siswa}</span>
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </details>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Tab Kuis Penguatan ───────────────────────────────────────────────────────
function TabPenguatan({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [expanded, setExpanded] = useState(null);

  const fetchData = (mid = "") => {
    setLoading(true);
    const q = mid ? `?materi_id=${mid}` : "";
    api.get(`/laporan/penguatan${q}`)
      .then(r => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const head = ["No", "Nama", "Email", "Materi", "Benar", "Total Soal", "Skor (%)", "Selesai",
      "Sub-bab Lemah", "Indikator Lemah", "Tanggal"];
    const rows = [head];
    let no = 1;
    data.data?.forEach(siswa => {
      siswa.sesi?.forEach(s => {
        rows.push([
          no++, siswa.nama, siswa.email, s.materi_judul,
          s.benar, s.total_soal, s.skor,
          s.selesai ? "Ya" : "Tidak",
          s.sub_materi_lemah?.map(sb => sb.judul).join(", ") || "–",
          s.indikator_lemah_label?.join(", ") || "–",
          s.dikerjakan_at?.slice(0, 10) || "–",
        ]);
      });
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [6, 20, 25, 25, 8, 10, 8, 10, 30, 30, 14].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, "Kuis Penguatan");
    XLSX.writeFile(wb, "kuis_penguatan.xlsx");
  };

  if (loading) return <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (!data) return null;

  const ringkasan = data.ringkasan_per_materi || {};

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-64 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {data.total_siswa_mengerjakan} siswa · {data.total_sesi} sesi total
        </span>
        <button onClick={exportExcel}
          className="flex items-center gap-2 text-sm font-medium px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors ml-auto">
          <FileSpreadsheet size={15} /> Export Excel
        </button>
      </div>

      {/* Ringkasan per materi */}
      {Object.keys(ringkasan).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.values(ringkasan).map((r, i) => (
            <div key={i} className="card p-4 border-orange-100 dark:border-orange-800">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 truncate">{r.materi_judul}</p>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.siswa_unik}</p>
                  <p className="text-xs text-slate-400">Siswa</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.total_sesi}</p>
                  <p className="text-xs text-slate-400">Sesi</p>
                </div>
                <div className="bg-orange-50 dark:bg-orange-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-orange-700 dark:text-orange-300">{r.rata_skor}%</p>
                  <p className="text-xs text-slate-400">Rata Skor</p>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-green-700 dark:text-green-300">{r.lulus_70 ?? 0}</p>
                  <p className="text-xs text-slate-400">Skor ≥70%</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tabel riwayat per siswa */}
      {data.data?.length === 0 ? (
        <div className="card p-12 text-center text-slate-400">
          Belum ada siswa yang mengerjakan Kuis Penguatan
        </div>
      ) : (
        <div className="space-y-2">
          {data.data?.map(siswa => (
            <div key={siswa.siswa_id} className="card overflow-hidden">
              <div
                className="flex items-center gap-3 p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                onClick={() => setExpanded(expanded === siswa.siswa_id ? null : siswa.siswa_id)}
              >
                <div className="w-8 h-8 bg-orange-100 dark:bg-orange-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-xs font-bold text-orange-700 dark:text-orange-300">{siswa.nama.charAt(0).toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
                  <p className="text-xs text-slate-400">{siswa.email}</p>
                </div>
                <div className="flex items-center gap-4 flex-shrink-0">
                  <span className="text-xs text-slate-500">{siswa.sesi?.length || 0} sesi</span>
                  <span className="text-slate-400 text-xs">{expanded === siswa.siswa_id ? "▲" : "▼"}</span>
                </div>
              </div>

              {expanded === siswa.siswa_id && (
                <div className="border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-700/50">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium text-slate-600 dark:text-slate-300">Materi</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Benar/Total</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Skor</th>
                        <th className="text-left px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Sub-bab Lemah</th>
                        <th className="text-left px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Indikator Lemah</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Status</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Tanggal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {siswa.sesi?.map((s, i) => (
                        <tr key={i} className="hover:bg-white dark:hover:bg-slate-800 transition-colors">
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{s.materi_judul}</td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-semibold ${s.benar === s.total_soal ? "text-green-600" : s.benar > s.total_soal / 2 ? "text-blue-600" : "text-red-500"}`}>
                              {s.benar}/{s.total_soal}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-bold text-sm ${s.skor >= 70 ? "text-green-600" : s.skor >= 50 ? "text-yellow-600" : "text-red-500"}`}>
                              {s.skor}%
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                            {s.sub_materi_lemah?.length > 0
                              ? s.sub_materi_lemah.map(sb => sb.judul).join(", ")
                              : <span className="text-slate-300">–</span>}
                          </td>
                          <td className="px-3 py-2.5">
                            {s.indikator_lemah_label?.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {s.indikator_lemah_label.map((ind, idx) => (
                                  <span key={idx} className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 font-medium whitespace-nowrap">
                                    {ind}
                                  </span>
                                ))}
                              </div>
                            ) : <span className="text-slate-300 text-xs">–</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {s.selesai
                              ? <span className="px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 rounded-full">Selesai</span>
                              : <span className="px-2 py-0.5 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 rounded-full">Belum</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center text-slate-400">
                            {s.dikerjakan_at?.slice(0, 10) || "–"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tab Latihan Tambahan ─────────────────────────────────────────────────────
function TabLatihan({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [expanded, setExpanded] = useState(null);

  const fetchData = (mid = "") => {
    setLoading(true);
    const q = mid ? `?materi_id=${mid}` : "";
    api.get(`/laporan/remedial${q}`)
      .then(r => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const head = ["No", "Nama", "Email", "Materi", "Sesi Ke", "Percobaan Ke",
      "Benar", "Total Soal", "Skor (%)", "Selesai", "Tanggal"];
    const rows = [head];
    let no = 1;
    data.data?.forEach(siswa => {
      siswa.sesi?.forEach(s => {
        rows.push([
          no++, siswa.nama, siswa.email, s.materi_judul,
          s.sesi_ke ?? "–", s.percobaan_ke,
          s.benar, s.total_soal,
          s.total_soal > 0 ? Math.round(s.benar / s.total_soal * 100) : s.skor,
          s.selesai ? "Ya" : "Tidak",
          s.dikerjakan_at?.slice(0, 10) || "–",
        ]);
      });
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [6, 20, 25, 25, 8, 10, 8, 10, 8, 10, 14].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, "Latihan Tambahan");
    XLSX.writeFile(wb, filterMateri ? `latihan_materi${filterMateri}.xlsx` : "latihan_tambahan.xlsx");
  };

  if (loading) return <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (!data) return null;

  const ringkasan = data.ringkasan_per_materi || {};

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-64 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {data.total_siswa_mengerjakan} siswa · {data.total_sesi} sesi total
        </span>
        <button onClick={exportExcel}
          className="flex items-center gap-2 text-sm font-medium px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors ml-auto">
          <FileSpreadsheet size={15} /> Export Excel
        </button>
      </div>

      {/* Ringkasan per materi */}
      {Object.keys(ringkasan).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.values(ringkasan).map((r, i) => (
            <div key={i} className="card p-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 truncate">{r.materi_judul}</p>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.siswa_unik}</p>
                  <p className="text-xs text-slate-400">Siswa</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.total_sesi}</p>
                  <p className="text-xs text-slate-400">Sesi</p>
                </div>
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-blue-700 dark:text-blue-300">{r.rata_skor}%</p>
                  <p className="text-xs text-slate-400">Rata Skor</p>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-green-700 dark:text-green-300">{r.skor_tertinggi}%</p>
                  <p className="text-xs text-slate-400">Tertinggi</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tabel riwayat per siswa */}
      {data.data?.length === 0 ? (
        <div className="card p-12 text-center text-slate-400">
          Belum ada siswa yang mengerjakan latihan tambahan
        </div>
      ) : (
        <div className="space-y-2">
          {data.data?.map(siswa => (
            <div key={siswa.siswa_id} className="card overflow-hidden">
              {/* Header siswa */}
              <div
                className="flex items-center gap-3 p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                onClick={() => setExpanded(expanded === siswa.siswa_id ? null : siswa.siswa_id)}
              >
                <div className="w-8 h-8 bg-violet-100 dark:bg-violet-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-xs font-bold text-violet-700 dark:text-violet-300">{siswa.nama.charAt(0).toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
                  <p className="text-xs text-slate-400">{siswa.email}</p>
                </div>
                <div className="flex items-center gap-4 flex-shrink-0">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {siswa.sesi?.length || 0} sesi
                  </span>
                  <span className="text-slate-400 text-xs">{expanded === siswa.siswa_id ? "▲" : "▼"}</span>
                </div>
              </div>

              {/* Detail sesi */}
              {expanded === siswa.siswa_id && (
                <div className="border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-700/50">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium text-slate-600 dark:text-slate-300">Materi</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Sesi</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Benar/Total</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Skor</th>
                        <th className="text-left px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Sub-bab Lemah</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Status</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Tanggal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {siswa.sesi?.map((s, i) => (
                        <tr key={i} className="hover:bg-white dark:hover:bg-slate-800 transition-colors">
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{s.materi_judul}</td>
                          <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">#{s.percobaan_ke}</td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-semibold ${s.benar === s.total_soal ? "text-green-600" : s.benar > s.total_soal / 2 ? "text-blue-600" : "text-red-500"}`}>
                              {s.benar}/{s.total_soal}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-bold text-sm ${s.skor >= 70 ? "text-green-600" : s.skor >= 50 ? "text-yellow-600" : "text-red-500"}`}>
                              {s.skor}%
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                            {s.sub_materi_lemah?.length > 0
                              ? s.sub_materi_lemah.map(sb => sb.judul).join(", ")
                              : <span className="text-slate-300">–</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {s.selesai
                              ? <span className="px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 rounded-full">Selesai</span>
                              : <span className="px-2 py-0.5 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 rounded-full">Belum</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center text-slate-400">
                            {s.dikerjakan_at?.slice(0, 10) || "–"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tab Kuis Komprehensif ───────────────────────────────────────────────────
function TabKomprehensif({ materiList }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [expanded, setExpanded] = useState(null);

  const fetchData = (mid = "") => {
    setLoading(true);
    const q = mid ? `?materi_id=${mid}` : "";
    api.get(`/laporan/kuis-komprehensif${q}`)
      .then(r => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const head = ["No", "Nama", "Email", "Materi", "Sub-bab", "Benar", "Total Soal", "Skor (%)", "Selesai", "Tanggal"];
    const rows = [head];
    let no = 1;
    data.data?.forEach(siswa => {
      siswa.sesi?.forEach(s => {
        rows.push([
          no++, siswa.nama, siswa.email, s.materi_judul, s.sub_materi_judul,
          s.benar, s.total_soal, s.skor,
          s.selesai ? "Ya" : "Tidak",
          s.dikerjakan_at?.slice(0, 10) || "–",
        ]);
      });
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [6, 20, 25, 25, 25, 8, 10, 8, 10, 14].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, "Kuis Komprehensif");
    XLSX.writeFile(wb, "kuis_komprehensif.xlsx");
  };

  if (loading) return <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (!data) return null;

  const ringkasan = data.ringkasan_per_materi || {};

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-64 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Semua Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {data.total_siswa_mengerjakan} siswa · {data.total_sesi} sesi total
        </span>
        <button onClick={exportExcel}
          className="flex items-center gap-2 text-sm font-medium px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors ml-auto">
          <FileSpreadsheet size={15} /> Export Excel
        </button>
      </div>

      {/* Ringkasan per materi */}
      {Object.keys(ringkasan).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.values(ringkasan).map((r, i) => (
            <div key={i} className="card p-4 border-cyan-100 dark:border-cyan-800">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 truncate">{r.materi_judul}</p>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.siswa_unik}</p>
                  <p className="text-xs text-slate-400">Siswa</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.total_sesi}</p>
                  <p className="text-xs text-slate-400">Sesi</p>
                </div>
                <div className="bg-cyan-50 dark:bg-cyan-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-cyan-700 dark:text-cyan-300">{r.rata_skor}%</p>
                  <p className="text-xs text-slate-400">Rata Skor</p>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-2">
                  <p className="text-lg font-bold text-green-700 dark:text-green-300">{r.lulus_70 ?? 0}</p>
                  <p className="text-xs text-slate-400">Skor ≥70%</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tabel riwayat per siswa */}
      {data.data?.length === 0 ? (
        <div className="card p-12 text-center text-slate-400">
          Belum ada siswa yang mengerjakan Kuis Komprehensif
        </div>
      ) : (
        <div className="space-y-2">
          {data.data?.map(siswa => (
            <div key={siswa.siswa_id} className="card overflow-hidden">
              <div
                className="flex items-center gap-3 p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                onClick={() => setExpanded(expanded === siswa.siswa_id ? null : siswa.siswa_id)}
              >
                <div className="w-8 h-8 bg-cyan-100 dark:bg-cyan-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300">{siswa.nama.charAt(0).toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-100 text-sm">{siswa.nama}</p>
                  <p className="text-xs text-slate-400">{siswa.email}</p>
                </div>
                <div className="flex items-center gap-4 flex-shrink-0">
                  <span className="text-xs text-slate-500">{siswa.sesi?.length || 0} sesi</span>
                  <span className="text-slate-400 text-xs">{expanded === siswa.siswa_id ? "▲" : "▼"}</span>
                </div>
              </div>

              {expanded === siswa.siswa_id && (
                <div className="border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-700/50">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium text-slate-600 dark:text-slate-300">Materi</th>
                        <th className="text-left px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Sub-bab</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Benar/Total</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Skor</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Status</th>
                        <th className="text-center px-3 py-2 font-medium text-slate-600 dark:text-slate-300">Tanggal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {siswa.sesi?.map((s, i) => (
                        <tr key={i} className="hover:bg-white dark:hover:bg-slate-800 transition-colors">
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{s.materi_judul}</td>
                          <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{s.sub_materi_judul}</td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-semibold ${s.benar === s.total_soal ? "text-green-600" : s.benar > s.total_soal / 2 ? "text-blue-600" : "text-red-500"}`}>
                              {s.benar}/{s.total_soal}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`font-bold text-sm ${s.skor >= 70 ? "text-green-600" : s.skor >= 50 ? "text-yellow-600" : "text-red-500"}`}>
                              {s.skor}%
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {s.selesai
                              ? <span className="px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 rounded-full">Selesai</span>
                              : <span className="px-2 py-0.5 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 rounded-full">Belum</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center text-slate-400">
                            {s.dikerjakan_at?.slice(0, 10) || "–"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tab LKPD ────────────────────────────────────────────────────────────────
function TabLkpd({ materiList }) {
  const navigate = useNavigate();
  const [filterMateri, setFilterMateri] = useState(materiList[0]?.id ? String(materiList[0].id) : "");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchData = (mid) => {
    if (!mid) return;
    setLoading(true);
    api.get(`/lkpd/laporan/${mid}`)
      .then(r => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (materiList.length > 0) {
      const mid = filterMateri || materiList[0]?.id;
      if (mid) { setFilterMateri(String(mid)); fetchData(mid); }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materiList.length]);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const rows = [["No","Nama","Email","LKPD","Status","Nilai","Keruntutan","Argumen","Kesimpulan","Feedback","Tanggal Kumpul"]];
    let no = 1;
    data.lkpd_list?.forEach(lkpd => {
      lkpd.per_siswa?.forEach(s => {
        rows.push([
          no++, s.nama, s.email, lkpd.judul,
          s.status, s.nilai ?? "–",
          s.rubrik_keruntutan ?? "–", s.rubrik_argumentasi ?? "–", s.rubrik_kesimpulan ?? "–",
          s.feedback_guru ?? "–",
          s.dikumpulkan_at?.slice(0,10) || "–",
        ]);
      });
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [5,20,25,30,15,8,10,10,10,40,14].map(w=>({wch:w}));
    XLSX.utils.book_append_sheet(wb, ws, "LKPD");
    XLSX.writeFile(wb, `lkpd_${filterMateri}.xlsx`);
  };

  const STATUS_CFG = {
    belum: { label:"Belum", color:"bg-slate-100 text-slate-500" },
    draft: { label:"Draf", color:"bg-slate-100 text-slate-600" },
    dikumpulkan: { label:"Menunggu Penilaian", color:"bg-amber-100 text-amber-700" },
    dinilai: { label:"Sudah Dinilai", color:"bg-green-100 text-green-700" },
  };

  return (
    <div className="space-y-5">
      {/* Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-64 text-sm" value={filterMateri}
          onChange={e => { setFilterMateri(e.target.value); fetchData(e.target.value); }}>
          <option value="">Pilih Materi</option>
          {materiList.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
        </select>
        {data && (
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {data.total_lkpd} LKPD · {data.total_siswa} siswa
          </span>
        )}
        <button onClick={exportExcel} disabled={!data}
          className="flex items-center gap-2 text-sm font-medium px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors ml-auto disabled:opacity-40">
          <FileSpreadsheet size={15} /> Export Excel
        </button>
      </div>

      {loading && <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div>}

      {!loading && data && data.lkpd_list?.length === 0 && (
        <div className="card p-12 text-center text-slate-400">
          Belum ada LKPD untuk materi ini. Tambahkan LKPD di menu Kelola Materi.
        </div>
      )}

      {!loading && data && data.lkpd_list?.map(lkpd => (
        <div key={lkpd.lkpd_id} className="card overflow-hidden">
          {/* Header LKPD */}
          <div className="flex items-center justify-between gap-4 px-5 py-4 bg-teal-50 dark:bg-teal-900/20 border-b border-teal-100 dark:border-teal-800">
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                LKPD {lkpd.urutan + 1}: {lkpd.judul}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {lkpd.per_siswa.filter(s=>s.status==="dinilai").length} dinilai ·{" "}
                {lkpd.per_siswa.filter(s=>s.status==="dikumpulkan").length} menunggu penilaian ·{" "}
                {lkpd.per_siswa.filter(s=>s.status==="belum"||s.status==="draft").length} belum kumpul
              </p>
            </div>
            <button
              onClick={() => navigate(`/guru/lkpd/${lkpd.lkpd_id}/penilaian`)}
              className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 bg-teal-500 hover:bg-teal-600 text-white rounded-lg transition-colors flex-shrink-0"
            >
              Nilai Siswa →
            </button>
          </div>

          {/* Tabel per siswa */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600 dark:text-slate-300">Siswa</th>
                  <th className="text-center px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Status</th>
                  <th className="text-center px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Nilai</th>
                  <th className="text-center px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Keruntutan</th>
                  <th className="text-center px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Argumen</th>
                  <th className="text-center px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Kesimpulan</th>
                  <th className="text-left px-3 py-2.5 font-medium text-slate-600 dark:text-slate-300">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {lkpd.per_siswa.map((s, i) => {
                  const st = STATUS_CFG[s.status] || STATUS_CFG.belum;
                  return (
                    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-700 dark:text-slate-200">{s.nama}</p>
                        <p className="text-slate-400">{s.email}</p>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${st.color}`}>{st.label}</span>
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold">
                        {s.nilai !== null && s.nilai !== undefined
                          ? <span className={s.nilai >= 70 ? "text-green-600" : "text-amber-600"}>{s.nilai}</span>
                          : <span className="text-slate-300">–</span>}
                      </td>
                      {["rubrik_keruntutan","rubrik_argumentasi","rubrik_kesimpulan"].map(k => (
                        <td key={k} className="px-3 py-2.5 text-center">
                          {s[k] ? <span className="font-semibold text-primary-600">{s[k]}/5</span> : <span className="text-slate-300">–</span>}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                        {s.feedback_guru || <span className="text-slate-300">–</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────
export default function LaporanSiswa() {
  const [tab, setTab] = useState("rekap");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMateri, setFilterMateri] = useState("");
  const [detailSiswaId, setDetailSiswaId] = useState(null);
  const [exporting, setExporting] = useState(false);

  const fetchRekap = (mid = "") => {
    setLoading(true);
    api.get(mid ? `/laporan/siswa?materi_id=${mid}` : "/laporan/siswa")
      .then(r => setData(r.data)).finally(() => setLoading(false));
  };
  useEffect(() => { fetchRekap(); }, []);

  const handleExportSemua = async () => {
    setExporting(true);
    try {
      const wb = await exportSemuaData(data?.materi_list || []);

      // Sheet 4: Riwayat LOGI per siswa (detail — per interaksi)
      const logiRes = await api.get("/laporan/logi-per-siswa");
      const sh4 = [[
        "No", "Nama Siswa", "Email", "Materi", "Soal ID", "Pertanyaan Soal", "Tipe Soal",
        "Level", "Indikator", "Jawaban Salah Siswa",
        "LOGI — Respon Pertama (Hint)", "LOGI — Refleksi",
        "Ada Tanya Lanjutan?", "Jumlah Tanya Lanjutan",
        "Tanya #1 (Siswa)", "Jawab #1 (LOGI)",
        "Tanya #2 (Siswa)", "Jawab #2 (LOGI)",
        "Waktu"
      ]];
      let no4 = 1;
      logiRes.data.data?.forEach(siswa => {
        siswa.interaksi?.forEach(item => {
          const p = item.percakapan_lanjutan || [];
          sh4.push([
            no4++, siswa.nama, siswa.email, item.materi_judul,
            item.soal_id, item.soal_pertanyaan, item.soal_tipe,
            item.soal_level_label || `L${item.soal_level}`,
            item.soal_indikator || "–",
            item.jawaban_salah_siswa || "–",
            item.logi_hint || "–",
            item.logi_refleksi || "–",
            item.ada_tanya_lanjutan ? "Ya" : "Tidak",
            item.jumlah_tanya_lanjutan,
            p[0]?.siswa_tanya || "–", p[0]?.logi_jawab || "–",
            p[1]?.siswa_tanya || "–", p[1]?.logi_jawab || "–",
            item.waktu || "–",
          ]);
        });
      });
      const ws4 = XLSX.utils.aoa_to_sheet(sh4);
      ws4["!cols"] = [6, 18, 22, 20, 8, 50, 14, 12, 14, 25, 70, 60, 12, 10, 50, 70, 50, 70, 20].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws4, "Riwayat LOGI");

      // Sheet 5: Distribusi level quiz per siswa
      const rekapRes = await api.get("/laporan/siswa");
      const sh5 = [["No", "Nama", "Email", "Materi", "Level Quiz Akhir", "Skor Quiz (%)", "LOGI Digunakan", "Pre-test (%)", "Post-test (%)", "Delta", "N-Gain", "Kategori N-Gain"]];
      let no5 = 1;
      rekapRes.data.data?.forEach(s => {
        s.rekap.forEach(r => {
          const ng = r.ngain;
          const delta = r.pre_test_skor != null && r.post_test_skor != null ? r.post_test_skor - r.pre_test_skor : null;
          sh5.push([no5++, s.nama, s.email, r.materi_judul,
            r.quiz_level_akhir ?? "–", r.quiz_skor_akhir ?? "–", r.jumlah_hint_ai,
            r.pre_test_skor ?? "–", r.post_test_skor ?? "–",
            delta ?? "–", ng ?? "–", r.kategori_ngain ?? "–"]);
        });
      });
      const ws5 = XLSX.utils.aoa_to_sheet(sh5);
      ws5["!cols"] = sh5[0].map(h => ({ wch: Math.max(String(h).length + 2, 14) }));
      XLSX.utils.book_append_sheet(wb, ws5, "Quiz & Performa Lengkap");

      // Sheet 6: Latihan Tambahan per siswa (detail per soal)
      const latihanRes = await api.get("/laporan/siswa");
      const sh6 = [[
        "No", "Nama Siswa", "Email", "Materi",
        "Sesi Latihan Ke", "Percobaan Ke", "Selesai?",
        "Benar", "Total Soal", "Skor (%)",
        "Soal ID", "Tipe Soal", "Indikator", "Pertanyaan (ringkas)", "Jawaban Siswa", "Benar/Salah"
      ]];
      let no6 = 1;
      // Fetch detail per siswa satu-satu untuk latihan_sesi
      const siswaIds = latihanRes.data.data?.map(s => s.siswa_id) || [];
      for (const sid of siswaIds) {
        const detRes = await api.get(`/laporan/siswa/${sid}`).catch(() => null);
        if (!detRes) continue;
        const siswaInfo = detRes.data.siswa;
        detRes.data.detail?.forEach(m => {
          if (!m.latihan_sesi?.length) return;
          m.latihan_sesi.forEach(ls => {
            if (ls.detail_soal?.length) {
              ls.detail_soal.forEach(d => {
                sh6.push([
                  no6++, siswaInfo.nama, siswaInfo.email, m.materi_judul,
                  ls.sesi_ke, ls.percobaan_ke, ls.selesai ? "Ya" : "Tidak",
                  ls.benar, ls.total,
                  ls.total > 0 ? Math.round(ls.benar / ls.total * 100) : "–",
                  d.soal_id, d.tipe, d.indikator || "–",
                  d.pertanyaan?.slice(0, 80) || "–",
                  d.jawaban_siswa || "–",
                  d.benar ? "Benar" : "Salah"
                ]);
              });
            } else {
              sh6.push([
                no6++, siswaInfo.nama, siswaInfo.email, m.materi_judul,
                ls.sesi_ke, ls.percobaan_ke, ls.selesai ? "Ya" : "Tidak",
                ls.benar, ls.total,
                ls.total > 0 ? Math.round(ls.benar / ls.total * 100) : "–",
                "–", "–", "–", "–", "–", "–"
              ]);
            }
          });
        });
      }
      const ws6 = XLSX.utils.aoa_to_sheet(sh6);
      ws6["!cols"] = [6, 18, 22, 20, 10, 10, 10, 8, 8, 8, 8, 12, 16, 60, 30, 12].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws6, "Latihan Tambahan");

      // ── Sheet 7 & 8: Detail Soal Pre-Test & Post-Test per Siswa ──────────────
      // Keterangan kolom status: B = Benar, S = Salah, ½ = Benar (alasan kurang), – = Tidak dikerjakan
      const detailPrePostRes = await api.get("/laporan/prepost/detail").catch(() => null);
      if (detailPrePostRes) {
        for (const materi of detailPrePostRes.data) {
          // ── Sheet Pre-Test ──
          const jmlPre = materi.jumlah_soal_pre;
          const shPreHead = ["No", "Nama", "Email", "Nilai Pre-test (%)"];
          for (let n = 1; n <= jmlPre; n++) shPreHead.push(`No.${n}`);
          shPreHead.push("Benar", "Salah");
          const shPre = [shPreHead];
          // Baris keterangan
          shPre.push(["", "", "", "Keterangan: B=Benar  S=Salah  ½=Benar (alasan kurang)  –=Tidak dikerjakan"]);
          shPre.push([]); // baris kosong

          materi.siswa.forEach((s, i) => {
            if (s.pre_skor == null) return; // skip siswa yang belum mengerjakan
            const bStatusList = Object.values(s.pre_detail || {});
            const jmlBenar = bStatusList.filter(v => v === "B").length;
            const jmlSalah = bStatusList.filter(v => v === "S" || v === "½" || v === "–").length;
            const row = [i + 1, s.nama, s.email, s.pre_skor ?? "–"];
            for (let n = 1; n <= jmlPre; n++) {
              row.push(s.pre_detail?.[n] ?? "–");
            }
            row.push(jmlBenar, jmlSalah);
            shPre.push(row);
          });

          // Baris rata-rata
          const rataPreRow = ["", "Rata-rata kelas", "", ""];
          if (materi.siswa.some(s => s.pre_skor != null)) {
            const skorList = materi.siswa.filter(s => s.pre_skor != null).map(s => s.pre_skor);
            rataPreRow[3] = skorList.length ? Math.round(skorList.reduce((a, b) => a + b, 0) / skorList.length) : "–";
          }
          for (let n = 1; n <= jmlPre; n++) {
            const vals = materi.siswa.filter(s => s.pre_detail?.[n] != null).map(s => s.pre_detail[n]);
            const jmlB = vals.filter(v => v === "B").length;
            rataPreRow.push(vals.length ? `${jmlB}/${vals.length} B` : "–");
          }
          rataPreRow.push("", "");
          shPre.push([]);
          shPre.push(rataPreRow);

          const wsPreName = `Pre-Test ${materi.materi_judul.slice(0, 20)}`;
          const wsPre = XLSX.utils.aoa_to_sheet(shPre);
          wsPre["!cols"] = [{ wch: 6 }, { wch: 20 }, { wch: 24 }, { wch: 16 },
            ...Array(jmlPre).fill({ wch: 7 }), { wch: 8 }, { wch: 8 }];
          XLSX.utils.book_append_sheet(wb, wsPre, wsPreName);

          // ── Sheet Post-Test ──
          const jmlPost = materi.jumlah_soal_post;
          const shPostHead = ["No", "Nama", "Email", "Nilai Post-test (%)"];
          for (let n = 1; n <= jmlPost; n++) shPostHead.push(`No.${n}`);
          shPostHead.push("Benar", "Salah");
          const shPost = [shPostHead];
          shPost.push(["", "", "", "Keterangan: B=Benar  S=Salah  ½=Benar (alasan kurang)  –=Tidak dikerjakan"]);
          shPost.push([]);

          materi.siswa.forEach((s, i) => {
            if (s.post_skor == null) return;
            const bStatusList = Object.values(s.post_detail || {});
            const jmlBenar = bStatusList.filter(v => v === "B").length;
            const jmlSalah = bStatusList.filter(v => v === "S" || v === "½" || v === "–").length;
            const row = [i + 1, s.nama, s.email, s.post_skor ?? "–"];
            for (let n = 1; n <= jmlPost; n++) {
              row.push(s.post_detail?.[n] ?? "–");
            }
            row.push(jmlBenar, jmlSalah);
            shPost.push(row);
          });

          // Baris rata-rata
          const rataPostRow = ["", "Rata-rata kelas", "", ""];
          if (materi.siswa.some(s => s.post_skor != null)) {
            const skorList = materi.siswa.filter(s => s.post_skor != null).map(s => s.post_skor);
            rataPostRow[3] = skorList.length ? Math.round(skorList.reduce((a, b) => a + b, 0) / skorList.length) : "–";
          }
          for (let n = 1; n <= jmlPost; n++) {
            const vals = materi.siswa.filter(s => s.post_detail?.[n] != null).map(s => s.post_detail[n]);
            const jmlB = vals.filter(v => v === "B").length;
            rataPostRow.push(vals.length ? `${jmlB}/${vals.length} B` : "–");
          }
          rataPostRow.push("", "");
          shPost.push([]);
          shPost.push(rataPostRow);

          const wsPostName = `Post-Test ${materi.materi_judul.slice(0, 19)}`;
          const wsPost = XLSX.utils.aoa_to_sheet(shPost);
          wsPost["!cols"] = [{ wch: 6 }, { wch: 20 }, { wch: 24 }, { wch: 16 },
            ...Array(jmlPost).fill({ wch: 7 }), { wch: 8 }, { wch: 8 }];
          XLSX.utils.book_append_sheet(wb, wsPost, wsPostName);
        }
      }

      XLSX.writeFile(wb, `data_lengkap_siswa_${new Date().toISOString().slice(0,10)}.xlsx`);
    } catch (e) {
      console.error("Export error:", e);
    } finally {
      setExporting(false);
    }
  };

  if (detailSiswaId) {
    return <DetailSiswa siswaId={detailSiswaId} onBack={() => setDetailSiswaId(null)} />;
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Laporan Penelitian</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Rekap skor pre/post test, level quiz adaptif, dan penggunaan LOGI</p>
        </div>
        {/* Tombol Export Semua Data */}
        <button
          onClick={handleExportSemua}
          disabled={exporting}
          className="flex items-center gap-2 text-sm font-medium px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors disabled:opacity-50 shadow-sm"
        >
          <FileSpreadsheet size={16} />
          {exporting ? "Menyiapkan..." : "Export Semua Data (.xlsx)"}
        </button>
      </div>

      {/* Tab */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit mb-6">
        {[
          { key: "rekap",      label: "Rekap Siswa" },
          { key: "ngain",      label: "N-Gain" },
          { key: "latihan",    label: "Latihan Tambahan" },
          { key: "penguatan",  label: "Kuis Penguatan" },
          { key: "komprehensif", label: "Kuis Komprehensif" },
          { key: "lkpd",         label: "E-LKPD" },
          { key: "riwayat",    label: "Riwayat LOGI (Per Soal)" },
          { key: "insight",    label: "Insight & Rekomendasi" },
          { key: "hint",       label: "Analisis LOGI (Per Siswa)" },
        ].map(({ key, label }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab===key?"bg-white dark:bg-slate-700 shadow text-slate-800 dark:text-slate-100":"text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "rekap" && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select className="input w-64 text-sm" value={filterMateri}
              onChange={e => { setFilterMateri(e.target.value); fetchRekap(e.target.value); }}>
              <option value="">Semua Materi</option>
              {data?.materi_list.map(m => <option key={m.id} value={m.id}>{m.judul}</option>)}
            </select>
            <span className="text-sm text-slate-500 dark:text-slate-400">{data?.data.length || 0} siswa</span>
          </div>
          {loading ? <div className="flex justify-center py-12"><LoadingSpinner size="lg" /></div> : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm min-w-[600px]">
                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs">Siswa</th>
                    {data?.materi_list.map(m => (
                      <th key={m.id} className="text-center px-4 py-3 font-medium text-slate-600 dark:text-slate-300 text-xs min-w-[140px]">{m.judul}</th>
                    ))}
                    <th className="px-4 py-3 text-xs"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {data?.data.map(siswa => (
                    <BarisSiswa key={siswa.siswa_id} siswa={siswa} materi_list={data.materi_list} onDetail={setDetailSiswaId} />
                  ))}
                  {data?.data.length === 0 && <tr><td colSpan={99} className="px-4 py-12 text-center text-slate-400">Belum ada data siswa</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "ngain"      && <TabNGain      materiList={data?.materi_list || []} />}
      {tab === "latihan"    && <TabLatihan    materiList={data?.materi_list || []} />}
      {tab === "penguatan"  && <TabPenguatan  materiList={data?.materi_list || []} />}
      {tab === "komprehensif" && <TabKomprehensif materiList={data?.materi_list || []} />}
      {tab === "lkpd"         && <TabLkpd         materiList={data?.materi_list || []} />}
      {tab === "riwayat"    && <TabRiwayatAI  materiList={data?.materi_list || []} />}
      {tab === "insight"    && <TabInsight    materiList={data?.materi_list || []} />}
      {tab === "hint"       && <TabHintAI     materiList={data?.materi_list || []} />}
    </div>
  );
}
