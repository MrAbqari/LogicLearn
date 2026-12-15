from pydantic import BaseModel, EmailStr, field_validator
from typing import Optional, List
from enum import Enum

class RoleEnum(str, Enum):
    siswa = "siswa"
    guru = "guru"
    admin = "admin"

class RegisterRequest(BaseModel):
    nama: str
    email: EmailStr
    password: str
    role: RoleEnum = RoleEnum.siswa

    @field_validator("password")
    @classmethod
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password minimal 8 karakter")
        if len(v) > 72:
            raise ValueError("Password maksimal 72 karakter")
        return v

    @field_validator("nama")
    @classmethod
    def validate_nama(cls, v):
        if len(v.strip()) < 2:
            raise ValueError("Nama minimal 2 karakter")
        # Cegah karakter berbahaya
        import re
        if re.search(r'[<>"\']', v):
            raise ValueError("Nama mengandung karakter tidak valid")
        return v.strip()

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    nama: str
    id: int

class UserResponse(BaseModel):
    id: int
    nama: str
    email: str
    role: str

    class Config:
        from_attributes = True

class KontenBlokResponse(BaseModel):
    id: int
    tipe: str
    konten: Optional[str] = None
    url: Optional[str] = None
    keterangan: Optional[str] = None  # caption gambar — tampil ke siswa + konteks LOGI
    urutan: int

    class Config:
        from_attributes = True

class SubMateriCreate(BaseModel):
    judul: str
    urutan: int = 0

class SubMateriResponse(BaseModel):
    id: int
    judul: str
    urutan: int
    terkunci: bool = False
    konten_blok: List[KontenBlokResponse] = []

    class Config:
        from_attributes = True

class MateriCreate(BaseModel):
    judul: str
    deskripsi: Optional[str] = None
    urutan: int = 0

class MateriUpdate(BaseModel):
    judul: Optional[str] = None
    deskripsi: Optional[str] = None
    urutan: Optional[int] = None
    terkunci: Optional[bool] = None

class MateriResponse(BaseModel):
    id: int
    judul: str
    deskripsi: Optional[str] = None
    urutan: int
    terkunci: bool = False
    sub_materi: List[SubMateriResponse] = []

    class Config:
        from_attributes = True

class MateriListResponse(BaseModel):
    id: int
    judul: str
    deskripsi: Optional[str] = None
    urutan: int
    terkunci: bool = False

    class Config:
        from_attributes = True

class PilihanJawabanCreate(BaseModel):
    teks_pilihan: Optional[str] = None
    gambar_url: Optional[str] = None
    pseudocode_pilihan: Optional[str] = None   # pseudocode di pilihan PG (opsional)
    adalah_benar: bool = False

class JawabanIsianCreate(BaseModel):
    kunci_jawaban: str
    toleransi_typo: bool = False

class JawabanBFCreate(BaseModel):
    jawaban_benar: bool

class JawabanKodeCreate(BaseModel):
    kunci_pseudocode: Optional[str] = None   # contoh jawaban pseudocode (opsional)

class PasanganJodohCreate(BaseModel):
    kolom_kiri: Optional[str] = None
    kolom_kanan: Optional[str] = None
    kolom_kiri_gambar: Optional[str] = None
    kolom_kanan_gambar: Optional[str] = None

class LangkahDragDropCreate(BaseModel):
    teks: Optional[str] = None
    gambar_url: Optional[str] = None
    urutan_benar: int

class SoalCreate(BaseModel):
    materi_id: Optional[int] = None
    sub_materi_id: Optional[int] = None
    pertanyaan: str
    pseudocode_soal: Optional[str] = None    # pseudocode di badan soal (opsional)
    flowchart_soal: Optional[str] = None     # URL gambar flowchart di badan soal (opsional)
    tipe: str
    kategori: str = "adaptive"
    indikator: Optional[str] = None
    tier: int = 1
    parent_soal_id: Optional[int] = None
    level: Optional[int] = None
    poin: int = 10
    pilihan: Optional[List[PilihanJawabanCreate]] = None
    jawaban_isian: Optional[JawabanIsianCreate] = None
    jawaban_bf: Optional[JawabanBFCreate] = None
    jawaban_kode: Optional[JawabanKodeCreate] = None
    pasangan_jodoh: Optional[List[PasanganJodohCreate]] = None
    langkah_drag_drop: Optional[List[LangkahDragDropCreate]] = None

    @field_validator("tipe")
    @classmethod
    def validate_tipe(cls, v):
        if v not in ["pg", "isian", "bf", "jodoh", "drag_drop", "kode"]:
            raise ValueError("Tipe soal harus: pg, isian, bf, jodoh, drag_drop, atau kode")
        return v
    @field_validator("kategori")
    @classmethod
    def validate_kategori(cls, v):
        if v not in ["adaptive", "pre_test", "post_test", "remedial", "penguatan"]:
            raise ValueError("Kategori harus: adaptive, pre_test, post_test, remedial, atau penguatan")
        return v

    @field_validator("indikator")
    @classmethod
    def validate_indikator(cls, v):
        if v and v not in ["keruntutan", "argumentasi", "kesimpulan"]:
            raise ValueError("Indikator tidak valid")
        return v

