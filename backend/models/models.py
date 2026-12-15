from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    Text,
    ForeignKey,
    DateTime,
    Enum,
    JSON,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base
import enum

class RoleEnum(str, enum.Enum):
    siswa = "siswa"
    guru = "guru"
    admin = "admin"

class TipeSoalEnum(str, enum.Enum):
    pg         = "pg"
    isian      = "isian"
    bf         = "bf"
    jodoh      = "jodoh"
    drag_drop  = "drag_drop"
    kode       = "kode"   # Jawaban berupa pseudocode / kode algoritma

class KategoriSoalEnum(str, enum.Enum):
    adaptive = "adaptive"
    pre_test = "pre_test"
    post_test = "post_test"
    remedial = "remedial"
    penguatan = "penguatan"  # Kuis Penguatan — soal khusus per sub-materi

class TipeKontenEnum(str, enum.Enum):
    teks = "teks"
    gambar = "gambar"
    video = "video"
    pdf = "pdf"

class IndikatorEnum(str, enum.Enum):
    keruntutan = "keruntutan"
    argumentasi = "argumentasi"
    kesimpulan = "kesimpulan"

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    nama = Column(String(100), nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    password = Column(String(255), nullable=False)
    role = Column(Enum(RoleEnum), default=RoleEnum.siswa)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    progress = relationship("ProgressSiswa", back_populates="siswa")
    mastery = relationship("MasterySiswa", back_populates="siswa")

class Materi(Base):
    __tablename__ = "materi"
    id = Column(Integer, primary_key=True, index=True)
    judul = Column(String(200), nullable=False)
    deskripsi = Column(Text)
    urutan = Column(Integer, default=0)
    terkunci = Column(Boolean, default=False)       # guru/admin kunci akses ke materi ini
    tersedia_mulai = Column(DateTime(timezone=True), nullable=True)  # null = selalu tersedia
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    sub_materi = relationship(
        "SubMateri",
        back_populates="materi",
        cascade="all, delete",
        order_by="SubMateri.urutan",
    )
    soal = relationship("Soal", back_populates="materi")
    progress = relationship("ProgressSiswa", back_populates="materi")
    mastery = relationship("MasterySiswa", back_populates="materi")

class SubMateri(Base):
    __tablename__ = "sub_materi"
    id = Column(Integer, primary_key=True, index=True)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    judul = Column(String(200), nullable=False)
    urutan = Column(Integer, default=0)
    urutan_global = Column(Integer, default=0)  # urutan dalam campuran sub-materi + LKPD
    terkunci = Column(Boolean, default=False)       # guru/admin kunci akses ke sub-materi ini
    tersedia_mulai = Column(DateTime(timezone=True), nullable=True)  # null = selalu tersedia
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    materi = relationship("Materi", back_populates="sub_materi")
    konten_blok = relationship(
        "KontenBlok",
        back_populates="sub_materi",
        cascade="all, delete",
        order_by="KontenBlok.urutan",
    )
    progress = relationship("ProgressSubMateri", back_populates="sub_materi")

class KontenBlok(Base):
    __tablename__ = "konten_blok"
    id = Column(Integer, primary_key=True, index=True)
    sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=False)
    tipe = Column(Enum(TipeKontenEnum), nullable=False)
    konten = Column(Text)  # untuk teks (HTML dari rich editor)
    url = Column(Text)  # untuk gambar/video/pdf (Cloudinary URL)
    public_id = Column(Text)  # untuk Cloudinary public_id (keperluan delete)
    teks_ekstrak = Column(Text, nullable=True)  # hasil extract teks dari PDF (untuk konteks AI)
    keterangan = Column(Text, nullable=True)    # caption gambar — tampil ke siswa + bantu AI
    urutan = Column(Integer, default=0)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    sub_materi = relationship("SubMateri", back_populates="konten_blok")

