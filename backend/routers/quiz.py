from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    Soal,
    QuizSession,
    JawabanSiswa,
    AIFeedback,
    HintCache,
    MasterySiswa,
    ProgressSiswa,
    SubMateri,
    KontenBlok,
    LoGiPercakapanCache,
    MateriKonteksCache,
)
from schemas.schemas import (
    MulaiQuizRequest,
    JawabSoalRequest,
    MintaHintRequest,
    SessionResponse,
    JawabanSiswaResponse,
    HintResponse,
)
from utils.auth import get_current_user
import os, openai, json, random
from dotenv import load_dotenv
from typing import List

try:
    from groq import Groq as GroqClient
    _GROQ_AVAILABLE = True
except ImportError:
    _GROQ_AVAILABLE = False

load_dotenv()
router = APIRouter(prefix="/quiz", tags=["Quiz"])

# ── Helper pemilih AI provider ─────────────────────────────────────────────
def _buat_ai_client():
    """
    Kembalikan (client, model, provider) berdasarkan API key yang tersedia.
    Prioritas: OpenAI → Groq.
    Raise ValueError jika tidak ada provider yang tersedia.
    """
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    groq_key   = os.getenv("GROQ_API_KEY",   "").strip()

    if openai_key and openai_key not in ("isi-nanti", ""):
        client = openai.OpenAI(api_key=openai_key)
        return client, "gpt-4o-mini", "openai"

    if _GROQ_AVAILABLE and groq_key and groq_key not in ("isi-nanti", ""):
        model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
        client = GroqClient(api_key=groq_key)
        return client, model, "groq"

    raise ValueError("Tidak ada AI provider yang tersedia (OpenAI / Groq)")


def _chat_completion(client, model: str, provider: str, messages: list, max_tokens: int, json_mode: bool = False) -> str:
    """
    Wrapper chat completion yang kompatibel dengan OpenAI dan Groq SDK.
    Groq tidak mendukung content array (vision) — gambar di-skip otomatis.
    Model openai/gpt-oss-120b tidak mendukung json_object mode.
    Mengembalikan string konten balasan.
    """
    # Model Groq yang tidak support json_object mode
    _NO_JSON_MODE_MODELS = {"openai/gpt-oss-120b"}

    if provider == "groq":
        # Groq: flatten semua content array → teks saja (Groq belum support vision)
        plain_messages = []
        for msg in messages:
            content = msg["content"]
            if isinstance(content, list):
                # Gabung semua blok teks, abaikan gambar
                teks = " ".join(
                    blok["text"] for blok in content if blok.get("type") == "text"
                )
                plain_messages.append({"role": msg["role"], "content": teks})
            else:
                plain_messages.append(msg)

        kwargs = {"model": model, "messages": plain_messages, "max_tokens": max_tokens}
        # Hanya aktifkan json_object jika model mendukungnya
        if json_mode and model not in _NO_JSON_MODE_MODELS:
            kwargs["response_format"] = {"type": "json_object"}
        resp = client.chat.completions.create(**kwargs)
    else:
        # OpenAI — kirim apa adanya (mendukung vision)
        kwargs = {"model": model, "messages": messages, "max_tokens": max_tokens}
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        resp = client.chat.completions.create(**kwargs)

    return resp.choices[0].message.content or ""
# ──────────────────────────────────────────────────────────────────────────

MAX_PERCOBAAN = 2       # L2 dan L3: 2 percobaan
MAX_PERCOBAAN_BF = 1   # BF (Benar/Salah): 1 percobaan, langsung kunci
BATAS_NAIK = 70        # S > 70% → Level 3 (Sulit)
BATAS_TURUN = 30        # S < 30% → Level 1 (Rendah); 30% ≤ S ≤ 70% → Level 2 (Sedang)
MAX_ULANGI_L2 = 0      # tidak ada pengulangan L2

def hitung_skor(session_id: int, level: int, db: Session) -> int:
    jawaban = (
        db.query(JawabanSiswa)
        .filter(
            JawabanSiswa.session_id == session_id,
            JawabanSiswa.level == level
        )
        .all()
    )

    if not jawaban:
        return 0

    soal_ids = set(j.soal_id for j in jawaban)

    total_poin = 0
    dapat_poin = 0

    for soal_id in soal_ids:
        soal = db.query(Soal).filter(Soal.id == soal_id).first()

        # Skip soal tier 2
        if not soal or soal.tier == 2:
            continue

        total_poin += soal.poin

        # Cek jawaban tier 1
        percobaan_tier1 = [j for j in jawaban if j.soal_id == soal.id]
        tier1_benar = any(j.adalah_benar for j in percobaan_tier1)

        if soal.tier2:
            # Cek jawaban tier 2
            percobaan_tier2 = [
                j for j in jawaban if j.soal_id == soal.tier2.id
            ]
            tier2_benar = any(j.adalah_benar for j in percobaan_tier2)

            # Two-tier Diagnostic Test
            if tier1_benar and tier2_benar:
                # Benar + alasan benar
                dapat_poin += soal.poin

            elif tier1_benar and not tier2_benar:
                # Benar + alasan salah
                dapat_poin += soal.poin * 0.5

            # Salah + alasan benar = 0
            # Salah + alasan salah = 0

        else:
            # Soal biasa
            if tier1_benar:
                dapat_poin += soal.poin

    return int((dapat_poin / total_poin) * 100) if total_poin > 0 else 0

def get_soal_level(materi_id: int, level: int, db: Session, sub_materi_id: int = None) -> List[Soal]:
    query = db.query(Soal).filter(
        Soal.materi_id == materi_id,
        Soal.level == level,
        Soal.kategori == "adaptive",
        Soal.tier != 2,
    )
    if sub_materi_id:
        query = query.filter(Soal.sub_materi_id == sub_materi_id)
    soal = query.all()
    random.shuffle(soal)
    return soal

def update_mastery(siswa_id: int, materi_id: int, skor: int, db: Session):
    mastery = (
        db.query(MasterySiswa)
        .filter(MasterySiswa.siswa_id == siswa_id, MasterySiswa.materi_id == materi_id)
        .first()
    )
    if mastery:
        total = mastery.total_quiz + 1
        rata = int(((mastery.skor_rata * mastery.total_quiz) + skor) / total)
        mastery.skor_rata = rata
        mastery.total_quiz = total
    else:
        db.add(
            MasterySiswa(
                siswa_id=siswa_id, materi_id=materi_id, skor_rata=skor, total_quiz=1
            )
        )
    db.commit()

def _update_progress(siswa_id, materi_id, field, db):
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == siswa_id, ProgressSiswa.materi_id == materi_id
        )
        .first()
    )
    if not progress:
        progress = ProgressSiswa(siswa_id=siswa_id, materi_id=materi_id)
        db.add(progress)
    setattr(progress, field, True)
    db.commit()

def evaluasi_jawaban(soal: Soal, jawaban_raw: str, db: Session) -> bool:
    if soal.tipe == "pg":
        pilihan_benar = next((p for p in soal.pilihan if p.adalah_benar), None)
        if not pilihan_benar:
            return False
        return str(jawaban_raw).strip() == str(pilihan_benar.id)
    elif soal.tipe == "bf":
        if not soal.jawaban_bf:
            return False
        jawaban_benar = soal.jawaban_bf[0].jawaban_benar
        return str(jawaban_raw).strip().lower() in (
            ["true", "benar"] if jawaban_benar else ["false", "salah"]
        )
    elif soal.tipe == "isian":
        from utils.evaluasi_isian import evaluasi_isian
        return evaluasi_isian(soal, jawaban_raw)
    elif soal.tipe == "jodoh":
        from utils.evaluasi_jodoh import evaluasi_jodoh
        return evaluasi_jodoh(soal, jawaban_raw)
    elif soal.tipe == "drag_drop":
        try:
            # jawaban_raw: JSON array of id in student's order e.g. [3,1,2,4]
            urutan_siswa = json.loads(jawaban_raw)
            # urutan_benar sorted by urutan_benar field gives correct id sequence
            langkah_benar = sorted(soal.langkah_drag_drop, key=lambda l: l.urutan_benar)
            id_benar = [l.id for l in langkah_benar]
            return list(urutan_siswa) == id_benar
        except:
            return False
    return False

def _sanitasi_input(teks: str, max_len: int = 500) -> str:
    """Strip karakter kontrol dan batasi panjang untuk mencegah prompt injection."""
    if not teks:
        return ""
    # Hapus karakter kontrol kecuali newline dan tab
    import re
    teks = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', '', teks)
    # Batasi panjang
    return teks[:max_len].strip()

def _bersihkan_output_ai(teks: str) -> str:
    """
    Hapus karakter dari aksara asing (CJK, Arab, dll.) yang mungkin
    disisipkan model Qwen/model lain ke dalam teks Indonesia.
    Pertahankan: Latin, angka, tanda baca umum, dan karakter Indonesia.
    """
    import re
    if not teks:
        return ""
    # Hapus blok Unicode CJK (China/Jepang/Korea) — ganti dengan spasi agar teks tidak tersambung
    teks = re.sub(
        r'[\u2E80-\u2EFF\u2F00-\u2FDF\u3000-\u303F\u3040-\u309F'
        r'\u30A0-\u30FF\u3100-\u312F\u3130-\u318F\u3190-\u319F'
        r'\u31A0-\u31BF\u31C0-\u31EF\u31F0-\u31FF\u3200-\u32FF'
        r'\u3300-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA48F'
        r'\uA490-\uA4CF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F]+',
        ' ', teks
    )
    # Hapus blok Arab/Ibrani/Thailand/dll. yang tidak relevan
    teks = re.sub(r'[\u0600-\u06FF\u0750-\u077F\u0E00-\u0E7F]+', ' ', teks)
    # Bersihkan spasi ganda yang tersisa
    teks = re.sub(r'  +', ' ', teks)
    return teks.strip()

