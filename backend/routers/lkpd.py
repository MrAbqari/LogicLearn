"""
Router LKPD (Lembar Kerja Peserta Didik)
- Guru: kelola LKPD & blok konten, beri nilai
- Siswa: buka, isi draf, kumpulkan, tanya LOGI
"""
from __future__ import annotations
import os, json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    Lkpd, BlokirLkpd, SesiLkpd, JawabanBlokirLkpd,
    Materi, SubMateri, User, ProgressSubMateri,
    RoleEnum,
)
from utils.auth import get_current_user, require_guru

router = APIRouter(prefix="/lkpd", tags=["LKPD"])


# ─── Helper ───────────────────────────────────────────────────────────────────

def _parse_dt(nilai):
    """Parse ISO datetime (string) → datetime timezone-aware UTC, atau None."""
    if nilai in (None, ""):
        return None
    if isinstance(nilai, datetime):
        dt = nilai
    else:
        try:
            dt = datetime.fromisoformat(str(nilai).replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _sudah_lewat_tenggat(lkpd: Lkpd) -> bool:
    """True jika sekarang sudah melewati tenggat_at LKPD ini."""
    tenggat = _parse_dt(lkpd.tenggat_at) if not isinstance(lkpd.tenggat_at, datetime) else lkpd.tenggat_at
    if tenggat is None:
        return False
    if tenggat.tzinfo is None:
        tenggat = tenggat.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) > tenggat


def _iso(dt) -> str | None:
    if dt is None:
        return None
    if isinstance(dt, str):
        return dt
    return dt.isoformat()


def _cek_akses_siswa(lkpd: Lkpd, siswa_id: int, db: Session) -> None:
    """Cek apakah LKPD ini terkunci untuk siswa.
    Urutan cek: (1) lock manual/jadwal, (2) kunci_sub_materi_id.
    """
    sekarang = datetime.now(timezone.utc)

    # (1a) Lock manual
    if lkpd.terkunci:
        raise HTTPException(status_code=403, detail="LKPD ini sedang dikunci oleh guru.")

    # (1b) Belum waktunya dibuka
    if lkpd.tersedia_mulai:
        mulai = _parse_dt(lkpd.tersedia_mulai) if not isinstance(lkpd.tersedia_mulai, datetime) else lkpd.tersedia_mulai
        if mulai and mulai.tzinfo is None:
            mulai = mulai.replace(tzinfo=timezone.utc)
        if mulai and sekarang < mulai:
            raise HTTPException(
                status_code=403,
                detail=f"LKPD ini belum bisa diakses. Buka mulai {mulai.strftime('%d %b %Y %H:%M')} WIB.",
            )

    # (2) kunci_sub_materi_id
    if not lkpd.kunci_sub_materi_id:
        return  # tidak dikunci
    prog = (
        db.query(ProgressSubMateri)
        .filter(
            ProgressSubMateri.siswa_id == siswa_id,
            ProgressSubMateri.sub_materi_id == lkpd.kunci_sub_materi_id,
        )
        .first()
    )
    if not prog or not prog.quiz_selesai:
        sub = db.query(SubMateri).filter(SubMateri.id == lkpd.kunci_sub_materi_id).first()
        raise HTTPException(
            status_code=403,
            detail=f"LKPD ini terkunci. Selesaikan sub-materi '{sub.judul if sub else '?'}' terlebih dahulu.",
        )