class Soal(Base):
    __tablename__ = "soal"
    id              = Column(Integer, primary_key=True, index=True)
    materi_id       = Column(Integer, ForeignKey("materi.id"), nullable=True)
    sub_materi_id   = Column(Integer, ForeignKey("sub_materi.id"), nullable=True)
    pertanyaan      = Column(Text, nullable=False)
    pseudocode_soal = Column(Text, nullable=True)   # pseudocode/flowchart di badan soal (opsional)
    flowchart_soal  = Column(Text, nullable=True)   # URL gambar flowchart di badan soal (opsional)
    tipe            = Column(Enum(TipeSoalEnum), nullable=False)
    kategori        = Column(Enum(KategoriSoalEnum), default=KategoriSoalEnum.adaptive)
    indikator       = Column(Enum(IndikatorEnum), nullable=True)
    tier            = Column(Integer, default=1)
    parent_soal_id  = Column(Integer, ForeignKey("soal.id"), nullable=True)
    level           = Column(Integer, nullable=True)
    poin            = Column(Integer, default=10)
    gambar_url      = Column(Text, nullable=True)
    dibuat_oleh     = Column(Integer, ForeignKey("users.id"), nullable=True)
    dibuat_at       = Column(DateTime(timezone=True), server_default=func.now())

    materi         = relationship("Materi", back_populates="soal")
    pilihan        = relationship("PilihanJawaban", back_populates="soal", cascade="all, delete")
    jawaban_isian  = relationship("JawabanIsian", back_populates="soal", cascade="all, delete")
    jawaban_bf     = relationship("JawabanBF", back_populates="soal", cascade="all, delete")
    jawaban_kode   = relationship("JawabanKode", back_populates="soal", cascade="all, delete")
    pasangan_jodoh = relationship("PasanganJodoh", back_populates="soal", cascade="all, delete")
    langkah_drag_drop = relationship("LangkahDragDrop", back_populates="soal", cascade="all, delete",
                                     order_by="LangkahDragDrop.urutan_benar")

    tier2 = relationship(
    "Soal",
    foreign_keys="[Soal.parent_soal_id]",
    primaryjoin="Soal.id == Soal.parent_soal_id",
    remote_side="[Soal.id]",
    uselist=False
)

class PilihanJawaban(Base):
    __tablename__ = "pilihan_jawaban"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    teks_pilihan      = Column(Text, nullable=True)
    gambar_url        = Column(Text, nullable=True)
    pseudocode_pilihan = Column(Text, nullable=True)   # pseudocode di pilihan PG (opsional)
    adalah_benar = Column(Boolean, default=False)
    soal = relationship("Soal", back_populates="pilihan")

class JawabanIsian(Base):
    __tablename__ = "jawaban_isian"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    kunci_jawaban = Column(Text, nullable=False)
    toleransi_typo = Column(Boolean, default=False)
    soal = relationship("Soal", back_populates="jawaban_isian")

class JawabanBF(Base):
    __tablename__ = "jawaban_bf"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_benar = Column(Boolean, nullable=False)
    soal = relationship("Soal", back_populates="jawaban_bf")

class JawabanKode(Base):
    """Kunci jawaban untuk soal tipe kode (pseudocode/algoritma).
    Menyimpan kunci pseudocode untuk referensi guru; penilaian manual oleh guru.
    """
    __tablename__ = "jawaban_kode"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    kunci_pseudocode = Column(Text, nullable=True)   # contoh jawaban / rubrik pseudocode
    soal = relationship("Soal", back_populates="jawaban_kode")

class PasanganJodoh(Base):
    __tablename__ = "pasangan_jodoh"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    kolom_kiri = Column(Text, nullable=True)          # teks bisa kosong jika pakai gambar
    kolom_kanan = Column(Text, nullable=True)
    kolom_kiri_gambar = Column(Text, nullable=True)   # URL gambar kolom kiri (opsional)
    kolom_kanan_gambar = Column(Text, nullable=True)  # URL gambar kolom kanan (opsional)
    soal = relationship("Soal", back_populates="pasangan_jodoh")