def _hash_konten_soal(soal: Soal) -> str:
    """
    Buat SHA-256 hash dari konten soal (pertanyaan + pilihan/kunci).
    Dipakai sebagai cache key — otomatis invalid jika guru ubah soal.
    """
    import hashlib, re as _re
    bagian = [soal.pertanyaan or ""]
    if soal.tipe and soal.tipe.value == "pg":
        for p in sorted(soal.pilihan, key=lambda x: x.id):
            bagian.append(f"{p.teks_pilihan}|{p.adalah_benar}")
    elif soal.tipe and soal.tipe.value == "isian":
        for j in soal.jawaban_isian:
            bagian.append(j.kunci_jawaban)
    elif soal.tipe and soal.tipe.value == "bf":
        for j in soal.jawaban_bf:
            bagian.append(str(j.jawaban_benar))
    elif soal.tipe and soal.tipe.value == "jodoh":
        for p in sorted(soal.pasangan_jodoh, key=lambda x: x.id):
            bagian.append(f"{p.kolom_kiri}|{p.kolom_kanan}")
    elif soal.tipe and soal.tipe.value == "drag_drop":
        for l in sorted(soal.langkah_drag_drop, key=lambda x: x.urutan_benar):
            bagian.append(f"{l.teks}|{l.urutan_benar}")
    konten = "||".join(bagian)
    return hashlib.sha256(konten.encode("utf-8")).hexdigest()

def _ambil_soal_tier1(soal: Soal, db: Session) -> Soal | None:
    """Jika soal adalah tier 2, kembalikan soal induk (tier 1). Else None."""
    if soal.tier == 2 and soal.parent_soal_id:
        return db.query(Soal).filter(Soal.id == soal.parent_soal_id).first()
    return None

def _ambil_jawaban_tier1_siswa(soal: Soal, session_id: int, level: int, db: Session) -> str | None:
    """
    Ambil jawaban siswa pada soal tier 1 yang berkaitan.
    Berguna untuk AI hint tier 2 agar tahu pilihan siswa di soal utama.
    """
    if soal.tier != 2 or not soal.parent_soal_id:
        return None
    # Ambil jawaban terakhir siswa pada soal induk
    jawaban = (
        db.query(JawabanSiswa)
        .filter(
            JawabanSiswa.session_id == session_id,
            JawabanSiswa.soal_id == soal.parent_soal_id,
            JawabanSiswa.level == level,
        )
        .order_by(JawabanSiswa.percobaan_ke.desc())
        .first()
    )
    if not jawaban:
        return None
    # Resolve teks jawaban dari id pilihan jika PG
    soal_tier1 = db.query(Soal).filter(Soal.id == soal.parent_soal_id).first()
    if soal_tier1 and soal_tier1.tipe == "pg":
        try:
            pilihan = next(
                (p for p in soal_tier1.pilihan if str(p.id) == str(jawaban.jawaban_raw)),
                None
            )
            if pilihan:
                return pilihan.teks_pilihan or f"[pilihan bergambar id={pilihan.id}]"
        except Exception:
            pass
    return jawaban.jawaban_raw


def _ambil_konteks_materi(soal: Soal, db: Session) -> str | None:
    """
    Kumpulkan konteks materi dari sub_materi yang terkait soal.
    Hasil di-cache ke tabel materi_konteks_cache — build sekali, pakai berkali-kali.
    Cache diinvalidasi otomatis via trigger dari materi.py saat konten blok diupdate.
    """
    if not soal.sub_materi_id:
        return None

    # ── Cek cache dulu ──────────────────────────────────────────────────────
    cached = (
        db.query(MateriKonteksCache)
        .filter(MateriKonteksCache.sub_materi_id == soal.sub_materi_id)
        .first()
    )
    if cached:
        return cached.konteks_teks

    # ── Build konteks dari blok ─────────────────────────────────────────────
    import re

    sub = db.query(SubMateri).filter(SubMateri.id == soal.sub_materi_id).first()
    if not sub:
        return None

    bloks = (
        db.query(KontenBlok)
        .filter(KontenBlok.sub_materi_id == soal.sub_materi_id)
        .order_by(KontenBlok.urutan)
        .all()
    )

    bagian = []

    for blok in bloks:
        if blok.tipe == "teks" and blok.konten:
            teks_bersih = re.sub(r"<[^>]+>", " ", blok.konten)
            teks_bersih = re.sub(r"\s+", " ", teks_bersih).strip()
            if teks_bersih:
                bagian.append(teks_bersih)

        elif blok.tipe == "pdf" and blok.teks_ekstrak:
            from utils.media_describer import deskripsikan_pdf_dari_teks
            bagian.append(deskripsikan_pdf_dari_teks(blok.teks_ekstrak, sub.judul))

        elif blok.tipe == "gambar" and blok.url:
            from utils.media_describer import ambil_deskripsi_atau_fallback
            deskripsi = ambil_deskripsi_atau_fallback(blok.url, blok.keterangan, db)
            if deskripsi:
                teks_gambar = deskripsi
                if blok.keterangan:
                    teks_gambar = f"{blok.keterangan} — {deskripsi}"
                bagian.append(f"[Gambar materi]\n{teks_gambar}")
            elif blok.keterangan:
                bagian.append(f"[Gambar materi: {blok.keterangan}]")

    if not bagian:
        return None

    MAX_TOTAL = 4000
    hasil = f"Sub Materi: {sub.judul}\n\n" + "\n\n".join(bagian)
    if len(hasil) > MAX_TOTAL:
        hasil = hasil[:MAX_TOTAL] + "\n\n[... konten terpotong ...]"

    # ── Simpan ke cache ──────────────────────────────────────────────────────
    from sqlalchemy.exc import IntegrityError
    try:
        db.add(MateriKonteksCache(
            sub_materi_id=soal.sub_materi_id,
            konteks_teks=hasil,
        ))
        db.commit()
    except IntegrityError:
        db.rollback()
        # Race: thread lain sudah menyimpan → ambil dari DB
        cached = db.query(MateriKonteksCache).filter(
            MateriKonteksCache.sub_materi_id == soal.sub_materi_id
        ).first()
        if cached:
            return cached.konteks_teks

    return hasil

def _bangun_kunci_jawaban(soal: Soal) -> str:
    """Ekstrak kunci jawaban dari soal dalam format teks untuk dikonsumsi AI."""
    if soal.tipe == "pg":
        pilihan_benar = next((p for p in soal.pilihan if p.adalah_benar), None)
        if pilihan_benar:
            bagian = []
            if pilihan_benar.teks_pilihan:
                bagian.append(pilihan_benar.teks_pilihan)
            if pilihan_benar.gambar_url:
                bagian.append(f"[lihat gambar pilihan benar]")
            return " — ".join(bagian) if bagian else "(tidak diketahui)"
        return "(tidak diketahui)"
    elif soal.tipe == "bf":
        if soal.jawaban_bf:
            return "Benar" if soal.jawaban_bf[0].jawaban_benar else "Salah"
        return "(tidak diketahui)"
    elif soal.tipe == "isian":
        if soal.jawaban_isian:
            from utils.evaluasi_isian import format_kunci_untuk_tampil
            return format_kunci_untuk_tampil(soal.jawaban_isian[0].kunci_jawaban)
        return "(tidak diketahui)"
    elif soal.tipe == "jodoh":
        if soal.pasangan_jodoh:
            baris = []
            for i, p in enumerate(soal.pasangan_jodoh):
                kiri = p.kolom_kiri or f"[gambar kiri {i+1}]"
                kanan = p.kolom_kanan or f"[gambar kanan {i+1}]"
                baris.append(f"{kiri} → {kanan}")
            return "Pasangan yang benar: " + ", ".join(baris)
        return "(tidak diketahui)"
    elif soal.tipe == "drag_drop":
        if soal.langkah_drag_drop:
            langkah = sorted(soal.langkah_drag_drop, key=lambda l: l.urutan_benar)
            baris = []
            for i, l in enumerate(langkah):
                label = l.teks or f"[gambar langkah {i+1}]"
                baris.append(f"{i+1}. {label}")
            return "Urutan yang benar:\n" + "\n".join(baris)
        return "(tidak diketahui)"
    return "(tidak diketahui)"