def _fmt_lkpd(lkpd: Lkpd, siswa_id: int | None, db: Session) -> dict:
    sesi = None
    if siswa_id:
        sesi = (
            db.query(SesiLkpd)
            .filter(SesiLkpd.siswa_id == siswa_id, SesiLkpd.lkpd_id == lkpd.id)
            .order_by(SesiLkpd.id.desc())
            .first()
        )
    return {
        "id": lkpd.id,
        "judul": lkpd.judul,
        "deskripsi": lkpd.deskripsi,
        "urutan": lkpd.urutan,
        "urutan_global": lkpd.urutan_global if lkpd.urutan_global is not None else lkpd.urutan * 2 + 1,
        "materi_id": lkpd.materi_id,
        "kunci_sub_materi_id": lkpd.kunci_sub_materi_id,
        "jumlah_blok": len(lkpd.blok),
        "rubrik_definisi": lkpd.rubrik_definisi or [],
        "tenggat_at": _iso(lkpd.tenggat_at),
        "setelah_tenggat": lkpd.setelah_tenggat or "tutup",
        "terkunci": bool(lkpd.terkunci),
        "tersedia_mulai": _iso(lkpd.tersedia_mulai),
        "status_siswa": sesi.status if sesi else "belum",
        "sesi_id": sesi.id if sesi else None,
        "nilai": sesi.nilai if sesi else None,
        "catatan_telat": (sesi.catatan_telat if sesi else False) or False,
    }


# ─── Guru: Kelola LKPD ───────────────────────────────────────────────────────