class LangkahDragDrop(Base):
    __tablename__ = "langkah_drag_drop"
    id = Column(Integer, primary_key=True, index=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    teks = Column(Text, nullable=True)        # teks langkah (opsional jika ada gambar)
    gambar_url = Column(Text, nullable=True)  # gambar langkah (opsional)
    urutan_benar = Column(Integer, nullable=False)  # urutan yang benar (0-based)
    soal = relationship("Soal", back_populates="langkah_drag_drop")

class ProgressSiswa(Base):
    __tablename__ = "progress_siswa"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    pre_test_selesai = Column(Boolean, default=False)
    materi_selesai = Column(Boolean, default=False)
    quiz_selesai = Column(Boolean, default=False)
    remedial_diperlukan = Column(Boolean, default=False)   # ada sub-materi lemah
    remedial_selesai = Column(Boolean, default=False)      # sudah ikut sesi remedial
    penguatan_diperlukan = Column(Boolean, default=False)  # ada sub-materi < 70% → wajib kuis penguatan
    penguatan_selesai = Column(Boolean, default=False)     # sudah selesai kuis penguatan
    post_test_selesai = Column(Boolean, default=False)
    update_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    siswa = relationship("User", back_populates="progress")
    materi = relationship("Materi", back_populates="progress")

class ProgressSubMateri(Base):
    __tablename__ = "progress_sub_materi"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=False)
    selesai = Column(Boolean, default=False)          # sudah baca
    quiz_selesai = Column(Boolean, default=False)     # sudah kerjakan quiz adaptive
    quiz_level_akhir = Column(Integer, nullable=True) # level akhir quiz (1/2/3)
    kuis_komprehensif_selesai = Column(Boolean, default=False)  # sudah kerjakan kuis komprehensif
    update_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    sub_materi = relationship("SubMateri", back_populates="progress")

class MasterySiswa(Base):
    __tablename__ = "mastery_siswa"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    skor_rata = Column(Integer, default=0)
    total_quiz = Column(Integer, default=0)
    update_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    siswa = relationship("User", back_populates="mastery")
    materi = relationship("Materi", back_populates="mastery")

class QuizSession(Base):
    __tablename__ = "quiz_session"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=True)  # quiz per sub-materi
    level_awal = Column(Integer, default=2)
    level_sekarang = Column(Integer, default=2)
    level_akhir = Column(Integer, nullable=True)
    pengulangan_l2 = Column(Integer, default=0)
    skor = Column(Integer, default=0)
    selesai = Column(Boolean, default=False)
    urutan_soal = Column(JSON, nullable=True)  # {level: [soal_id, ...]} — urutan per-user persisten
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    jawaban = relationship("JawabanSiswa", back_populates="session")

class JawabanSiswa(Base):
    __tablename__ = "jawaban_siswa"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("quiz_session.id"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_raw = Column(Text)
    adalah_benar = Column(Boolean)
    percobaan_ke = Column(Integer, default=1)
    level = Column(Integer, default=2)
    dijawab_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("QuizSession", back_populates="jawaban")

class AIFeedback(Base):
    __tablename__ = "ai_feedback"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    session_id = Column(Integer, ForeignKey("quiz_session.id"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_siswa = Column(Text)
    feedback_ai = Column(Text)
    percakapan = Column(JSON, default=list)  # thread tanya-jawab lanjutan [{role, teks, waktu}]
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())


class HintCache(Base):
    """
    Cache hint AI global per soal — berbagi antar semua user & session.
    Key: soal_id + hash konten pertanyaan (agar invalidate otomatis jika soal diubah).
    Hanya menyimpan hint terbaik (bukan percakapan lanjutan).
    """
    __tablename__ = "hint_cache"
    id           = Column(Integer, primary_key=True, index=True)
    soal_id      = Column(Integer, ForeignKey("soal.id"), nullable=False, index=True)
    konten_hash  = Column(String(64), nullable=False, index=True)  # SHA-256 konten soal
    hint         = Column(Text, nullable=False)
    refleksi     = Column(Text, nullable=True)
    dibuat_at    = Column(DateTime(timezone=True), server_default=func.now())


class TokenBlacklist(Base):
    __tablename__ = "token_blacklist"
    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(255), unique=True, nullable=False, index=True)
    expired_at = Column(DateTime(timezone=True), nullable=False)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

class PrePostSession(Base):
    __tablename__ = "pre_post_session"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    tipe = Column(String(10), nullable=False)  # pre_test / post_test
    skor = Column(Integer, default=0)
    selesai = Column(Boolean, default=False)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    jawaban = relationship("JawabanPrePost", back_populates="session")

class JawabanPrePost(Base):
    __tablename__ = "jawaban_pre_post"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("pre_post_session.id"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_raw = Column(Text)
    adalah_benar = Column(Boolean)
    dijawab_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("PrePostSession", back_populates="jawaban")

class Pelanggaran(Base):
    __tablename__ = "pelanggaran"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    session_id = Column(Integer, ForeignKey("pre_post_session.id"), nullable=False)
    tipe = Column(String(50), nullable=False)  # "tab_switch", "fullscreen_exit", "blur"
    jumlah = Column(Integer, default=1)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

class MediaFile(Base):
    __tablename__ = "media_file"
    id = Column(Integer, primary_key=True, index=True)
    public_id = Column(String(255), nullable=False)
    url = Column(Text, nullable=False)
    tipe = Column(String(20), nullable=False)  # image, video, pdf
    sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=True)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=True)
    keterangan = Column(Text, nullable=True)  # caption/alt text dari guru
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())