def _bangun_konteks_soal(soal: Soal, db: Session = None) -> list:
    """
    Bangun daftar content block.
    - Jika db tersedia: gambar di soal digantikan deskripsi teks dari MediaCache/Gemini
    - Gambar tetap disertakan sebagai image_url untuk provider yang support vision (OpenAI)
    - Untuk Groq: _chat_completion akan skip image_url, tapi teks deskripsi sudah ada
    """
    MAP_TIPE = {
        "pg": "Pilihan Ganda",
        "bf": "Benar/Salah",
        "isian": "Isian Singkat",
        "jodoh": "Menjodohkan",
        "drag_drop": "Drag & Drop (Susun Urutan)",
    }
    MAP_LEVEL = {
        1: "Level 1 – Rendah",
        2: "Level 2 – Sedang",
        3: "Level 3 – Sulit",
    }
    MAP_INDIKATOR = {
        "keruntutan": "Keruntutan Berpikir – siswa menyusun langkah secara berurutan dan logis",
        "argumentasi": "Argumentasi – siswa memberikan alasan yang tepat atas pilihannya",
        "kesimpulan": "Penarikan Kesimpulan – siswa menarik kesimpulan dari informasi yang ada",
    }

    tipe_label = MAP_TIPE.get(soal.tipe, soal.tipe)
    level_label = MAP_LEVEL.get(soal.level, f"Level {soal.level}" if soal.level else "Tidak diketahui")
    indikator_label = (
        MAP_INDIKATOR.get(soal.indikator, soal.indikator)
        if soal.indikator else "Tidak dispesifikasi"
    )

    opsi_teks = ""
    if soal.tipe == "pg" and soal.pilihan:
        baris = []
        for i, p in enumerate(soal.pilihan):
            label = chr(65 + i)
            if p.teks_pilihan and p.gambar_url:
                baris.append(f"  {label}. {p.teks_pilihan} [+ ada gambar, lihat di bawah]")
            elif p.teks_pilihan:
                baris.append(f"  {label}. {p.teks_pilihan}")
            elif p.gambar_url:
                baris.append(f"  {label}. [hanya gambar, lihat di bawah]")
        opsi_teks = "\nOpsi jawaban:\n" + "\n".join(baris)

    elif soal.tipe == "bf":
        opsi_teks = "\nOpsi: Benar / Salah"

    elif soal.tipe == "jodoh" and soal.pasangan_jodoh:
        kiri_list, kanan_list = [], []
        for i, p in enumerate(soal.pasangan_jodoh):
            kiri_list.append(p.kolom_kiri or f"[gambar kiri {i+1}]")
            kanan_list.append(p.kolom_kanan or f"[gambar kanan {i+1}]")
        opsi_teks = (
            f"\nKolom kiri (urutan asli): {', '.join(kiri_list)}"
            f"\nKolom kanan (diacak): {', '.join(kanan_list)}"
        )

    elif soal.tipe == "drag_drop" and soal.langkah_drag_drop:
        langkah = sorted(soal.langkah_drag_drop, key=lambda l: l.urutan_benar)
        baris = [
            f"  - {l.teks or f'[gambar langkah {i+1}]'}"
            for i, l in enumerate(langkah)
        ]
        opsi_teks = "\nLangkah-langkah (diacak ke siswa):\n" + "\n".join(baris)

    teks_utama = (
        f"=== KONTEKS SOAL ===\n"
        f"Tipe soal   : {tipe_label}\n"
        f"Level kuis  : {level_label}\n"
        f"Indikator   : {indikator_label}\n"
        f"\n=== PERTANYAAN ===\n"
        f"{soal.pertanyaan}"
        f"{opsi_teks}"
    )

    content_blocks: list = [{"type": "text", "text": teks_utama}]

    if soal.gambar_url:
        # Tambah deskripsi teks dulu (untuk provider tanpa vision)
        if db:
            from utils.media_describer import ambil_deskripsi_atau_fallback
            deskripsi = ambil_deskripsi_atau_fallback(soal.gambar_url, None, db)
            if deskripsi:
                content_blocks.append({"type": "text", "text": f"[Deskripsi gambar soal: {deskripsi}]"})
        content_blocks.append({
            "type": "image_url",
            "image_url": {"url": soal.gambar_url},
        })
        content_blocks.append({
            "type": "text",
            "text": "[Gambar di atas adalah bagian dari pertanyaan soal.]",
        })

    if soal.tipe == "pg":
        for i, p in enumerate(soal.pilihan):
            if p.gambar_url:
                if db:
                    from utils.media_describer import ambil_deskripsi_atau_fallback
                    deskripsi = ambil_deskripsi_atau_fallback(p.gambar_url, None, db)
                    if deskripsi:
                        content_blocks.append({"type": "text", "text": f"[Deskripsi gambar pilihan {chr(65+i)}: {deskripsi}]"})
                content_blocks.append({"type": "text", "text": f"[Gambar untuk pilihan {chr(65+i)}:]"})
                content_blocks.append({"type": "image_url", "image_url": {"url": p.gambar_url}})

    elif soal.tipe == "jodoh" and soal.pasangan_jodoh:
        for i, p in enumerate(soal.pasangan_jodoh):
            if p.kolom_kiri_gambar:
                if db:
                    from utils.media_describer import ambil_deskripsi_atau_fallback
                    deskripsi = ambil_deskripsi_atau_fallback(p.kolom_kiri_gambar, None, db)
                    if deskripsi:
                        content_blocks.append({"type": "text", "text": f"[Deskripsi gambar kolom kiri pasangan {i+1}: {deskripsi}]"})
                content_blocks.append({
                    "type": "text",
                    "text": f"[Gambar kolom kiri pasangan {i+1}:]",
                })
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": p.kolom_kiri_gambar},
                })
            if p.kolom_kanan_gambar:
                if db:
                    from utils.media_describer import ambil_deskripsi_atau_fallback
                    deskripsi = ambil_deskripsi_atau_fallback(p.kolom_kanan_gambar, None, db)
                    if deskripsi:
                        content_blocks.append({"type": "text", "text": f"[Deskripsi gambar kolom kanan pasangan {i+1}: {deskripsi}]"})
                content_blocks.append({
                    "type": "text",
                    "text": f"[Gambar kolom kanan pasangan {i+1}:]",
                })
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": p.kolom_kanan_gambar},
                })

    elif soal.tipe == "drag_drop" and soal.langkah_drag_drop:
        langkah = sorted(soal.langkah_drag_drop, key=lambda l: l.urutan_benar)
        for i, l in enumerate(langkah):
            if l.gambar_url:
                if db:
                    from utils.media_describer import ambil_deskripsi_atau_fallback
                    deskripsi = ambil_deskripsi_atau_fallback(l.gambar_url, l.teks, db)
                    if deskripsi:
                        content_blocks.append({"type": "text", "text": f"[Deskripsi gambar langkah {i+1}: {deskripsi}]"})
                content_blocks.append({
                    "type": "text",
                    "text": f"[Gambar langkah {i+1}{': ' + l.teks if l.teks else ''}:]",
                })
                content_blocks.append({
                    "type": "image_url",
                    "image_url": {"url": l.gambar_url},
                })

    return content_blocks