@router.get("/materi/{materi_id}")
def list_lkpd(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Daftar semua LKPD dalam satu materi."""
    lkpd_list = (
        db.query(Lkpd)
        .filter(Lkpd.materi_id == materi_id)
        .order_by(Lkpd.urutan)
        .all()
    )
    siswa_id = current_user.id if current_user.role == RoleEnum.siswa else None
    return [_fmt_lkpd(l, siswa_id, db) for l in lkpd_list]


@router.post("/materi/{materi_id}")
def create_lkpd(
    materi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Buat LKPD baru dalam satu materi."""
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    lkpd = Lkpd(
        materi_id=materi_id,
        judul=data.get("judul", "LKPD Baru"),
        deskripsi=data.get("deskripsi"),
        urutan=data.get("urutan", 0),
        kunci_sub_materi_id=data.get("kunci_sub_materi_id"),
        tenggat_at=_parse_dt(data.get("tenggat_at")),
        setelah_tenggat=data.get("setelah_tenggat", "tutup"),
        terkunci=bool(data.get("terkunci", False)),
        tersedia_mulai=_parse_dt(data.get("tersedia_mulai")),
        dibuat_oleh=current_user.id,
    )
    db.add(lkpd)
    db.commit()
    db.refresh(lkpd)
    return {"id": lkpd.id, "judul": lkpd.judul, "urutan": lkpd.urutan}


@router.put("/{lkpd_id}")
def update_lkpd(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")
    for field in ("judul", "deskripsi", "urutan", "kunci_sub_materi_id", "rubrik_definisi", "setelah_tenggat", "terkunci"):
        if field in data:
            setattr(lkpd, field, data[field])
    if "tenggat_at" in data:
        lkpd.tenggat_at = _parse_dt(data.get("tenggat_at"))
    if "tersedia_mulai" in data:
        lkpd.tersedia_mulai = _parse_dt(data.get("tersedia_mulai"))
    db.commit()
    return {"ok": True}


@router.put("/{lkpd_id}/terkunci")
def set_lkpd_terkunci(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Kunci / buka kunci akses siswa ke LKPD. Body: {"terkunci": bool}"""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")
    lkpd.terkunci = bool(data.get("terkunci", False))
    db.commit()
    return {"id": lkpd.id, "terkunci": lkpd.terkunci}


@router.put("/{lkpd_id}/tersedia-mulai")
def set_lkpd_tersedia_mulai(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Set jadwal buka otomatis LKPD. Body: {"tersedia_mulai": "ISO8601 | null"}"""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")
    lkpd.tersedia_mulai = _parse_dt(data.get("tersedia_mulai"))
    db.commit()
    return {"id": lkpd.id, "tersedia_mulai": _iso(lkpd.tersedia_mulai)}


@router.put("/{lkpd_id}/rubrik")
def update_rubrik_lkpd(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Simpan definisi rubrik untuk LKPD ini.
    Body: {"rubrik": [{"id": "r1", "nama": "Keruntutan", "deskripsi": "..."}, ...]}
    Maksimal 10 rubrik, skala nilai 1-4.
    """
    from sqlalchemy.orm.attributes import flag_modified
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")

    rubrik = data.get("rubrik", [])
    if len(rubrik) > 10:
        raise HTTPException(status_code=400, detail="Maksimal 10 rubrik per LKPD")
    for r in rubrik:
        if not r.get("nama", "").strip():
            raise HTTPException(status_code=400, detail="Nama rubrik tidak boleh kosong")

    lkpd.rubrik_definisi = rubrik
    flag_modified(lkpd, "rubrik_definisi")
    db.commit()
    return {"ok": True, "jumlah": len(rubrik)}


@router.delete("/{lkpd_id}")
def delete_lkpd(
    lkpd_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")
    db.delete(lkpd)
    db.commit()
    return {"ok": True}


# ─── Guru: Kelola Blok Konten ─────────────────────────────────────────────────

@router.get("/{lkpd_id}/blok")
def get_blok(
    lkpd_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ambil semua blok konten LKPD (guru & siswa)."""
    blok_list = (
        db.query(BlokirLkpd)
        .filter(BlokirLkpd.lkpd_id == lkpd_id)
        .order_by(BlokirLkpd.urutan)
        .all()
    )
    return [
        {
            "id": b.id,
            "tipe": b.tipe,
            "urutan": b.urutan,
            "meta": b.meta,
            "konten": b.konten,
        }
        for b in blok_list
    ]


@router.post("/{lkpd_id}/blok")
def add_blok(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Tambah blok baru ke LKPD."""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")
    # Hitung urutan otomatis
    maks = db.query(BlokirLkpd).filter(BlokirLkpd.lkpd_id == lkpd_id).count()
    blok = BlokirLkpd(
        lkpd_id=lkpd_id,
        tipe=data.get("tipe", "isian_singkat"),
        urutan=data.get("urutan", maks),
        meta=data.get("meta"),
        konten=data.get("konten"),
    )
    db.add(blok)
    db.commit()
    db.refresh(blok)
    return {"id": blok.id, "tipe": blok.tipe, "urutan": blok.urutan}


@router.put("/blok/{blok_id}")
def update_blok(
    blok_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    blok = db.query(BlokirLkpd).filter(BlokirLkpd.id == blok_id).first()
    if not blok:
        raise HTTPException(status_code=404, detail="Blok tidak ditemukan")
    for field in ("tipe", "urutan", "meta", "konten"):
        if field in data:
            setattr(blok, field, data[field])
    db.commit()
    return {"ok": True}


@router.delete("/blok/{blok_id}")
def delete_blok(
    blok_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    blok = db.query(BlokirLkpd).filter(BlokirLkpd.id == blok_id).first()
    if not blok:
        raise HTTPException(status_code=404, detail="Blok tidak ditemukan")
    db.delete(blok)
    db.commit()
    return {"ok": True}


@router.post("/{lkpd_id}/konten/bulk")
def bulk_save_blok_lkpd(
    lkpd_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Simpan semua blok LKPD sekaligus (replace).
    Mendukung base64 gambar → Cloudinary, sama seperti bulk konten sub-materi.
    Body: {"bloks": [...], "replace": bool}
    """
    import re, base64, uuid
    from utils.cloudinary import upload_file as cloudinary_upload

    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")

    bloks_data = data.get("bloks", [])
    replace = data.get("replace", True)

    if replace:
        db.query(BlokirLkpd).filter(BlokirLkpd.lkpd_id == lkpd_id).delete()
        db.flush()

    for i, blok in enumerate(bloks_data):
        tipe = blok.get("tipe", "teks_instruksi")
        konten = blok.get("konten")
        url = blok.get("url")
        meta = blok.get("meta") or None

        # Upload gambar base64 → Cloudinary (tipe "gambar" standalone)
        if tipe == "gambar" and konten and konten.startswith("data:"):
            try:
                match = re.match(r"data:(.+);base64,(.+)", konten)
                if match:
                    _, b64data = match.groups()
                    img_bytes = base64.b64decode(b64data)
                    filename = f"lkpd_{uuid.uuid4().hex}"
                    result = cloudinary_upload(img_bytes, filename, folder="lms/lkpd")
                    url = result["url"]
                    konten = None
            except Exception as e:
                print(f"[lkpd] Gagal upload gambar: {e}")

        # Untuk tipe teks_instruksi: tangani juga gambar inline di HTML
        if tipe == "teks_instruksi" and konten:
            b64_images = re.findall(r'src="(data:image/[^"]+)"', konten)
            for b64_img in b64_images:
                try:
                    match = re.match(r"data:(.+);base64,(.+)", b64_img)
                    if match:
                        _, b64data = match.groups()
                        img_bytes = base64.b64decode(b64data)
                        fname = f"lkpd_inline_{uuid.uuid4().hex}"
                        result = cloudinary_upload(img_bytes, fname, folder="lms/lkpd")
                        konten = konten.replace(b64_img, result["url"])
                except Exception as e:
                    print(f"[lkpd] Gagal upload inline gambar: {e}")

        db.add(BlokirLkpd(
            lkpd_id=lkpd_id,
            tipe=tipe,
            urutan=i,
            meta=meta,
            konten=url if tipe == "gambar" and url else konten,
        ))

    db.commit()
    return {"ok": True, "jumlah": len(bloks_data)}


# ─── Siswa: Sesi & Jawaban ────────────────────────────────────────────────────

@router.get("/{lkpd_id}/status")
def status_lkpd(
    lkpd_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Cek status LKPD untuk siswa yang sedang login."""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")

    sesi = (
        db.query(SesiLkpd)
        .filter(SesiLkpd.siswa_id == current_user.id, SesiLkpd.lkpd_id == lkpd_id)
        .order_by(SesiLkpd.id.desc())
        .first()
    )
    return {
        "lkpd_id": lkpd_id,
        "judul": lkpd.judul,
        "rubrik_definisi": lkpd.rubrik_definisi or [],
        "tenggat_at": _iso(lkpd.tenggat_at),
        "setelah_tenggat": lkpd.setelah_tenggat or "tutup",
        "terkunci": bool(lkpd.terkunci),
        "tersedia_mulai": _iso(lkpd.tersedia_mulai),
        "status": sesi.status if sesi else "belum",
        "sesi_id": sesi.id if sesi else None,
        "nilai": sesi.nilai if sesi else None,
        "rubrik_custom": sesi.rubrik_custom if sesi else None,
        "catatan_telat": (sesi.catatan_telat if sesi else False) or False,
        # backward compat
        "rubrik_keruntutan": sesi.rubrik_keruntutan if sesi else None,
        "rubrik_argumentasi": sesi.rubrik_argumentasi if sesi else None,
        "rubrik_kesimpulan": sesi.rubrik_kesimpulan if sesi else None,
        "feedback_guru": sesi.feedback_guru if sesi else None,
    }


@router.post("/{lkpd_id}/mulai")
def mulai_sesi(
    lkpd_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Buka / lanjutkan sesi LKPD."""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")

    # Cek locking
    _cek_akses_siswa(lkpd, current_user.id, db)

    # Cek apakah LKPD ini terkunci karena LKPD sebelumnya belum dikumpulkan
    lkpd_sebelumnya = (
        db.query(Lkpd)
        .filter(Lkpd.materi_id == lkpd.materi_id, Lkpd.urutan < lkpd.urutan)
        .order_by(Lkpd.urutan.desc())
        .first()
    )
    if lkpd_sebelumnya:
        sesi_sebelum = (
            db.query(SesiLkpd)
            .filter(
                SesiLkpd.siswa_id == current_user.id,
                SesiLkpd.lkpd_id == lkpd_sebelumnya.id,
                SesiLkpd.status.in_(["dikumpulkan", "dinilai"]),
            )
            .first()
        )
        if not sesi_sebelum:
            raise HTTPException(
                status_code=403,
                detail=f"Kumpulkan '{lkpd_sebelumnya.judul}' terlebih dahulu.",
            )

    # Cek sesi aktif (draft) — lanjutkan jika ada
    sesi = (
        db.query(SesiLkpd)
        .filter(SesiLkpd.siswa_id == current_user.id, SesiLkpd.lkpd_id == lkpd_id)
        .order_by(SesiLkpd.id.desc())
        .first()
    )
    if sesi:
        # Jika sudah dikumpulkan atau dinilai, kembalikan sesi tersebut (tidak buat baru)
        if sesi.status in ("dikumpulkan", "dinilai"):
            return {"sesi_id": sesi.id, "status": sesi.status}
        # Jika masih draft, lanjutkan
        if sesi.status == "draft":
            return {"sesi_id": sesi.id, "status": sesi.status}

    # Cek tenggat — jika mode "tutup" dan sudah lewat, tidak boleh memulai sesi baru
    if _sudah_lewat_tenggat(lkpd) and (lkpd.setelah_tenggat or "tutup") == "tutup":
        raise HTTPException(
            status_code=403,
            detail="Tenggat pengumpulan sudah lewat. LKPD tidak dapat dikumpulkan.",
        )

    sesi = SesiLkpd(siswa_id=current_user.id, lkpd_id=lkpd_id, status="draft")
    db.add(sesi)
    db.commit()
    db.refresh(sesi)
    return {"sesi_id": sesi.id, "status": "draft"}


@router.get("/sesi/{sesi_id}/jawaban")
def get_jawaban(
    sesi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ambil semua jawaban dalam satu sesi (untuk restore draf)."""
    sesi = db.query(SesiLkpd).filter(SesiLkpd.id == sesi_id).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if sesi.siswa_id != current_user.id and current_user.role not in (RoleEnum.guru, RoleEnum.admin):
        raise HTTPException(status_code=403, detail="Akses ditolak")

    jawaban = db.query(JawabanBlokirLkpd).filter(JawabanBlokirLkpd.sesi_id == sesi_id).all()
    return {
        "jawaban": {j.blok_id: j.konten for j in jawaban},
        "sesi": {
            "status": sesi.status,
            "catatan_telat": sesi.catatan_telat or False,
            "dikumpulkan_at": _iso(sesi.dikumpulkan_at),
        },
    }


@router.post("/sesi/{sesi_id}/jawab")
def simpan_jawaban(
    sesi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Simpan (upsert) jawaban satu blok — otomatis simpan draf."""
    sesi = db.query(SesiLkpd).filter(
        SesiLkpd.id == sesi_id, SesiLkpd.siswa_id == current_user.id
    ).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if sesi.status in ("dikumpulkan", "dinilai"):
        raise HTTPException(status_code=400, detail="LKPD sudah dikumpulkan dan tidak bisa diedit")

    blok_id = data.get("blok_id")
    konten = data.get("konten", "")

    existing = db.query(JawabanBlokirLkpd).filter(
        JawabanBlokirLkpd.sesi_id == sesi_id,
        JawabanBlokirLkpd.blok_id == blok_id,
    ).first()
    if existing:
        existing.konten = konten
        existing.dijawab_at = datetime.now(timezone.utc)
    else:
        db.add(JawabanBlokirLkpd(sesi_id=sesi_id, blok_id=blok_id, konten=konten))
    db.commit()
    return {"ok": True}


@router.post("/sesi/{sesi_id}/kumpulkan")
def kumpulkan(
    sesi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Kumpulkan LKPD — status berubah menjadi 'dikumpulkan'."""
    sesi = db.query(SesiLkpd).filter(
        SesiLkpd.id == sesi_id, SesiLkpd.siswa_id == current_user.id
    ).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if sesi.status != "draft":
        raise HTTPException(status_code=400, detail="Sesi sudah dikumpulkan atau dinilai")

    # Cek tenggat pengumpulan
    lkpd = db.query(Lkpd).filter(Lkpd.id == sesi.lkpd_id).first()
    mode_setelah = (lkpd.setelah_tenggat or "tutup") if lkpd else "tutup"
    telat = bool(lkpd and _sudah_lewat_tenggat(lkpd))
    if telat and mode_setelah == "tutup":
        raise HTTPException(
            status_code=403,
            detail="Tenggat pengumpulan sudah lewat. LKPD tidak dapat dikumpulkan.",
        )

    sesi.status = "dikumpulkan"
    sesi.catatan_telat = telat and mode_setelah == "telat"
    sesi.dikumpulkan_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "status": "dikumpulkan", "catatan_telat": sesi.catatan_telat}


# ─── Guru/Admin: Buka Kembali Sesi ──────────────────────────────────────────

@router.post("/sesi/{sesi_id}/buka-kembali")
def buka_kembali(
    sesi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Guru/admin membuka kembali LKPD siswa yang sudah dikumpulkan/dinilai
    agar bisa diedit lagi. Jawaban tidak direset.
    """
    sesi = db.query(SesiLkpd).filter(SesiLkpd.id == sesi_id).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if sesi.status not in ("dikumpulkan", "dinilai"):
        raise HTTPException(status_code=400, detail="Sesi belum dikumpulkan")

    sesi.status = "draft"
    sesi.dikumpulkan_at = None
    sesi.dinilai_at = None
    sesi.catatan_telat = False
    sesi.nilai = None
    sesi.rubrik_custom = None
    sesi.feedback_guru = None
    sesi.dibuka_kembali_oleh = current_user.id
    sesi.dibuka_kembali_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "status": "draft"}


# ─── Guru: Penilaian ─────────────────────────────────────────────────────────

@router.post("/sesi/{sesi_id}/nilai")
def beri_nilai(
    sesi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Guru memberikan rubrik dinamis (1-4) dan feedback.
    Body: {"rubrik": [{"id":"r1","nama":"...","nilai":3},...], "feedback_guru":"..."}
    Nilai total dihitung otomatis: (skor_dapat / skor_maks) × 100
    """
    from sqlalchemy.orm.attributes import flag_modified

    sesi = db.query(SesiLkpd).filter(SesiLkpd.id == sesi_id).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if sesi.status == "draft":
        raise HTTPException(status_code=400, detail="Siswa belum mengumpulkan LKPD")

    rubrik_list = data.get("rubrik", [])

    # Validasi semua nilai rubrik 1-4
    for r in rubrik_list:
        v = r.get("nilai")
        if v is not None and v not in [1, 2, 3, 4]:
            raise HTTPException(status_code=400, detail=f"Nilai rubrik '{r.get('nama','')}' harus 1-4")

    # Hitung nilai otomatis
    nilai_valid = [r["nilai"] for r in rubrik_list if r.get("nilai") is not None]
    if nilai_valid:
        skor_dapat = sum(nilai_valid)
        skor_maks  = len(nilai_valid) * 4
        nilai_otomatis = round((skor_dapat / skor_maks) * 100)
    else:
        nilai_otomatis = None

    sesi.rubrik_custom   = rubrik_list
    sesi.nilai           = nilai_otomatis
    sesi.feedback_guru   = data.get("feedback_guru", "")
    sesi.status          = "dinilai"
    sesi.dinilai_at      = datetime.now(timezone.utc)
    flag_modified(sesi, "rubrik_custom")
    db.commit()
    return {"ok": True, "nilai": nilai_otomatis}


@router.get("/guru/penilaian/{lkpd_id}")
def list_sesi_untuk_penilaian(
    lkpd_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Daftar semua siswa + sesi terbaik mereka untuk LKPD tertentu — tampilan penilaian guru."""
    lkpd = db.query(Lkpd).filter(Lkpd.id == lkpd_id).first()
    if not lkpd:
        raise HTTPException(status_code=404, detail="LKPD tidak ditemukan")

    sesi_list = (
        db.query(SesiLkpd)
        .filter(SesiLkpd.lkpd_id == lkpd_id)
        .order_by(SesiLkpd.siswa_id, SesiLkpd.id.desc())
        .all()
    )

    # Group per siswa — prioritaskan: dinilai > dikumpulkan > draft
    STATUS_PRIORITY = {"dinilai": 0, "dikumpulkan": 1, "draft": 2}
    sesi_per_siswa: dict[int, SesiLkpd] = {}
    for sesi in sesi_list:
        sid = sesi.siswa_id
        if sid not in sesi_per_siswa:
            sesi_per_siswa[sid] = sesi
        else:
            existing = sesi_per_siswa[sid]
            if STATUS_PRIORITY.get(sesi.status, 9) < STATUS_PRIORITY.get(existing.status, 9):
                sesi_per_siswa[sid] = sesi

    hasil = []
    for sesi in sesi_per_siswa.values():
        siswa = db.query(User).filter(User.id == sesi.siswa_id).first()
        jawaban = db.query(JawabanBlokirLkpd).filter(JawabanBlokirLkpd.sesi_id == sesi.id).all()
        hasil.append({
            "sesi_id": sesi.id,
            "siswa_id": sesi.siswa_id,
            "nama": siswa.nama if siswa else "–",
            "email": siswa.email if siswa else "–",
            "status": sesi.status,
            "nilai": sesi.nilai,
            "rubrik_custom": sesi.rubrik_custom,
            "catatan_telat": sesi.catatan_telat or False,
            "dibuka_kembali_at": _iso(sesi.dibuka_kembali_at),
            # backward compat
            "rubrik_keruntutan": sesi.rubrik_keruntutan,
            "rubrik_argumentasi": sesi.rubrik_argumentasi,
            "rubrik_kesimpulan": sesi.rubrik_kesimpulan,
            "feedback_guru": sesi.feedback_guru,
            "dikumpulkan_at": str(sesi.dikumpulkan_at) if sesi.dikumpulkan_at else None,
            "dinilai_at": str(sesi.dinilai_at) if sesi.dinilai_at else None,
            "jawaban": {j.blok_id: j.konten for j in jawaban},
        })

    return {
        "lkpd": {
            "id": lkpd.id,
            "judul": lkpd.judul,
            "materi_id": lkpd.materi_id,
            "rubrik_definisi": lkpd.rubrik_definisi or [],
        },
        "sesi": hasil,
    }


# ─── LOGI Scaffolding ─────────────────────────────────────────────────────────

@router.post("/sesi/{sesi_id}/logi")
def tanya_logi(
    sesi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Siswa tanya LOGI — asisten konseptual umum untuk LKPD.
    LOGI tidak mengoreksi jawaban; hanya memberikan scaffolding format/konsep.
    """
    sesi = db.query(SesiLkpd).filter(
        SesiLkpd.id == sesi_id, SesiLkpd.siswa_id == current_user.id
    ).first()
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    pertanyaan = str(data.get("pertanyaan", "")).strip()[:400]
    if not pertanyaan:
        raise HTTPException(status_code=400, detail="Pertanyaan tidak boleh kosong")

    lkpd = db.query(Lkpd).filter(Lkpd.id == sesi.lkpd_id).first()
    materi = db.query(Materi).filter(Materi.id == lkpd.materi_id).first() if lkpd else None

    # Coba panggil AI — fallback ke scaffolding statis jika tidak ada key
    try:
        from routers.quiz import _buat_ai_client, _chat_completion, _bersihkan_output_ai, _sanitasi_input

        client, model, provider = _buat_ai_client()
        system_prompt = (
            "Kamu adalah LOGI, asisten belajar di LogicLearn. "
            "Siswa sedang mengerjakan LKPD (Lembar Kerja Peserta Didik) tentang algoritma. "
            "JANGAN memberikan jawaban langsung. Berikan petunjuk format atau konsep saja.\n\n"
            "Panduan scaffolding yang bisa kamu berikan:\n"
            "- Pseudocode: ingatkan struktur PROGRAM → DEKLARASI → ALGORITMA\n"
            "- Flowchart: ingatkan simbol (oval=mulai/selesai, persegi=proses, belah ketupat=percabangan, jajar genjang=input/output)\n"
            "- State Tracing: ingatkan siswa untuk melacak nilai variabel baris per baris\n"
            "- Jangan pernah tulis pseudocode atau flowchart lengkap untuk siswa.\n"
            "Jawab dalam bahasa Indonesia, maksimal 4 kalimat, santai dan membantu."
        )
        konteks = f"Materi: {materi.judul if materi else 'Algoritma'}\nLKPD: {lkpd.judul if lkpd else '–'}"
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"{konteks}\n\nPertanyaan siswa: {pertanyaan}"},
        ]
        balasan = _bersihkan_output_ai(
            _chat_completion(client, model, provider, messages, max_tokens=250).strip()
        )
    except Exception:
        # Fallback scaffolding statis
        balasan = (
            "Hei! Berikut pengingat struktur dasar:\n"
            "• Pseudocode: mulai dengan PROGRAM, lalu DEKLARASI variabel, lalu ALGORITMA berisi langkah-langkah.\n"
            "• Flowchart: gunakan oval untuk Mulai/Selesai, persegi panjang untuk proses, jajar genjang untuk input/output.\n"
            "Coba tulis langkah pertama yang kamu tahu dulu, nanti kita lihat bersama!"
        )

    return {"balasan": balasan}


# ─── Laporan LKPD (Guru) ─────────────────────────────────────────────────────

@router.get("/laporan/{materi_id}")
def laporan_lkpd(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Rekap semua LKPD dalam satu materi — untuk tab laporan guru."""
    lkpd_list = (
        db.query(Lkpd)
        .filter(Lkpd.materi_id == materi_id)
        .order_by(Lkpd.urutan)
        .all()
    )
    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()

    hasil = []
    for lkpd in lkpd_list:
        per_siswa = []
        for siswa in siswa_list:
            # Ambil sesi terbaik — prioritaskan dinilai > dikumpulkan > draft
            sesi_siswa = (
                db.query(SesiLkpd)
                .filter(SesiLkpd.siswa_id == siswa.id, SesiLkpd.lkpd_id == lkpd.id)
                .all()
            )
            sesi = None
            STATUS_PRIORITY = {"dinilai": 0, "dikumpulkan": 1, "draft": 2}
            for s in sesi_siswa:
                if sesi is None or STATUS_PRIORITY.get(s.status, 9) < STATUS_PRIORITY.get(sesi.status, 9):
                    sesi = s
            per_siswa.append({
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "status": sesi.status if sesi else "belum",
                "sesi_id": sesi.id if sesi else None,
                "nilai": sesi.nilai if sesi else None,
                "rubrik_keruntutan": sesi.rubrik_keruntutan if sesi else None,
                "rubrik_argumentasi": sesi.rubrik_argumentasi if sesi else None,
                "rubrik_kesimpulan": sesi.rubrik_kesimpulan if sesi else None,
                "feedback_guru": sesi.feedback_guru if sesi else None,
                "dikumpulkan_at": str(sesi.dikumpulkan_at) if sesi and sesi.dikumpulkan_at else None,
            })
        hasil.append({
            "lkpd_id": lkpd.id,
            "judul": lkpd.judul,
            "urutan": lkpd.urutan,
            "per_siswa": per_siswa,
        })

    return {
        "materi_id": materi_id,
        "lkpd_list": hasil,
        "total_lkpd": len(lkpd_list),
        "total_siswa": len(siswa_list),
    }