class MediaCache(Base):
    """
    Cache deskripsi teks untuk gambar dan PDF.
    Key: hash SHA-256 dari URL — unik per file, otomatis invalid jika file diganti.
    Dipakai LOGI untuk memahami konten visual tanpa kirim ulang ke AI.
    """
    __tablename__ = "media_cache"
    id = Column(Integer, primary_key=True, index=True)
    url_hash = Column(String(64), unique=True, nullable=False, index=True)
    url = Column(Text, nullable=False)
    tipe = Column(String(20), nullable=False)  # image, pdf
    deskripsi = Column(Text, nullable=False)   # hasil deskripsi dari Gemini
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

class RemedialSession(Base):
    __tablename__ = "remedial_session"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    sub_materi_lemah = Column(JSON, nullable=False)
    percobaan_ke = Column(Integer, default=1)
    skor = Column(Integer, default=0)
    selesai = Column(Boolean, default=False)
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    jawaban = relationship("JawabanRemedial", back_populates="session")

class JawabanRemedial(Base):
    __tablename__ = "jawaban_remedial"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("remedial_session.id"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_raw = Column(Text)
    adalah_benar = Column(Boolean)
    dijawab_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("RemedialSession", back_populates="jawaban")


class PenguatanSession(Base):
    """Sesi Kuis Penguatan — wajib jika ada sub-materi < 70%."""
    __tablename__ = "penguatan_session"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    sub_materi_lemah = Column(JSON, nullable=False)  # list sub_materi_id yang lemah
    indikator_lemah = Column(JSON, nullable=True)    # list indikator lemah (keruntutan/argumentasi/kesimpulan)
    skor = Column(Integer, default=0)
    benar = Column(Integer, default=0)
    total = Column(Integer, default=0)
    selesai = Column(Boolean, default=False)
    percakapan_logi = Column(JSON, default=dict)   # {soal_id: [{role, teks, waktu}]}
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    jawaban = relationship("JawabanPenguatan", back_populates="session", cascade="all, delete")


class JawabanPenguatan(Base):
    __tablename__ = "jawaban_penguatan"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("penguatan_session.id"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_raw = Column(Text)
    adalah_benar = Column(Boolean)
    dijawab_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("PenguatanSession", back_populates="jawaban")


class KuisKomprehensifSession(Base):
    """Sesi Kuis Komprehensif — wajib per sub-materi, soal dari adaptive semua level (L1→L3)."""
    __tablename__ = "kuis_komprehensif_session"
    id = Column(Integer, primary_key=True, index=True)
    siswa_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    materi_id = Column(Integer, ForeignKey("materi.id"), nullable=False)
    sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=False)
    skor = Column(Integer, default=0)
    benar = Column(Integer, default=0)
    total = Column(Integer, default=0)
    selesai = Column(Boolean, default=False)
    percakapan_logi = Column(JSON, default=dict)   # {soal_id: [{role, teks, waktu}]}
    dibuat_at = Column(DateTime(timezone=True), server_default=func.now())

    jawaban = relationship("JawabanKuisKomprehensif", back_populates="session", cascade="all, delete")


class JawabanKuisKomprehensif(Base):
    __tablename__ = "jawaban_kuis_komprehensif"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("kuis_komprehensif_session.id", ondelete="CASCADE"), nullable=False)
    soal_id = Column(Integer, ForeignKey("soal.id"), nullable=False)
    jawaban_raw = Column(Text)
    adalah_benar = Column(Boolean)
    dijawab_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("KuisKomprehensifSession", back_populates="jawaban")