def panggil_ai_hint(
    soal: Soal,
    jawaban_siswa: str,
    percobaan_ke: int = 2,
    konteks_materi: str | None = None,
    soal_tier1: Soal | None = None,
    jawaban_tier1_siswa: str | None = None,
    mode_klarifikasi: bool = False,
    db: Session | None = None,
) -> dict:
    """
    Panggil GPT untuk menghasilkan:
    1. hint   — arahan menuju jawaban benar (tidak menyebut jawaban)
    2. refleksi — satu pertanyaan refleksi sesuai indikator logical thinking

    Indikator → jenis refleksi:
    - keruntutan  : mendorong siswa mengidentifikasi informasi & akar masalah
    - argumentasi : mendorong siswa menjelaskan alasan pilihannya secara logis
    - kesimpulan  : mendorong siswa mengevaluasi strategi yang dipilih
    - (kosong)    : refleksi umum

    Return: {"hint": str, "refleksi": str}
    """
    is_tier2 = soal.tier == 2 and soal_tier1 is not None

    REFLEKSI_PROMPT = {
        "keruntutan": (
            "Buat satu pertanyaan refleksi yang mengajak siswa mengidentifikasi informasi penting "
            "dalam soal dan memahami akar masalahnya. "
            "Contoh: 'Informasi apa saja yang tersedia di soal ini?' atau 'Apa masalah utama yang perlu diselesaikan?'"
        ),
        "argumentasi": (
            "Buat satu pertanyaan refleksi yang mendorong siswa menjelaskan alasan di balik pilihannya. "
            "Contoh: 'Kenapa kamu memilih jawaban itu?' atau 'Apa yang bikin kamu yakin pilihan itu paling tepat?'"
        ),
        "kesimpulan": (
            "Buat satu pertanyaan refleksi yang mengajak siswa mengevaluasi pendekatannya. "
            "Contoh: 'Apakah cara yang kamu pilih sudah paling efisien?' atau 'Ada cara lain yang mungkin lebih pas?'"
        ),
    }
    if is_tier2:
        refleksi_instruksi = (
            "Buat satu pertanyaan refleksi yang mendorong siswa mengembangkan argumennya. "
            "Contoh: 'Bukti atau prinsip apa yang mendukung alasanmu?' "
            "atau 'Bagaimana kamu menjelaskan hubungan antara pilihanmu dan alasan yang kamu berikan?'"
        )
    else:
        refleksi_instruksi = REFLEKSI_PROMPT.get(
            str(soal.indikator.value if hasattr(soal.indikator, 'value') else soal.indikator) if soal.indikator else "",
            "Buat satu pertanyaan refleksi umum yang mengajak siswa berpikir lebih dalam tentang konsep di balik soal ini.",
        )

    # Cek apakah ada provider yang tersedia
    _no_provider = (
        (not os.getenv("OPENAI_API_KEY", "").strip() or os.getenv("OPENAI_API_KEY", "").strip() in ("isi-nanti", ""))
        and (not _GROQ_AVAILABLE or not os.getenv("GROQ_API_KEY", "").strip() or os.getenv("GROQ_API_KEY", "").strip() in ("isi-nanti", ""))
    )
    if _no_provider:
        # Tidak ada API key — kembalikan fallback langsung
        if mode_klarifikasi:
            return {
                "hint": "Jawaban kamu belum tepat kali ini. Coba pikirkan lagi apakah pernyataan itu selalu berlaku — mungkin ada kondisi tertentu yang perlu dipertimbangkan.",
                "refleksi": "Asumsi apa yang kamu pegang tadi? Apakah asumsi itu selalu berlaku?",
            }
        fallback_map = {
            "pg": "Coba baca ulang setiap pilihan dan eliminasi yang paling tidak sesuai. Kamu pasti bisa mempersempit pilihannya!",
            "bf": "Pikirkan kembali — apakah ini berlaku di semua kondisi, atau ada pengecualiannya?",
            "isian": "Ingat-ingat istilah kunci dari materi. Perhatikan juga konteks kalimatnya.",
            "jodoh": "Mulai dari pasangan yang paling kamu yakin dulu, sisanya akan lebih mudah.",
            "drag_drop": "Tentukan dulu langkah yang paling logis untuk dilakukan pertama, lalu ikuti alurnya.",
        }
        return {
            "hint": fallback_map.get(soal.tipe, "Coba baca soal lagi dengan pelan dan pikirkan konsep dasarnya."),
            "refleksi": "Dari soal ini, konsep apa yang bisa kamu hubungkan dengan materi?",
        }

    try:
        client, model, provider = _buat_ai_client()

        kunci = _bangun_kunci_jawaban(soal)
        konteks_blocks = _bangun_konteks_soal(soal, db)

        tier1_konteks_teks = ""
        if is_tier2:
            kunci_tier1 = _bangun_kunci_jawaban(soal_tier1)
            # Deskripsi soal tier 1
            tier1_konteks_teks = (
                f"=== KONTEKS SOAL UTAMA (Tier 1 — sudah dijawab siswa) ===\n"
                f"Pertanyaan  : {soal_tier1.pertanyaan}\n"
                f"Tipe        : {soal_tier1.tipe}\n"
                f"Jawaban siswa pada soal utama: {jawaban_tier1_siswa or '(tidak diketahui)'}\n"
                f"Jawaban benar soal utama (RAHASIA): {kunci_tier1}\n\n"
                f"=== SOAL ALASAN (Tier 2 — sedang dikerjakan siswa) ==="
            )
            # Insert konteks tier 1 sebelum blok soal tier 2
            konteks_blocks.insert(0, {"type": "text", "text": tier1_konteks_teks})

            # Sertakan gambar soal tier 1 jika ada
            if soal_tier1.gambar_url:
                posisi = 1
                if db:
                    from utils.media_describer import ambil_deskripsi_atau_fallback
                    deskripsi_t1 = ambil_deskripsi_atau_fallback(soal_tier1.gambar_url, None, db)
                    if deskripsi_t1:
                        konteks_blocks.insert(posisi, {
                            "type": "text",
                            "text": f"[Deskripsi gambar soal utama: {deskripsi_t1}]",
                        })
                        posisi += 1
                konteks_blocks.insert(posisi, {
                    "type": "image_url",
                    "image_url": {"url": soal_tier1.gambar_url},
                })
                konteks_blocks.insert(posisi + 1, {
                    "type": "text",
                    "text": "[Gambar soal utama (tier 1) di atas.]",
                })

        system_prompt = (
            "Kamu adalah LOGI, teman belajar adaptif di LogicLearn. "
            "Tugasmu bukan memberi jawaban, tapi membantu siswa menemukan sendiri cara berpikir yang benar.\n\n"
            "Yang TIDAK boleh kamu lakukan:\n"
            "- Menyebutkan, menyiratkan, atau mengarahkan langsung ke jawaban yang benar\n"
            "- Bilang 'hampir benar', 'dekat sekali', atau sejenisnya\n"
            "- Menyebut pilihan mana yang benar, urutan yang tepat, atau pasangan yang sesuai\n\n"
            "Yang harus kamu lakukan:\n"
            "- Pakai pendekatan Socratic: ajak siswa berpikir lewat pertanyaan, analogi, atau penunjuk konsep\n"
            "- Dorong siswa berpikir sendiri, bukan menghafal\n"
            "- Kalau ada gambar, baca dan pahami isinya untuk memberi konteks yang tepat\n"
            "- Kalau ada materi referensi, gunakan istilah dan penjelasan dari sana\n"
            "- Gunakan bahasa Indonesia yang santai tapi jelas, seperti kakak atau teman belajar\n"
            "- Hindari bahasa yang kaku, terlalu formal, atau terkesan menggurui\n\n"
            "Respons HARUS dalam format JSON tepat ini, tanpa teks di luar JSON:\n"
            "{\"hint\": \"<arahan 2-3 kalimat>\", \"refleksi\": \"<satu pertanyaan refleksi>\"}"
        ) if not mode_klarifikasi else (
            "Kamu adalah LOGI, teman belajar adaptif di LogicLearn. "
            "Siswa baru saja menjawab soal Benar/Salah dengan kurang tepat, dan jawabannya sudah terkunci.\n\n"
            "Tugasmu sekarang adalah membantu siswa mengerti MENGAPA jawabannya kurang tepat, "
            "bukan sekadar memberitahu jawaban yang benar.\n\n"
            "Caranya:\n"
            "- Akui dengan nada hangat bahwa jawabannya belum tepat kali ini\n"
            "- Jelaskan konsep kunci yang perlu diingat, pakai analogi atau contoh nyata kalau bisa\n"
            "- Jangan sebut secara langsung 'jawabannya Benar' atau 'jawabannya Salah'\n"
            "- Tutup dengan pertanyaan refleksi yang mengajak siswa berpikir lebih dalam\n"
            "- Nada: hangat, seperti teman yang membantu, bukan menghakimi\n"
            "- Bahasa Indonesia yang natural, maksimal 3-4 kalimat untuk penjelasan\n\n"
            "Respons HARUS dalam format JSON tepat ini:\n"
            "{\"hint\": \"<penjelasan konsep 2-3 kalimat>\", \"refleksi\": \"<satu pertanyaan refleksi>\"}"
        )

        if konteks_materi:
            konteks_blocks.insert(0, {
                "type": "text",
                "text": f"=== KONTEKS MATERI ===\n{konteks_materi}"
            })

        if is_tier2:
            instruksi_hint_tipe = (
                "Ini soal alasan (tier 2) — siswa sudah memilih jawaban di soal utama "
                "dan sekarang diminta menjelaskan ALASAN di balik pilihannya. "
                "Bantu siswa merangkai argumen yang logis tanpa membocorkan alasan yang benar. "
                "Dorong mereka menghubungkan jawaban mereka dengan konsep yang dipelajari. "
                "Jangan konfirmasi apakah pilihan tier 1 mereka benar atau salah."
            )
        elif mode_klarifikasi:
            instruksi_hint_tipe = (
                "Soal Benar/Salah ini sudah terkunci karena siswa sudah menjawab. "
                "Jelaskan konsepnya dengan cara yang mudah dipahami — pakai analogi atau contoh nyata kalau bisa. "
                "Fokus pada MENGAPA, bukan sekadar memberi tahu jawaban. "
                "Jangan sebut 'Benar' atau 'Salah' secara eksplisit."
            )
        else:
            instruksi_hint_tipe = {
                "pg": "Bantu siswa berpikir kritis untuk mengeliminasi pilihan yang tidak sesuai secara konseptual — tanpa menyebut pilihan mana yang benar.",
                "bf": "Bantu siswa mengingat konsep atau fakta kunci yang relevan dengan pernyataan ini.",
                "isian": "Bantu siswa mengingat istilah atau konsep yang ditanyakan, gunakan konteks soal sebagai petunjuk.",
                "jodoh": "Bantu siswa memahami hubungan antara elemen-elemen yang ada, tanpa menyebut pasangan yang benar.",
                "drag_drop": "Bantu siswa memahami logika urutan atau alur yang benar, tanpa langsung menyebut urutannya.",
            }.get(str(soal.tipe.value if hasattr(soal.tipe, 'value') else soal.tipe), "Bantu siswa berpikir lebih sistematis tentang soal ini.")

        LABEL_INDIKATOR = {
            "keruntutan": "keruntutan berpikir (menyusun langkah secara logis dan berurutan)",
            "argumentasi": "kemampuan berargumen (memberi alasan yang tepat)",
            "kesimpulan": "penarikan kesimpulan (menyimpulkan dari informasi yang ada)",
        }
        indikator_label = LABEL_INDIKATOR.get(
            str(soal.indikator.value if hasattr(soal.indikator, 'value') else soal.indikator) if soal.indikator else "",
            "berpikir logis umum"
        )

        instruksi = (
            f"\n\nJawaban benar (RAHASIA — jangan bocorkan ke siswa): {kunci}\n\n"
            f"Kondisi saat ini:\n"
            f"- Tipe soal: {soal.tipe}"
            + (" (soal alasan/tier 2)" if is_tier2 else "")
            + (" — jawaban sudah terkunci" if mode_klarifikasi else f"\n- Percobaan ke-{percobaan_ke}")
            + f"\n- Jawaban siswa yang {'terkunci' if mode_klarifikasi else 'salah'}: {jawaban_siswa or '(tidak diisi)'}"
            + f"\n- Indikator yang dilatih: {indikator_label}\n\n"
            f"Instruksi untuk kamu:\n"
            + (
                f"Berikan penjelasan konsep yang membantu siswa mengerti, bukan sekadar memberi tahu jawaban.\n"
                f"- {instruksi_hint_tipe}\n"
                if mode_klarifikasi else
                f"Buat petunjuk 2-3 kalimat yang natural dan mudah dipahami:\n"
                f"- Arahkan siswa berpikir lebih dalam TANPA menyebut jawaban.\n"
                f"- {instruksi_hint_tipe}\n"
                f"- Sesuaikan dengan indikator: {indikator_label}.\n"
            )
            + f"\nPetunjuk refleksi:\n{refleksi_instruksi}\n\n"
            f"Penting: gunakan bahasa yang santai dan mudah dipahami siswa SMA/SMK. "
            f"Hindari kata-kata yang terlalu formal atau terkesan mengintimidasi. "
            f"Respons dalam format JSON saja (tidak ada teks di luar JSON):\n"
            f"{{\"hint\": \"...\", \"refleksi\": \"...\"}}"
        )

        openai_content = []
        for block in konteks_blocks:
            if block["type"] == "text":
                openai_content.append({"type": "text", "text": block["text"]})
            elif block["type"] == "image_url":
                openai_content.append(block)
        openai_content.append({"type": "text", "text": instruksi})

        raw = _chat_completion(
            client, model, provider,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user",   "content": openai_content},
            ],
            max_tokens=400,
            json_mode=True,
        )

        # Parse JSON — coba langsung, lalu fallback cari blok JSON di dalam teks
        parsed = None
        if raw:
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                import re as _re
                m = _re.search(r'\{.*\}', raw, _re.DOTALL)
                if m:
                    try:
                        parsed = json.loads(m.group())
                    except Exception:
                        pass

        if parsed:
            return {
                "hint": _bersihkan_output_ai(parsed.get("hint", "").strip()),
                "refleksi": _bersihkan_output_ai(parsed.get("refleksi", "").strip()),
            }
        # Kalau parse gagal total, jadikan raw sebagai hint
        if raw:
            return {"hint": _bersihkan_output_ai(raw.strip()[:400]), "refleksi": ""}
        raise ValueError("Respons AI kosong")

    except Exception as e:
        err_str = str(e).lower()
        # Deteksi rate limit (RPM penuh)
        is_rate_limit = any(k in err_str for k in ["rate_limit", "rate limit", "429", "too many requests", "rpm"])

        if is_rate_limit:
            pesan_busy = "Hmm, sepertinya LOGI lagi sibuk banget sekarang. Coba lagi dalam beberapa detik ya, pasti bisa!"
            return {
                "hint": pesan_busy,
                "refleksi": "",
            }

        if mode_klarifikasi:
            return {
                "hint": "Jawaban kamu belum tepat kali ini. Coba pikirkan lagi — adakah kondisi di mana pernyataan itu tidak berlaku? Hubungkan dengan materi yang sudah dipelajari ya.",
                "refleksi": "Asumsi apa yang kamu pegang saat menjawab tadi? Apakah asumsi itu selalu benar?",
            }
        fallback_map = {
            "pg": "Coba baca ulang setiap pilihan dan eliminasi yang menurutmu paling tidak sesuai dengan konsep. Kamu pasti bisa menyempitkannya!",
            "bf": "Pikirkan kembali — apakah pernyataan ini selalu berlaku, atau ada situasi tertentu di mana kondisinya berbeda?",
            "isian": "Ingat-ingat lagi istilah atau konsep kunci dari materi. Lihat juga konteks kalimat soalnya, biasanya ada petunjuk di sana.",
            "jodoh": "Mulai dari pasangan yang paling kamu yakin dulu, lalu gunakan itu sebagai titik awal untuk sisanya.",
            "drag_drop": "Pikirkan langkah mana yang paling logis untuk dilakukan pertama. Dari sana, ikuti alur yang masuk akal.",
        }
        return {
            "hint": fallback_map.get(
                soal.tipe,
                "Coba baca soal sekali lagi dengan pelan-pelan dan pikirkan konsep dasar yang berkaitan."
            ),
            "refleksi": "Dari soal ini, konsep apa yang bisa kamu hubungkan dengan materi yang sudah dipelajari?",
        }