class PilihanJawabanResponse(BaseModel):
    id: int
    teks_pilihan: Optional[str] = None
    gambar_url: Optional[str] = None
    pseudocode_pilihan: Optional[str] = None
    adalah_benar: bool

    class Config:
        from_attributes = True

class PasanganJodohResponse(BaseModel):
    id: int
    kolom_kiri: Optional[str] = None
    kolom_kanan: Optional[str] = None
    kolom_kiri_gambar: Optional[str] = None
    kolom_kanan_gambar: Optional[str] = None

    class Config:
        from_attributes = True

class LangkahDragDropResponse(BaseModel):
    id: int
    teks: Optional[str] = None
    gambar_url: Optional[str] = None
    urutan_benar: int

    class Config:
        from_attributes = True

class JawabanIsianResponse(BaseModel):
    id: int
    kunci_jawaban: str
    toleransi_typo: bool

    class Config:
        from_attributes = True

class JawabanBFResponse(BaseModel):
    id: int
    jawaban_benar: bool

    class Config:
        from_attributes = True

class JawabanKodeResponse(BaseModel):
    id: int
    kunci_pseudocode: Optional[str] = None

    class Config:
        from_attributes = True

class SoalResponse(BaseModel):
    id: int
    materi_id: Optional[int] = None
    sub_materi_id: Optional[int] = None
    pertanyaan: str
    pseudocode_soal: Optional[str] = None
    flowchart_soal: Optional[str] = None
    tipe: str
    kategori: str
    indikator: Optional[str] = None
    tier: int = 1
    parent_soal_id: Optional[int] = None
    level: Optional[int] = None
    poin: int
    gambar_url: Optional[str] = None
    pilihan: List[PilihanJawabanResponse] = []
    jawaban_isian: List[JawabanIsianResponse] = []
    jawaban_bf: List[JawabanBFResponse] = []
    jawaban_kode: List[JawabanKodeResponse] = []
    pasangan_jodoh: List[PasanganJodohResponse] = []
    langkah_drag_drop: List[LangkahDragDropResponse] = []

    class Config:
        from_attributes = True

class SoalUntukSiswa(BaseModel):
    id: int
    pertanyaan: str
    pseudocode_soal: Optional[str] = None
    flowchart_soal: Optional[str] = None
    tipe: str
    indikator: Optional[str] = None
    tier: int = 1
    parent_soal_id: Optional[int] = None
    level: Optional[int] = None
    poin: int
    gambar_url: Optional[str] = None
    pilihan: List[PilihanJawabanResponse] = []
    pasangan_jodoh: List[PasanganJodohResponse] = []

    class Config:
        from_attributes = True

class MulaiQuizRequest(BaseModel):
    materi_id: int
    sub_materi_id: Optional[int] = None  # wajib untuk quiz per sub-materi

class JawabSoalRequest(BaseModel):
    soal_id: int
    jawaban_raw: str

class MintaHintRequest(BaseModel):
    soal_id: int
    jawaban_siswa: str

class JawabanSiswaResponse(BaseModel):
    soal_id: int
    adalah_benar: bool
    percobaan_ke: int
    pesan: str
    hint_tersedia: bool = False
    mode_klarifikasi: bool = False  # True untuk BF yang salah — klarifikasi otomatis


class SessionResponse(BaseModel):
    id: int
    materi_id: int
    level_sekarang: int
    skor: int
    selesai: bool
    hasil: Optional[str] = None
    sub_materi_perlu_belajar: Optional[List[dict]] = None  # untuk status perlu_belajar_ulang

    class Config:
        from_attributes = True

class HintResponse(BaseModel):
    hint: str
    soal_id: int
    refleksi: Optional[str] = None   # pertanyaan refleksi AI sesuai indikator

class ProgressResponse(BaseModel):
    materi_id: int
    pre_test_selesai: bool
    materi_selesai: bool
    quiz_selesai: bool
    post_test_selesai: bool

    class Config:
        from_attributes = True