# ─── LKPD (Lembar Kerja Peserta Didik) ───────────────────────────────────────

class TipeBlokirLkpdEnum(str, enum.Enum):
    teks_instruksi   = "teks_instruksi"    # konten read-only dari guru
    isian_panjang    = "isian_panjang"     # textarea rich
    isian_singkat    = "isian_singkat"     # input text satu baris
    pseudocode       = "pseudocode"        # editor monospace
    flowchart_upload = "flowchart_upload"  # upload gambar (legacy)
    tabel_variabel   = "tabel_variabel"    # tabel state tracing interaktif
    soal             = "soal"              # soal dengan kolom jawaban (multi-tipe)
    gambar           = "gambar"            # blok gambar standalone


class Lkpd(Base):
    """Lembar Kerja Peserta Didik — sejajar dengan SubMateri dalam satu Materi."""
    __tablename__ = "lkpd"
    id              = Column(Integer, primary_key=True, index=True)
    materi_id       = Column(Integer, ForeignKey("materi.id"), nullable=False)
    judul           = Column(String(200), nullable=False)
    deskripsi       = Column(Text, nullable=True)
    urutan          = Column(Integer, default=0)
    urutan_global   = Column(Integer, default=0)  # urutan dalam campuran sub-materi + LKPD
    # Fitur D: opsional lock sampai sub-materi tertentu selesai
    kunci_sub_materi_id = Column(Integer, ForeignKey("sub_materi.id"), nullable=True)
    # Rubrik penilaian dinamis: [{id, nama, deskripsi}]
    # Contoh: [{"id":"r1","nama":"Keruntutan","deskripsi":"Urutan langkah logis"},...]
    rubrik_definisi = Column(JSON, default=list)
    # Tenggat pengumpulan (opsional)
    tenggat_at      = Column(DateTime(timezone=True), nullable=True)
    setelah_tenggat = Column(String(10), default="tutup")              # "tutup" | "telat"
    # Lock manual oleh guru/admin + jadwal buka otomatis
    terkunci        = Column(Boolean, default=False)
    tersedia_mulai  = Column(DateTime(timezone=True), nullable=True)   # null = selalu tersedia
    dibuat_oleh     = Column(Integer, ForeignKey("users.id"), nullable=True)
    dibuat_at       = Column(DateTime(timezone=True), server_default=func.now())

    blok    = relationship("BlokirLkpd", back_populates="lkpd",
                           cascade="all, delete", order_by="BlokirLkpd.urutan")
    sesi    = relationship("SesiLkpd", back_populates="lkpd", cascade="all, delete")


class BlokirLkpd(Base):
    """Pad/blok konten dalam satu LKPD (instruksi, isian, pseudocode, dsb.)."""
    __tablename__ = "blokir_lkpd"
    id          = Column(Integer, primary_key=True, index=True)
    lkpd_id     = Column(Integer, ForeignKey("lkpd.id"), nullable=False)
    tipe        = Column(Enum(TipeBlokirLkpdEnum), nullable=False)
    urutan      = Column(Integer, default=0)
    # Metadata blok: label, placeholder, deskripsi kolom tabel, dsb.
    meta        = Column(JSON, nullable=True)
    # Konten read-only untuk teks_instruksi (HTML)
    konten      = Column(Text, nullable=True)
    dibuat_at   = Column(DateTime(timezone=True), server_default=func.now())

    lkpd     = relationship("Lkpd", back_populates="blok")
    jawaban  = relationship("JawabanBlokirLkpd", back_populates="blok",
                            cascade="all, delete")