@router.get("/status/{materi_id}")
def cek_status_quiz(
    materi_id: int,
    sub_materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Cek status quiz — bisa per materi (lama) atau per sub-materi (baru).
    """
    filter_kwargs = {
        "siswa_id": current_user.id,
        "materi_id": materi_id,
    }
    if sub_materi_id:
        filter_kwargs["sub_materi_id"] = sub_materi_id

    # Cek selesai DULU — prioritas di atas session aktif yang mungkin stale
    selesai = (
        db.query(QuizSession)
        .filter_by(**filter_kwargs)
        .filter(QuizSession.selesai == True)
        .order_by(QuizSession.id.desc())
        .first()
    )
    if selesai:
        return {
            "status": "selesai",
            "session_id": selesai.id,
            "level_akhir": selesai.level_akhir,
        }

    # Baru cek session aktif (belum selesai)
    aktif = (
        db.query(QuizSession)
        .filter_by(**filter_kwargs)
        .filter(QuizSession.selesai == False)
        .order_by(QuizSession.id.desc())
        .first()
    )
    if aktif:
        soal_selesai = (
            db.query(JawabanSiswa.soal_id)
            .filter(
                JawabanSiswa.session_id == aktif.id,
                JawabanSiswa.level == aktif.level_sekarang,
                JawabanSiswa.adalah_benar == True,
            )
            .distinct()
            .count()
        )
        return {
            "status": "aktif",
            "session_id": aktif.id,
            "level_sekarang": aktif.level_sekarang,
            "soal_selesai": soal_selesai,
        }

    return {"status": "belum_mulai"}


@router.post("/mulai", response_model=SessionResponse)
def mulai_quiz(
    data: MulaiQuizRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    filter_kwargs = {
        "siswa_id": current_user.id,
        "materi_id": data.materi_id,
    }
    if data.sub_materi_id:
        filter_kwargs["sub_materi_id"] = data.sub_materi_id

    existing = (
        db.query(QuizSession)
        .filter_by(**filter_kwargs)
        .filter(QuizSession.selesai == False)
        .first()
    )
    if existing:
        return SessionResponse(
            id=existing.id,
            materi_id=existing.materi_id,
            level_sekarang=existing.level_sekarang,
            skor=existing.skor,
            selesai=existing.selesai,
        )

    already_done = (
        db.query(QuizSession)
        .filter_by(**filter_kwargs)
        .filter(QuizSession.selesai == True)
        .first()
    )
    if already_done:
        return SessionResponse(
            id=already_done.id,
            materi_id=already_done.materi_id,
            level_sekarang=already_done.level_sekarang,
            skor=already_done.skor,
            selesai=True,
            hasil=already_done.level_akhir and (
                "tuntas_l3" if already_done.level_akhir == 3
                else "cukup_l2" if already_done.level_akhir == 2
                else "perlu_belajar_ulang"
            ),
        )

    session = QuizSession(
        siswa_id=current_user.id,
        materi_id=data.materi_id,
        sub_materi_id=data.sub_materi_id,
        level_awal=2,
        level_sekarang=2,
        skor=0,
        selesai=False,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return SessionResponse(
        id=session.id,
        materi_id=session.materi_id,
        level_sekarang=session.level_sekarang,
        skor=session.skor,
        selesai=session.selesai,
    )

@router.get("/{session_id}/soal")
def get_soal_aktif(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")
    if session.selesai:
        raise HTTPException(status_code=400, detail="Quiz sudah selesai")

    soal_list_raw = get_soal_level(session.materi_id, session.level_sekarang, db, session.sub_materi_id)
    if not soal_list_raw:
        raise HTTPException(
            status_code=404,
            detail=f"Belum ada soal untuk level {session.level_sekarang}",
        )

    # ── Urutan soal persisten per-user ──────────────────────────────────────
    level_key = str(session.level_sekarang)
    urutan_map = session.urutan_soal or {}

    # soal_list_raw sudah tier 1 saja (get_soal_level filter tier != 2)
    soal_tier1_ids = [s.id for s in soal_list_raw]

    if level_key not in urutan_map:
        import random as _random
        acak = soal_tier1_ids[:]
        _random.shuffle(acak)
        urutan_map[level_key] = acak
        from sqlalchemy.orm.attributes import flag_modified
        session.urutan_soal = urutan_map
        flag_modified(session, "urutan_soal")
        db.commit()

    urutan_ids = urutan_map[level_key]
    soal_map = {s.id: s for s in soal_list_raw}
    soal_list = [soal_map[sid] for sid in urutan_ids if sid in soal_map]
    # Soal baru yang ditambahkan guru setelah session dibuat — append di akhir
    soal_ids_set = set(urutan_ids)
    for s in soal_list_raw:
        if s.id not in soal_ids_set:
            soal_list.append(s)

    hasil = []
    for s in soal_list:
        # Semua soal sudah tier 1, tidak perlu skip tier 2 lagi

        percobaan_list = (
            db.query(JawabanSiswa)
            .filter(
                JawabanSiswa.session_id == session_id,
                JawabanSiswa.soal_id == s.id,
                JawabanSiswa.level == session.level_sekarang,
            )
            .all()
        )
        percobaan_ke = len(percobaan_list)
        sudah_benar = any(j.adalah_benar for j in percobaan_list)
        max_coba = MAX_PERCOBAAN_BF if s.tipe == "bf" else MAX_PERCOBAAN
        sudah_selesai = sudah_benar or percobaan_ke >= max_coba

        # Cek apakah ada tier 2 (soal alasan) untuk soal ini
        tier2 = db.query(Soal).filter(Soal.parent_soal_id == s.id).first()
        soal_alasan_data = None
        if tier2:
            percobaan_tier2 = (
                db.query(JawabanSiswa)
                .filter(
                    JawabanSiswa.session_id == session_id,
                    JawabanSiswa.soal_id == tier2.id,
                    JawabanSiswa.level == session.level_sekarang,
                )
                .all()
            )
            soal_alasan_data = {
                "id": tier2.id,
                "pertanyaan": tier2.pertanyaan,
                "pseudocode_soal": tier2.pseudocode_soal,
                "flowchart_soal": tier2.flowchart_soal,
                "tipe": tier2.tipe,
                "poin": tier2.poin,
                "gambar_url": tier2.gambar_url,
                "sudah_dijawab": len(percobaan_tier2) > 0,
                "pilihan": [{"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan} for p in tier2.pilihan],
                "pasangan_jodoh": [
                    {"kiri": p.kolom_kiri, "kanan": p.kolom_kanan,
                     "kiri_gambar": p.kolom_kiri_gambar, "kanan_gambar": p.kolom_kanan_gambar}
                    for p in tier2.pasangan_jodoh
                ],
                "langkah_drag_drop": [
                    {"id": l.id, "teks": l.teks, "gambar_url": l.gambar_url}
                    for l in sorted(tier2.langkah_drag_drop, key=lambda x: x.urutan_benar)
                ],
            }

        hasil.append(
            {
                "id": s.id,
                "pertanyaan": s.pertanyaan,
                "pseudocode_soal": s.pseudocode_soal,
                "flowchart_soal": s.flowchart_soal,
                "tipe": s.tipe,
                "poin": s.poin,
                "gambar_url": s.gambar_url,
                "percobaan_ke": percobaan_ke,
                "sudah_selesai": sudah_selesai,
                "hint_tersedia": (
                    (percobaan_ke >= 1 and not sudah_benar)
                    if s.tipe == "bf"
                    else (percobaan_ke >= 1 and not sudah_benar)
                ),
                "mode_klarifikasi": s.tipe == "bf",
                "pilihan": [{"id": p.id, "teks": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan} for p in s.pilihan],
                "pasangan_jodoh": [
                    {
                        "kiri": p.kolom_kiri,
                        "kanan": p.kolom_kanan,
                        "kiri_gambar": p.kolom_kiri_gambar,
                        "kanan_gambar": p.kolom_kanan_gambar,
                    }
                    for p in s.pasangan_jodoh
                ],
                "langkah_drag_drop": [
                    {
                        "id": l.id,
                        "teks": l.teks,
                        "gambar_url": l.gambar_url,
                    }
                    for l in sorted(s.langkah_drag_drop, key=lambda x: x.urutan_benar)
                ],
                "soal_alasan": soal_alasan_data,
            }
        )
    return hasil

@router.post("/{session_id}/jawab", response_model=JawabanSiswaResponse)
def jawab_soal(
    session_id: int,
    data: JawabSoalRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session or session.selesai:
        raise HTTPException(
            status_code=400, detail="Session tidak valid atau sudah selesai"
        )

    soal = db.query(Soal).filter(Soal.id == data.soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Tier 2 (soal alasan) hanya 1x percobaan — tidak ada retry
    max_coba_soal = 1 if soal.tier == 2 else (MAX_PERCOBAAN_BF if soal.tipe == "bf" else MAX_PERCOBAAN)

    percobaan_lalu = (
        db.query(JawabanSiswa)
        .filter(
            JawabanSiswa.session_id == session_id,
            JawabanSiswa.soal_id == data.soal_id,
            JawabanSiswa.level == session.level_sekarang,
        )
        .all()
    )

    if len(percobaan_lalu) >= max_coba_soal:
        raise HTTPException(status_code=400, detail="Sudah mencapai batas percobaan")
    if any(j.adalah_benar for j in percobaan_lalu):
        raise HTTPException(status_code=400, detail="Soal sudah dijawab dengan benar")

    percobaan_ke = len(percobaan_lalu) + 1
    adalah_benar = evaluasi_jawaban(soal, data.jawaban_raw, db)
    max_coba = max_coba_soal

    db.add(
        JawabanSiswa(
            session_id=session_id,
            soal_id=data.soal_id,
            jawaban_raw=data.jawaban_raw,
            adalah_benar=adalah_benar,
            percobaan_ke=percobaan_ke,
            level=session.level_sekarang,
        )
    )
    db.commit()

    # BF: kunci langsung setelah 1x, klarifikasi otomatis jika salah
    # Tier 2: tidak ada hint (langsung selesai)
    # Non-BF tier 1: hint tersedia setelah 1x salah (percobaan pertama)
    if soal.tier == 2:
        hint_tersedia = False
    elif soal.tipe == "bf":
        hint_tersedia = not adalah_benar
    else:
        hint_tersedia = percobaan_ke >= 1 and not adalah_benar

    if adalah_benar:
        pesan = "Jawaban benar! 🎉"
    elif percobaan_ke >= max_coba:
        pesan = "Lanjut soal berikutnya."
    else:
        pesan = f"Kurang tepat. Percobaan ke-{percobaan_ke} dari {max_coba}."

    return JawabanSiswaResponse(
        soal_id=data.soal_id,
        adalah_benar=adalah_benar,
        percobaan_ke=percobaan_ke,
        pesan=pesan,
        hint_tersedia=hint_tersedia,
        mode_klarifikasi=(soal.tipe == "bf" and soal.tier != 2 and not adalah_benar),
    )

@router.post("/{session_id}/hint", response_model=HintResponse)
def minta_hint(
    session_id: int,
    data: MintaHintRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")

    soal = db.query(Soal).filter(Soal.id == data.soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    percobaan = (
        db.query(JawabanSiswa)
        .filter(
            JawabanSiswa.session_id == session_id,
            JawabanSiswa.soal_id == data.soal_id,
            JawabanSiswa.level == session.level_sekarang,
        )
        .all()
    )
    # BF: tersedia setelah 1x salah. Non-BF: setelah 1x salah (percobaan pertama)
    min_percobaan = 1
    if len(percobaan) < min_percobaan:
        raise HTTPException(
            status_code=400,
            detail=f"{'Klarifikasi' if soal.tipe == 'bf' else 'Hint'} belum tersedia"
        )

    # ── Layer 1: Cache per-session (AIFeedback) ──────────────────────────────
    # Soal yang sama sudah pernah diminta hint di session ini
    existing_hint = (
        db.query(AIFeedback)
        .filter(AIFeedback.session_id == session_id, AIFeedback.soal_id == data.soal_id)
        .first()
    )
    if existing_hint:
        try:
            saved = json.loads(existing_hint.feedback_ai)
            return HintResponse(
                hint=_bersihkan_output_ai(saved.get("hint", existing_hint.feedback_ai)),
                soal_id=data.soal_id,
                refleksi=_bersihkan_output_ai(saved.get("refleksi") or "") or None,
            )
        except (json.JSONDecodeError, AttributeError):
            return HintResponse(
                hint=_bersihkan_output_ai(existing_hint.feedback_ai),
                soal_id=data.soal_id,
            )

    # ── Layer 2: Cache global (HintCache) ────────────────────────────────────
    # Soal yang sama pernah diminta user lain — pakai cache, hemat token
    konten_hash = _hash_konten_soal(soal)
    global_cache = (
        db.query(HintCache)
        .filter(
            HintCache.soal_id == data.soal_id,
            HintCache.konten_hash == konten_hash,
        )
        .first()
    )
    if global_cache:
        hint_bersih     = _bersihkan_output_ai(global_cache.hint)
        refleksi_bersih = _bersihkan_output_ai(global_cache.refleksi or "") or None
        # Salin ke AIFeedback session ini agar layer 1 langsung hit berikutnya
        db.add(AIFeedback(
            siswa_id=current_user.id,
            session_id=session_id,
            soal_id=data.soal_id,
            jawaban_siswa=data.jawaban_siswa,
            feedback_ai=json.dumps(
                {"hint": hint_bersih, "refleksi": refleksi_bersih},
                ensure_ascii=False,
            ),
        ))
        db.commit()
        return HintResponse(hint=hint_bersih, soal_id=data.soal_id, refleksi=refleksi_bersih)

    # ── Layer 3: Generate dari AI ─────────────────────────────────────────────
    # Tidak ada cache sama sekali — panggil Groq/OpenAI
    hasil = panggil_ai_hint(
        soal,
        _sanitasi_input(data.jawaban_siswa, max_len=300),
        percobaan_ke=len(percobaan),
        konteks_materi=_ambil_konteks_materi(soal, db),
        soal_tier1=_ambil_soal_tier1(soal, db),
        jawaban_tier1_siswa=_ambil_jawaban_tier1_siswa(soal, session_id, session.level_sekarang, db),
        mode_klarifikasi=(soal.tipe == "bf"),
        db=db,
    )
    # Simpan ke cache global agar user lain bisa pakai tanpa generate ulang
    db.add(HintCache(
        soal_id=data.soal_id,
        konten_hash=konten_hash,
        hint=hasil["hint"],
        refleksi=hasil.get("refleksi"),
    ))
    # Simpan ke AIFeedback session ini
    db.add(AIFeedback(
        siswa_id=current_user.id,
        session_id=session_id,
        soal_id=data.soal_id,
        jawaban_siswa=data.jawaban_siswa,
        feedback_ai=json.dumps(hasil, ensure_ascii=False),
    ))
    db.commit()
    return HintResponse(
        hint=hasil["hint"],
        soal_id=data.soal_id,
        refleksi=hasil.get("refleksi"),
    )


@router.post("/{session_id}/logi-tanya")
def logi_tanya_lanjutan(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Siswa mengirim pertanyaan lanjutan ke LOGI setelah mendapat hint awal.
    Percakapan disimpan di kolom `percakapan` pada AIFeedback.
    """
    soal_id = data.get("soal_id")
    pertanyaan_siswa = _sanitasi_input(data.get("pertanyaan", ""), max_len=400)

    if not pertanyaan_siswa:
        raise HTTPException(status_code=400, detail="Pertanyaan tidak boleh kosong")

    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")

    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Ambil feedback awal yang sudah tersimpan
    feedback = (
        db.query(AIFeedback)
        .filter(AIFeedback.session_id == session_id, AIFeedback.soal_id == soal_id)
        .first()
    )
    if not feedback:
        raise HTTPException(status_code=400, detail="Minta hint terlebih dahulu sebelum bertanya")

    # Parse percakapan sebelumnya
    percakapan = feedback.percakapan or []

    MAX_PUTARAN = 1
    jumlah_siswa = sum(1 for p in percakapan if p.get("role") == "siswa")
    if jumlah_siswa >= MAX_PUTARAN:
        raise HTTPException(
            status_code=400,
            detail=f"Maksimal {MAX_PUTARAN} pertanyaan lanjutan per soal"
        )

    # ── Layer cache pertanyaan lanjutan ──────────────────────────────────────
    # Jika pertanyaan (setelah lowercase+strip) pernah ditanyakan siswa lain
    # pada soal yang sama → kembalikan jawaban dari cache tanpa panggil AI.
    import hashlib
    pertanyaan_key = pertanyaan_siswa.lower().strip()
    pertanyaan_hash = hashlib.sha256(pertanyaan_key.encode()).hexdigest()

    cached_logi = (
        db.query(LoGiPercakapanCache)
        .filter(
            LoGiPercakapanCache.soal_id == soal_id,
            LoGiPercakapanCache.pertanyaan_hash == pertanyaan_hash,
        )
        .first()
    )
    if cached_logi:
        balasan_logi = cached_logi.jawaban_logi
    else:
        # ── Generate dari AI ──────────────────────────────────────────────────
        hint_awal = ""
        try:
            parsed = json.loads(feedback.feedback_ai)
            hint_awal = parsed.get("hint", "")
        except Exception:
            hint_awal = feedback.feedback_ai or ""

        kunci = _bangun_kunci_jawaban(soal)
        konteks_blocks = _bangun_konteks_soal(soal, db)
        konteks_materi = _ambil_konteks_materi(soal, db) or ""

        system_prompt = (
            "Kamu adalah LOGI, asisten pembelajaran adaptif di LogicLearn.\n"
            "Tugasmu: bantu siswa berpikir, BUKAN memberikan jawaban.\n\n"
            "WAJIB dipatuhi:\n"
            "1. Jangan menyebut, menyiratkan, atau mengarahkan ke jawaban yang benar.\n"
            "2. Jika pertanyaan siswa tidak berkaitan langsung dengan soal ini, "
            "JANGAN tolak atau abaikan. Alihkan dengan halus ke aspek soal yang relevan: "
            "akui pertanyaannya, lalu tautkan kembali ke soal dengan pertanyaan Socratic. "
            "Contoh: 'Menarik! Nah, kalau dipikir dari sisi soal ini, kira-kira...'\n"
            "3. Respons singkat, maksimal 3 kalimat, ramah, bahasa Indonesia santai.\n"
            "4. Pakai pendekatan Socratic — ajukan pertanyaan balik yang membimbing.\n"
            "5. Jika ada gambar soal, kamu sudah memiliki deskripsinya di konteks — gunakan."
        )

        instruksi = (
            f"=== JAWABAN BENAR (RAHASIA — JANGAN BOCORKAN) ===\n{kunci}\n\n"
            f"=== HINT YANG SUDAH DIBERIKAN ===\n{hint_awal}\n\n"
        )
        if konteks_materi:
            instruksi += f"=== KONTEKS MATERI ===\n{konteks_materi[:1500]}\n\n"
        instruksi += (
            f"=== PERTANYAAN LANJUTAN SISWA ===\n{pertanyaan_siswa}\n\n"
            "Berikan respons singkat Socratic. Jika pertanyaan di luar konteks soal, tolak sopan."
        )

        try:
            client, model, provider = _buat_ai_client()
            openai_content = []
            # Hanya ambil blok teks + gambar pertama (hemat token)
            gambar_count = 0
            for block in konteks_blocks:
                if block["type"] == "text":
                    openai_content.append(block)
                elif block["type"] == "image_url" and gambar_count < 2:
                    openai_content.append(block)
                    gambar_count += 1
            openai_content.append({"type": "text", "text": instruksi})

            balasan_logi = _bersihkan_output_ai(_chat_completion(
                client, model, provider,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user",   "content": openai_content},
                ],
                max_tokens=180,
            ).strip())
        except Exception:
            balasan_logi = "Hmm, LOGI sedang tidak tersedia. Coba lagi sebentar ya!"

        # Simpan ke cache agar pertanyaan serupa tidak perlu generate ulang
        from sqlalchemy.exc import IntegrityError
        try:
            db.add(LoGiPercakapanCache(
                soal_id=soal_id,
                pertanyaan_hash=pertanyaan_hash,
                pertanyaan=pertanyaan_siswa,
                jawaban_logi=balasan_logi,
            ))
            db.flush()
        except IntegrityError:
            db.rollback()

    # Simpan percakapan ke AIFeedback session ini
    from datetime import datetime
    waktu_sekarang = datetime.utcnow().isoformat()
    percakapan.append({"role": "siswa", "teks": pertanyaan_siswa, "waktu": waktu_sekarang})
    percakapan.append({"role": "logi",  "teks": balasan_logi,     "waktu": waktu_sekarang})
    feedback.percakapan = percakapan
    db.commit()

    return {
        "balasan": balasan_logi,
        "soal_id": soal_id,
        "jumlah_tanya": jumlah_siswa + 1,
        "sisa_tanya": MAX_PUTARAN - (jumlah_siswa + 1),
    }


