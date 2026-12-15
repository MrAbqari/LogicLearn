"""
Database migration script — jalankan setiap kali ada perubahan schema.
Aman dijalankan berkali-kali (idempoten).

Cara menjalankan:
    venv\\Scripts\\python migrate.py
"""
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

load_dotenv()
engine = create_engine(os.getenv("DATABASE_URL"))

migrations = [
    # ── Enum: tambah drag_drop ke tipesoalenum ────────────────────────────────
    "ALTER TYPE tipesoalenum ADD VALUE IF NOT EXISTS 'drag_drop'",

    # ── Enum: tambah remedial ke kategorisoalenum ─────────────────────────────
    "ALTER TYPE kategorisoalenum ADD VALUE IF NOT EXISTS 'remedial'",

    # ── Tabel pasangan_jodoh: tambah kolom gambar, ubah kolom jadi nullable ───
    """ALTER TABLE pasangan_jodoh
        ADD COLUMN IF NOT EXISTS kolom_kiri_gambar TEXT,
        ADD COLUMN IF NOT EXISTS kolom_kanan_gambar TEXT""",
    "ALTER TABLE pasangan_jodoh ALTER COLUMN kolom_kiri DROP NOT NULL",
    "ALTER TABLE pasangan_jodoh ALTER COLUMN kolom_kanan DROP NOT NULL",

    # ── Tabel langkah_drag_drop: buat jika belum ada ──────────────────────────
    """CREATE TABLE IF NOT EXISTS langkah_drag_drop (
        id           SERIAL PRIMARY KEY,
        soal_id      INTEGER NOT NULL REFERENCES soal(id) ON DELETE CASCADE,
        teks         TEXT,
        gambar_url   TEXT,
        urutan_benar INTEGER NOT NULL
    )""",

    # ── Tabel ai_feedback: tambah kolom percakapan ────────────────────────────
    "ALTER TABLE ai_feedback ADD COLUMN IF NOT EXISTS percakapan JSONB DEFAULT '[]'::jsonb",

    # ── Tabel token_blacklist: untuk logout yang aman ─────────────────────────
    """CREATE TABLE IF NOT EXISTS token_blacklist (
        id          SERIAL PRIMARY KEY,
        jti         VARCHAR(255) NOT NULL UNIQUE,
        expired_at  TIMESTAMPTZ NOT NULL,
        dibuat_at   TIMESTAMPTZ DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS idx_token_blacklist_jti ON token_blacklist(jti)",

    # ── Tabel hint_cache: cache hint AI global per soal ───────────────────────
    """CREATE TABLE IF NOT EXISTS hint_cache (
        id           SERIAL PRIMARY KEY,
        soal_id      INTEGER NOT NULL REFERENCES soal(id) ON DELETE CASCADE,
        konten_hash  VARCHAR(64) NOT NULL,
        hint         TEXT NOT NULL,
        refleksi     TEXT,
        dibuat_at    TIMESTAMPTZ DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hint_cache_soal_hash ON hint_cache(soal_id, konten_hash)",

    # ── Tabel quiz_session: simpan urutan soal per-user ───────────────────────
    "ALTER TABLE quiz_session ADD COLUMN IF NOT EXISTS urutan_soal JSONB",

    # ── Enum: tambah penguatan ke kategorisoalenum ────────────────────────────
    "ALTER TYPE kategorisoalenum ADD VALUE IF NOT EXISTS 'penguatan'",

    # ── Tabel progress_siswa: kolom kuis penguatan ────────────────────────────
    "ALTER TABLE progress_siswa ADD COLUMN IF NOT EXISTS penguatan_diperlukan BOOLEAN DEFAULT FALSE",
    "ALTER TABLE progress_siswa ADD COLUMN IF NOT EXISTS penguatan_selesai BOOLEAN DEFAULT FALSE",

    # ── Tabel penguatan_session ───────────────────────────────────────────────
    """CREATE TABLE IF NOT EXISTS penguatan_session (
        id                 SERIAL PRIMARY KEY,
        siswa_id           INTEGER NOT NULL REFERENCES users(id),
        materi_id          INTEGER NOT NULL REFERENCES materi(id),
        sub_materi_lemah   JSONB NOT NULL DEFAULT '[]',
        skor               INTEGER DEFAULT 0,
        benar              INTEGER DEFAULT 0,
        total              INTEGER DEFAULT 0,
        selesai            BOOLEAN DEFAULT FALSE,
        dibuat_at          TIMESTAMPTZ DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS jawaban_penguatan (
        id           SERIAL PRIMARY KEY,
        session_id   INTEGER NOT NULL REFERENCES penguatan_session(id) ON DELETE CASCADE,
        soal_id      INTEGER NOT NULL REFERENCES soal(id),
        jawaban_raw  TEXT,
        adalah_benar BOOLEAN,
        dijawab_at   TIMESTAMPTZ DEFAULT now()
    )""",

    # ── Tambah kolom percakapan_logi ke penguatan_session ─────────────────────
    "ALTER TABLE penguatan_session ADD COLUMN IF NOT EXISTS percakapan_logi JSONB DEFAULT '{}'::jsonb",

    # ── Tambah kolom indikator_lemah ke penguatan_session ────────────────────
    "ALTER TABLE penguatan_session ADD COLUMN IF NOT EXISTS indikator_lemah JSONB",

    # ── Tambah kolom keterangan ke media_file ─────────────────────────────────
    "ALTER TABLE media_file ADD COLUMN IF NOT EXISTS keterangan TEXT",

    # ── Tambah kolom keterangan ke konten_blok ────────────────────────────────
    "ALTER TABLE konten_blok ADD COLUMN IF NOT EXISTS keterangan TEXT",

    # ── Tabel media_cache: deskripsi teks gambar/PDF dari Gemini ──────────────
    """CREATE TABLE IF NOT EXISTS media_cache (
        id          SERIAL PRIMARY KEY,
        url_hash    VARCHAR(64) NOT NULL UNIQUE,
        url         TEXT NOT NULL,
        tipe        VARCHAR(20) NOT NULL,
        deskripsi   TEXT NOT NULL,
        dibuat_at   TIMESTAMPTZ DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS idx_media_cache_url_hash ON media_cache(url_hash)",

    # ── Tabel kuis_komprehensif_session ───────────────────────────────────────
    """CREATE TABLE IF NOT EXISTS kuis_komprehensif_session (
        id                 SERIAL PRIMARY KEY,
        siswa_id           INTEGER NOT NULL REFERENCES users(id),
        materi_id           INTEGER NOT NULL REFERENCES materi(id),
        sub_materi_id      INTEGER NOT NULL REFERENCES sub_materi(id),
        skor               INTEGER DEFAULT 0,
        benar              INTEGER DEFAULT 0,
        total              INTEGER DEFAULT 0,
        selesai            BOOLEAN DEFAULT FALSE,
        percakapan_logi    JSONB DEFAULT '{}'::jsonb,
        dibuat_at          TIMESTAMPTZ DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS jawaban_kuis_komprehensif (
        id           SERIAL PRIMARY KEY,
        session_id   INTEGER NOT NULL REFERENCES kuis_komprehensif_session(id) ON DELETE CASCADE,
        soal_id      INTEGER NOT NULL REFERENCES soal(id),
        jawaban_raw  TEXT,
        adalah_benar BOOLEAN,
        dijawab_at   TIMESTAMPTZ DEFAULT now()
    )""",

    # ── Progress sub-materi: tambah kolom kuis_komprehensif_selesai ───────────
    "ALTER TABLE progress_sub_materi ADD COLUMN IF NOT EXISTS kuis_komprehensif_selesai BOOLEAN DEFAULT FALSE",

    # ── LKPD: Lembar Kerja Peserta Didik ─────────────────────────────────────
    "ALTER TYPE IF NOT EXISTS tipeblokirlkpdenum ADD VALUE IF NOT EXISTS 'teks_instruksi'",
    # ── Urutan global: sub_materi dan lkpd dicampur dalam satu daftar per materi
    "ALTER TABLE sub_materi ADD COLUMN IF NOT EXISTS urutan_global INTEGER DEFAULT 0",
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS urutan_global INTEGER DEFAULT 0",
    # Inisialisasi urutan_global dari urutan yang sudah ada
    "UPDATE sub_materi SET urutan_global = urutan * 2 WHERE urutan_global = 0",
    "UPDATE lkpd SET urutan_global = urutan * 2 + 1 WHERE urutan_global = 0",    """CREATE TABLE IF NOT EXISTS lkpd (
        id                   SERIAL PRIMARY KEY,
        materi_id            INTEGER NOT NULL REFERENCES materi(id) ON DELETE CASCADE,
        judul                VARCHAR(200) NOT NULL,
        deskripsi            TEXT,
        urutan               INTEGER DEFAULT 0,
        kunci_sub_materi_id  INTEGER REFERENCES sub_materi(id) ON DELETE SET NULL,
        dibuat_oleh          INTEGER REFERENCES users(id) ON DELETE SET NULL,
        dibuat_at            TIMESTAMPTZ DEFAULT now()
    )""",
    """DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipeblokirlkpdenum') THEN
            CREATE TYPE tipeblokirlkpdenum AS ENUM (
                'teks_instruksi','isian_panjang','isian_singkat',
                'pseudocode','flowchart_upload','tabel_variabel'
            );
        END IF;
    END $$""",
    """CREATE TABLE IF NOT EXISTS blokir_lkpd (
        id          SERIAL PRIMARY KEY,
        lkpd_id     INTEGER NOT NULL REFERENCES lkpd(id) ON DELETE CASCADE,
        tipe        tipeblokirlkpdenum NOT NULL,
        urutan      INTEGER DEFAULT 0,
        meta        JSONB,
        konten      TEXT,
        dibuat_at   TIMESTAMPTZ DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS sesi_lkpd (
        id                   SERIAL PRIMARY KEY,
        siswa_id             INTEGER NOT NULL REFERENCES users(id),
        lkpd_id              INTEGER NOT NULL REFERENCES lkpd(id) ON DELETE CASCADE,
        status               VARCHAR(20) DEFAULT 'draft',
        nilai                INTEGER,
        rubrik_keruntutan    INTEGER,
        rubrik_argumentasi   INTEGER,
        rubrik_kesimpulan    INTEGER,
        feedback_guru        TEXT,
        dikumpulkan_at       TIMESTAMPTZ,
        dinilai_at           TIMESTAMPTZ,
        dibuat_at            TIMESTAMPTZ DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS jawaban_blokir_lkpd (
        id          SERIAL PRIMARY KEY,
        sesi_id     INTEGER NOT NULL REFERENCES sesi_lkpd(id) ON DELETE CASCADE,
        blok_id     INTEGER NOT NULL REFERENCES blokir_lkpd(id) ON DELETE CASCADE,
        konten      TEXT,
        dijawab_at  TIMESTAMPTZ DEFAULT now()
    )""",
    # ── Rubrik dinamis LKPD ──────────────────────────────────────────────────
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS rubrik_definisi JSONB DEFAULT '[]'::jsonb",
    "ALTER TABLE sesi_lkpd ADD COLUMN IF NOT EXISTS rubrik_custom JSONB",
    # ── tipe blok baru: soal ─────────────────────────────────────────────────
    "ALTER TYPE tipeblokirlkpdenum ADD VALUE IF NOT EXISTS 'soal'",
    "ALTER TYPE tipeblokirlkpdenum ADD VALUE IF NOT EXISTS 'gambar'",

    # ── Tenggat pengumpulan LKPD ──────────────────────────────────────────────
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS tenggat_at TIMESTAMPTZ",
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS setelah_tenggat VARCHAR(10) DEFAULT 'tutup'",

    # ── Sesi LKPD: catatan terlambat & jejak buka-kembali ─────────────────────
    "ALTER TABLE sesi_lkpd ADD COLUMN IF NOT EXISTS catatan_telat BOOLEAN DEFAULT FALSE",
    "ALTER TABLE sesi_lkpd ADD COLUMN IF NOT EXISTS dibuka_kembali_oleh INTEGER REFERENCES users(id)",
    "ALTER TABLE sesi_lkpd ADD COLUMN IF NOT EXISTS dibuka_kembali_at TIMESTAMP",

    # ── Lock materi & sub-materi (admin/guru bisa kunci akses) ────────────────
    "ALTER TABLE materi ADD COLUMN IF NOT EXISTS terkunci BOOLEAN DEFAULT FALSE",
    "ALTER TABLE sub_materi ADD COLUMN IF NOT EXISTS terkunci BOOLEAN DEFAULT FALSE",

    # ── Jadwal buka otomatis (tersedia_mulai) untuk materi, sub-materi, lkpd ──
    "ALTER TABLE materi ADD COLUMN IF NOT EXISTS tersedia_mulai TIMESTAMPTZ",
    "ALTER TABLE sub_materi ADD COLUMN IF NOT EXISTS tersedia_mulai TIMESTAMPTZ",
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS terkunci BOOLEAN DEFAULT FALSE",
    "ALTER TABLE lkpd ADD COLUMN IF NOT EXISTS tersedia_mulai TIMESTAMPTZ",

    # ── Soal: pseudocode/flowchart di badan soal + pilihan + tipe kode ───────
    "ALTER TYPE tipesoalenum ADD VALUE IF NOT EXISTS 'kode'",
    "ALTER TABLE soal ADD COLUMN IF NOT EXISTS pseudocode_soal TEXT",
    "ALTER TABLE soal ADD COLUMN IF NOT EXISTS flowchart_soal TEXT",
    "ALTER TABLE pilihan_jawaban ADD COLUMN IF NOT EXISTS pseudocode_pilihan TEXT",
    """CREATE TABLE IF NOT EXISTS jawaban_kode (
        id               SERIAL PRIMARY KEY,
        soal_id          INTEGER NOT NULL REFERENCES soal(id) ON DELETE CASCADE,
        kunci_pseudocode TEXT
    )""",

    # ── Cache percakapan lanjutan LOGI + konteks materi ──────────────────────
    """CREATE TABLE IF NOT EXISTS logi_percakapan_cache (
        id               SERIAL PRIMARY KEY,
        soal_id          INTEGER NOT NULL REFERENCES soal(id) ON DELETE CASCADE,
        pertanyaan_hash  VARCHAR(64) NOT NULL,
        pertanyaan       TEXT NOT NULL,
        jawaban_logi     TEXT NOT NULL,
        dibuat_at        TIMESTAMPTZ DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS idx_logi_cache_soal_hash ON logi_percakapan_cache(soal_id, pertanyaan_hash)",
    """CREATE TABLE IF NOT EXISTS materi_konteks_cache (
        id             SERIAL PRIMARY KEY,
        sub_materi_id  INTEGER NOT NULL UNIQUE REFERENCES sub_materi(id) ON DELETE CASCADE,
        konteks_teks   TEXT NOT NULL,
        dibuat_at      TIMESTAMPTZ DEFAULT now(),
        diupdate_at    TIMESTAMPTZ DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS idx_materi_konteks_sub ON materi_konteks_cache(sub_materi_id)",
]

with engine.connect() as conn:
    for sql in migrations:
        label = sql.strip().splitlines()[0][:70]
        try:
            conn.execute(text(sql))
            conn.commit()
            print(f"  OK  {label}")
        except Exception as e:
            conn.rollback()
            print(f"  SKIP ({e!s:.60})")

print("\nSemua migration selesai.")