class SesiLkpd(Base):
    """Sesi pengerjaan LKPD per siswa."""
    __tablename__ = "sesi_lkpd"
    id              = Column(Integer, primary_key=True, index=True)
    siswa_id        = Column(Integer, ForeignKey("users.id"), nullable=False)
    lkpd_id         = Column(Integer, ForeignKey("lkpd.id"), nullable=False)
    # draft | dikumpulkan | dinilai
    status          = Column(String(20), default="draft")
    # Penilaian guru — nilai total dihitung otomatis dari rubrik
    nilai           = Column(Integer, nullable=True)           # 0-100 (otomatis)
    # Rubrik dinamis: [{id, nama, nilai}] — mengikuti rubrik_definisi di Lkpd
    rubrik_custom   = Column(JSON, nullable=True)
    # Kolom lama (backward compat — tidak dipakai untuk LKPD baru)
    rubrik_keruntutan  = Column(Integer, nullable=True)
    rubrik_argumentasi = Column(Integer, nullable=True)
    rubrik_kesimpulan  = Column(Integer, nullable=True)
    feedback_guru   = Column(Text, nullable=True)
    # Tenggat: ditandai jika dikumpulkan setelah tenggat (setelah_tenggat == "telat")
    catatan_telat      = Column(Boolean, default=False)
    # Jejak guru/admin yang membuka kembali sesi ini
    dibuka_kembali_oleh = Column(Integer, ForeignKey("users.id"), nullable=True)
    dibuka_kembali_at   = Column(DateTime, nullable=True)
    dikumpulkan_at  = Column(DateTime(timezone=True), nullable=True)
    dinilai_at      = Column(DateTime(timezone=True), nullable=True)
    dibuat_at       = Column(DateTime(timezone=True), server_default=func.now())

    lkpd    = relationship("Lkpd", back_populates="sesi")
    jawaban = relationship("JawabanBlokirLkpd", back_populates="sesi",
                           cascade="all, delete")


class JawabanBlokirLkpd(Base):
    """Jawaban siswa untuk satu blok dalam satu sesi LKPD."""
    __tablename__ = "jawaban_blokir_lkpd"
    id          = Column(Integer, primary_key=True, index=True)
    sesi_id     = Column(Integer, ForeignKey("sesi_lkpd.id"), nullable=False)
    blok_id     = Column(Integer, ForeignKey("blokir_lkpd.id"), nullable=False)
    # Konten jawaban: teks/HTML/JSON (tabel)/URL gambar
    konten      = Column(Text, nullable=True)
    dijawab_at  = Column(DateTime(timezone=True), server_default=func.now())

    sesi    = relationship("SesiLkpd", back_populates="jawaban")
    blok    = relationship("BlokirLkpd", back_populates="jawaban")


# ─── Cache percakapan lanjutan LOGI ──────────────────────────────────────────

class LoGiPercakapanCache(Base):
    """
    Cache jawaban LOGI untuk pertanyaan lanjutan siswa.
    Key: soal_id + SHA-256(pertanyaan_siswa) — shared antar semua siswa & session.
    Jika pertanyaan mirip/identik pada soal yang sama → hemat token, tidak perlu generate ulang.
    """
    __tablename__ = "logi_percakapan_cache"
    id              = Column(Integer, primary_key=True, index=True)
    soal_id         = Column(Integer, ForeignKey("soal.id", ondelete="CASCADE"), nullable=False, index=True)
    pertanyaan_hash = Column(String(64), nullable=False, index=True)  # SHA-256 lowercase pertanyaan
    pertanyaan      = Column(Text, nullable=False)                    # teks asli untuk referensi
    jawaban_logi    = Column(Text, nullable=False)
    dibuat_at       = Column(DateTime(timezone=True), server_default=func.now())


class MateriKonteksCache(Base):
    """
    Cache ringkasan teks konteks materi yang sudah di-build untuk AI.
    Key: sub_materi_id — diinvalidasi otomatis saat konten blok diupdate.
    Menghemat token: AI tidak perlu re-read materi yang sama berulang kali.
    """
    __tablename__ = "materi_konteks_cache"
    id             = Column(Integer, primary_key=True, index=True)
    sub_materi_id  = Column(Integer, ForeignKey("sub_materi.id", ondelete="CASCADE"),
                            nullable=False, unique=True, index=True)
    konteks_teks   = Column(Text, nullable=False)   # teks sudah di-build (strip HTML, deskripsi gambar, dll.)
    dibuat_at      = Column(DateTime(timezone=True), server_default=func.now())
    diupdate_at    = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