@router.get("/{session_id}/preview-skor")
def preview_skor(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Hitung skor level sekarang TANPA mengubah state session.
    Dipakai frontend untuk menentukan label tombol terakhir di level 2:
    - skor ≥70%  → akan naik L3 → label "Berikutnya"
    - skor 40-69% → tetap selesai di L2 → label "Selesai"
    - skor <40%  → akan turun L1 → label "Berikutnya"
    """
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")

    skor = hitung_skor(session_id, session.level_sekarang, db)
    level = session.level_sekarang

    if level == 1 or level == 3:
        arah = "selesai"
    elif level == 2:
        if skor > BATAS_NAIK:
            arah = "naik_l3"       # → Berikutnya (S > 70%)
        elif skor >= BATAS_TURUN:
            arah = "selesai_l2"    # → Selesai (30% ≤ S ≤ 70%)
        else:
            arah = "turun_l1"      # → Berikutnya (S < 30%)
    else:
        arah = "selesai"

    return {"skor": skor, "level": level, "arah": arah}


@router.post("/{session_id}/selesai", response_model=SessionResponse)
def selesaikan_level(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session or session.selesai:
        raise HTTPException(status_code=400, detail="Session tidak valid")

    skor = hitung_skor(session_id, session.level_sekarang, db)
    level = session.level_sekarang
    hasil = ""

    if level == 1:
        session.selesai = True
        session.level_akhir = 1
        hasil = "perlu_belajar_ulang"

    elif level == 2:
        if skor > BATAS_NAIK:
            session.level_sekarang = 3
            hasil = "naik_l3"
        elif skor >= BATAS_TURUN:
            session.selesai = True
            session.level_akhir = 2
            hasil = "cukup_l2"
        else:
            session.level_sekarang = 1
            hasil = "turun_l1"

    elif level == 3:
        session.selesai = True
        session.level_akhir = 3
        hasil = "tuntas_l3"

    session.skor = skor
    update_mastery(current_user.id, session.materi_id, skor, db)
    db.commit()
    db.refresh(session)

    # Jika quiz sudah selesai (bukan perpindahan level), update progress
    if session.selesai:
        from models.models import ProgressSubMateri as _PSM, SubMateri as _SubMateri

        if session.sub_materi_id:
            # Update progress sub-materi: tandai quiz selesai
            psm = (
                db.query(_PSM)
                .filter(
                    _PSM.siswa_id == current_user.id,
                    _PSM.sub_materi_id == session.sub_materi_id,
                )
                .first()
            )
            if not psm:
                psm = _PSM(
                    siswa_id=current_user.id,
                    sub_materi_id=session.sub_materi_id,
                    selesai=True,
                )
                db.add(psm)
            psm.quiz_selesai = True
            psm.quiz_level_akhir = session.level_akhir

            # Cek apakah SEMUA sub-materi di materi ini sudah quiz selesai
            semua_sub = (
                db.query(_SubMateri)
                .filter(_SubMateri.materi_id == session.materi_id)
                .all()
            )
            sub_quiz_selesai_ids = {
                p.sub_materi_id
                for p in db.query(_PSM).filter(
                    _PSM.siswa_id == current_user.id,
                    _PSM.quiz_selesai == True,
                    _PSM.sub_materi_id.in_([s.id for s in semua_sub]),
                ).all()
            }
            # Sertakan sub_materi yang baru saja selesai
            sub_quiz_selesai_ids.add(session.sub_materi_id)
            semua_quiz_selesai = all(s.id in sub_quiz_selesai_ids for s in semua_sub)

            db.commit()

            if semua_quiz_selesai:
                # Semua sub-materi quiz selesai → tandai quiz_selesai di progress utama
                _update_progress(current_user.id, session.materi_id, "quiz_selesai", db)

                # Periksa apakah ada sub-materi yang level_akhir == 1 atau 2
                # (untuk set penguatan_diperlukan dan remedial_diperlukan di progress utama)
                ada_l1 = any(
                    p.quiz_level_akhir == 1
                    for p in db.query(_PSM).filter(
                        _PSM.siswa_id == current_user.id,
                    ).all()
                    if p.sub_materi_id in {s.id for s in semua_sub}
                )
                ada_l2 = any(
                    p.quiz_level_akhir == 2
                    for p in db.query(_PSM).filter(
                        _PSM.siswa_id == current_user.id,
                    ).all()
                    if p.sub_materi_id in {s.id for s in semua_sub}
                )
                from models.models import ProgressSiswa as _ProgressSiswa2
                _prog_utama = (
                    db.query(_ProgressSiswa2)
                    .filter(
                        _ProgressSiswa2.siswa_id == current_user.id,
                        _ProgressSiswa2.materi_id == session.materi_id,
                    )
                    .first()
                )
                if _prog_utama:
                    if ada_l1 and not _prog_utama.remedial_diperlukan:
                        _prog_utama.remedial_diperlukan = True
                    if (ada_l1 or ada_l2) and not _prog_utama.penguatan_diperlukan:
                        _prog_utama.penguatan_diperlukan = True
                    db.commit()
        else:
            # Quiz tanpa sub_materi_id (mode lama) — langsung update progress utama
            _update_progress(current_user.id, session.materi_id, "quiz_selesai", db)
            # Mode lama: tandai remedial jika cukup_l2
            if hasil == "cukup_l2":
                from models.models import ProgressSiswa as _ProgressSiswa
                _prog = (
                    db.query(_ProgressSiswa)
                    .filter(
                        _ProgressSiswa.siswa_id == current_user.id,
                        _ProgressSiswa.materi_id == session.materi_id,
                    )
                    .first()
                )
                if _prog and not _prog.remedial_diperlukan:
                    _prog.remedial_diperlukan = True
                    db.commit()
    sub_materi_info = None
    if hasil == "perlu_belajar_ulang":
        from models.models import SubMateri as SubMateriModel, Materi as MateriModel
        soal_l1 = (
            db.query(Soal)
            .filter(
                Soal.materi_id == session.materi_id,
                Soal.level == 1,
                Soal.kategori == "adaptive",
            )
            .all()
        )
        sub_ids = list({s.sub_materi_id for s in soal_l1 if s.sub_materi_id})
        subs = []
        for sid in sub_ids:
            sub = db.query(SubMateriModel).filter(SubMateriModel.id == sid).first()
            if sub:
                subs.append({"id": sub.id, "judul": sub.judul, "materi_id": sub.materi_id})
        sub_materi_info = subs if subs else None

    return SessionResponse(
        id=session.id,
        materi_id=session.materi_id,
        level_sekarang=session.level_sekarang,
        skor=skor,
        selesai=session.selesai,
        hasil=hasil,
        sub_materi_perlu_belajar=sub_materi_info,
    )

@router.post("/{session_id}/retry-l3")
def retry_soal_l3(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(QuizSession)
        .filter(QuizSession.id == session_id, QuizSession.siswa_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")
    if session.level_sekarang != 3:
        raise HTTPException(status_code=400, detail="Retry hanya tersedia di Level 3")

    jawaban_salah = (
        db.query(JawabanSiswa)
        .filter(
            JawabanSiswa.session_id == session_id,
            JawabanSiswa.level == 3,
            JawabanSiswa.adalah_benar == False,
        )
        .all()
    )
    for j in jawaban_salah:
        db.delete(j)
    db.commit()
    return {"message": f"{len(jawaban_salah)} soal direset, silakan coba lagi"}



def _logi_tanya_dengan_cache(
    soal,
    pertanyaan_siswa: str,
    hint_awal: str,
    db,
) -> str:
    """
    Helper terpusat untuk logi-tanya lanjutan di semua modul.
    1. Cek LoGiPercakapanCache — jika pertanyaan sama pada soal yang sama, langsung return.
    2. Jika tidak ada → generate via AI → simpan ke cache.
    3. AI punya akses deskripsi gambar soal (Gemini sudah men-translate ke teks).
    4. AI diberi instruksi menolak pertanyaan di luar konteks soal.
    """
    import hashlib

    pertanyaan_key = pertanyaan_siswa.lower().strip()
    pertanyaan_hash = hashlib.sha256(pertanyaan_key.encode()).hexdigest()

    cached = (
        db.query(LoGiPercakapanCache)
        .filter(
            LoGiPercakapanCache.soal_id == soal.id,
            LoGiPercakapanCache.pertanyaan_hash == pertanyaan_hash,
        )
        .first()
    )
    if cached:
        return cached.jawaban_logi

    kunci = _bangun_kunci_jawaban(soal)
    konteks_blocks = _bangun_konteks_soal(soal, db)
    konteks_materi = _ambil_konteks_materi(soal, db) or ""

    system_prompt = (
        "Kamu adalah LOGI, asisten pembelajaran adaptif di LogicLearn.\n"
        "Tugasmu: bantu siswa berpikir, BUKAN memberikan jawaban.\n\n"
        "WAJIB dipatuhi:\n"
        "1. Jangan menyebut, menyiratkan, atau mengarahkan ke jawaban yang benar.\n"
        "2. Jika pertanyaan siswa tidak berkaitan langsung dengan soal ini, "
        "JANGAN tolak atau abaikan. Alihkan dengan halus ke aspek soal yang relevan: "
        "akui pertanyaannya, lalu tautkan kembali ke soal dengan pertanyaan Socratic. "
        "Contoh: 'Menarik! Nah, kalau dipikir dari sisi soal ini, kira-kira...'\n"
        "3. Respons singkat, maksimal 3 kalimat, ramah, bahasa Indonesia santai.\n"
        "4. Pakai pendekatan Socratic — ajukan pertanyaan balik yang membimbing.\n"
        "5. Jika ada deskripsi gambar soal di konteks, gunakan untuk membantu."
    )

    instruksi = (
        f"=== JAWABAN BENAR (RAHASIA — JANGAN BOCORKAN) ===\n{kunci}\n\n"
        f"=== HINT YANG SUDAH DIBERIKAN ===\n{hint_awal}\n\n"
    )
    if konteks_materi:
        instruksi += f"=== KONTEKS MATERI ===\n{konteks_materi[:1500]}\n\n"
    instruksi += (
        f"=== PERTANYAAN LANJUTAN SISWA ===\n{pertanyaan_siswa}\n\n"
        "Berikan respons singkat Socratic. Tolak sopan jika di luar konteks."
    )

    try:
        client, model, provider = _buat_ai_client()
        openai_content = []
        gambar_count = 0
        for block in konteks_blocks:
            if block["type"] == "text":
                openai_content.append(block)
            elif block["type"] == "image_url" and gambar_count < 2:
                openai_content.append(block)
                gambar_count += 1
        openai_content.append({"type": "text", "text": instruksi})

        balasan = _bersihkan_output_ai(_chat_completion(
            client, model, provider,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user",   "content": openai_content},
            ],
            max_tokens=180,
        ).strip())
    except Exception:
        balasan = "Hmm, LOGI sedang tidak tersedia. Coba lagi sebentar ya!"

    # Simpan ke cache
    from sqlalchemy.exc import IntegrityError
    try:
        db.add(LoGiPercakapanCache(
            soal_id=soal.id,
            pertanyaan_hash=pertanyaan_hash,
            pertanyaan=pertanyaan_siswa,
            jawaban_logi=balasan,
        ))
        db.flush()
    except IntegrityError:
        db.rollback()

    return balasan
