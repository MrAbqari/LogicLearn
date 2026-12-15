from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import Soal, PilihanJawaban, JawabanIsian, JawabanBF, JawabanKode, PasanganJodoh, LangkahDragDrop
from schemas.schemas import SoalCreate, SoalResponse, SoalUntukSiswa
from utils.auth import get_current_user, require_guru
from typing import List, Optional
import re as _re

def _strip_html(teks: str) -> str:
    """Strip HTML tags dan kembalikan teks bersih. Dipakai untuk validasi konten pilihan."""
    if not teks:
        return ""
    bersih = _re.sub(r'<[^>]+>', ' ', teks)
    return _re.sub(r'\s+', ' ', bersih).strip()

router = APIRouter(prefix="/soal", tags=["Soal"])

def validate_jawaban(data: SoalCreate):
    # Tier 2 wajib punya parent_soal_id
    if data.tier == 2 and not data.parent_soal_id:
        raise HTTPException(
            status_code=400,
            detail="Soal tier 2 wajib memilih soal induk (soal tier 1 yang menjadi pasangannya)",
        )

    if data.tipe == "pg":
        # Filter pilihan yang valid: ada teks ATAU gambar ATAU pseudocode
        pilihan_valid = [
            p
            for p in (data.pilihan or [])
            if (p.teks_pilihan and _strip_html(p.teks_pilihan)) or p.gambar_url or p.pseudocode_pilihan
        ]
        if len(pilihan_valid) < 2:
            raise HTTPException(
                status_code=400, detail="Soal PG minimal 2 pilihan terisi (teks, gambar, atau pseudocode)"
            )
        benar = [p for p in pilihan_valid if p.adalah_benar]
        if len(benar) != 1:
            raise HTTPException(
                status_code=400, detail="Soal PG harus tepat 1 jawaban benar"
            )
    elif data.tipe == "isian":
        if not data.jawaban_isian:
            raise HTTPException(
                status_code=400, detail="Soal isian harus ada kunci jawaban"
            )
    elif data.tipe == "bf":
        if data.jawaban_bf is None:
            raise HTTPException(
                status_code=400, detail="Soal benar/salah harus ada jawaban"
            )
    elif data.tipe == "jodoh":
        if not data.pasangan_jodoh or len(data.pasangan_jodoh) < 2:
            raise HTTPException(
                status_code=400, detail="Soal menjodohkan minimal 2 pasangan"
            )
        for p in data.pasangan_jodoh:
            kiri_ok = (p.kolom_kiri and _strip_html(p.kolom_kiri)) or p.kolom_kiri_gambar
            kanan_ok = (p.kolom_kanan and _strip_html(p.kolom_kanan)) or p.kolom_kanan_gambar
            if not kiri_ok or not kanan_ok:
                raise HTTPException(
                    status_code=400,
                    detail="Setiap pasangan harus memiliki teks atau gambar di kedua kolom",
                )
    elif data.tipe == "drag_drop":
        if not data.langkah_drag_drop or len(data.langkah_drag_drop) < 2:
            raise HTTPException(
                status_code=400, detail="Soal drag & drop minimal 2 langkah"
            )
        for l in data.langkah_drag_drop:
            if not (l.teks and l.teks.strip()) and not l.gambar_url:
                raise HTTPException(
                    status_code=400,
                    detail="Setiap langkah harus memiliki teks atau gambar",
                )
    elif data.tipe == "kode":
        # Soal kode: pertanyaan sudah cukup, kunci pseudocode opsional (penilaian manual guru)
        pass

def simpan_jawaban(soal_id: int, data: SoalCreate, db: Session):
    if data.tipe == "pg" and data.pilihan:
        for p in data.pilihan:
            if (_strip_html(p.teks_pilihan) if p.teks_pilihan else False) or p.gambar_url or p.pseudocode_pilihan:
                db.add(
                    PilihanJawaban(
                        soal_id=soal_id,
                        teks_pilihan=p.teks_pilihan,
                        gambar_url=p.gambar_url,
                        pseudocode_pilihan=p.pseudocode_pilihan,
                        adalah_benar=p.adalah_benar,
                    )
                )
    elif data.tipe == "isian" and data.jawaban_isian:
        db.add(JawabanIsian(soal_id=soal_id, **data.jawaban_isian.model_dump()))
    elif data.tipe == "bf" and data.jawaban_bf:
        db.add(JawabanBF(soal_id=soal_id, **data.jawaban_bf.model_dump()))
    elif data.tipe == "kode":
        # Simpan kunci pseudocode jika disediakan (opsional)
        kunci = data.jawaban_kode.kunci_pseudocode if data.jawaban_kode else None
        db.add(JawabanKode(soal_id=soal_id, kunci_pseudocode=kunci))
    elif data.tipe == "jodoh" and data.pasangan_jodoh:
        for p in data.pasangan_jodoh:
            kiri_ok = (p.kolom_kiri and _strip_html(p.kolom_kiri)) or p.kolom_kiri_gambar
            kanan_ok = (p.kolom_kanan and _strip_html(p.kolom_kanan)) or p.kolom_kanan_gambar
            if kiri_ok and kanan_ok:
                db.add(PasanganJodoh(soal_id=soal_id, **p.model_dump()))
    elif data.tipe == "drag_drop" and data.langkah_drag_drop:
        for l in data.langkah_drag_drop:
            if (l.teks and l.teks.strip()) or l.gambar_url:
                db.add(LangkahDragDrop(
                    soal_id=soal_id,
                    teks=l.teks,
                    gambar_url=l.gambar_url,
                    urutan_benar=l.urutan_benar,
                ))

@router.get("/", response_model=List[SoalResponse])
def get_all_soal(
    materi_id: Optional[int] = None,
    level: Optional[int] = None,
    kategori: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    query = db.query(Soal)
    if materi_id:
        query = query.filter(Soal.materi_id == materi_id)
    if level:
        query = query.filter(Soal.level == level)
    if kategori:
        query = query.filter(Soal.kategori == kategori)
    return query.all()

@router.get("/{soal_id}", response_model=SoalResponse)
def get_soal(
    soal_id: int, db: Session = Depends(get_db), current_user=Depends(require_guru)
):
    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")
    return soal

@router.post("/", response_model=SoalResponse)
def create_soal(
    data: SoalCreate, db: Session = Depends(get_db), current_user=Depends(require_guru)
):
    validate_jawaban(data)
    # Tier ditentukan dari field tier yang dikirim user (default 1)
    tier = data.tier if data.tier in (1, 2) else 1
    # Poin selalu 10 untuk semua soal — tidak ada input dari user
    soal = Soal(
        materi_id=data.materi_id,
        sub_materi_id=data.sub_materi_id,
        pertanyaan=data.pertanyaan,
        pseudocode_soal=data.pseudocode_soal,
        flowchart_soal=data.flowchart_soal,
        tipe=data.tipe,
        kategori=data.kategori,
        indikator=data.indikator,
        tier=tier,
        parent_soal_id=data.parent_soal_id if tier == 2 else None,
        level=data.level,
        poin=10,
        gambar_url=None,
        dibuat_oleh=current_user.id,
    )
    db.add(soal)
    db.flush()
    simpan_jawaban(soal.id, data, db)
    db.commit()
    db.refresh(soal)
    return soal

@router.put("/{soal_id}", response_model=SoalResponse)
def update_soal(
    soal_id: int,
    data: SoalCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")
    validate_jawaban(data)
    # Tier ditentukan dari field tier yang dikirim user (default 1)
    tier = data.tier if data.tier in (1, 2) else 1
    # Poin selalu 10 untuk semua soal
    soal.materi_id = data.materi_id
    soal.sub_materi_id = data.sub_materi_id
    soal.pertanyaan = data.pertanyaan
    soal.pseudocode_soal = data.pseudocode_soal
    soal.flowchart_soal = data.flowchart_soal
    soal.tipe = data.tipe
    soal.kategori = data.kategori
    soal.indikator = data.indikator
    soal.tier = tier
    soal.parent_soal_id = data.parent_soal_id if tier == 2 else None
    soal.level = data.level
    soal.poin = 10
    db.query(PilihanJawaban).filter(PilihanJawaban.soal_id == soal_id).delete()
    db.query(JawabanIsian).filter(JawabanIsian.soal_id == soal_id).delete()
    db.query(JawabanBF).filter(JawabanBF.soal_id == soal_id).delete()
    db.query(JawabanKode).filter(JawabanKode.soal_id == soal_id).delete()
    db.query(PasanganJodoh).filter(PasanganJodoh.soal_id == soal_id).delete()
    db.query(LangkahDragDrop).filter(LangkahDragDrop.soal_id == soal_id).delete()
    simpan_jawaban(soal_id, data, db)
    db.commit()
    db.refresh(soal)
    return soal

@router.patch("/{soal_id}/gambar")
def update_gambar_soal(
    soal_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")
    soal.gambar_url = data.get("gambar_url")
    db.commit()
    return {"gambar_url": soal.gambar_url}

@router.delete("/{soal_id}")
def delete_soal(
    soal_id: int, db: Session = Depends(get_db), current_user=Depends(require_guru)
):
    from models.models import (
        HintCache, AIFeedback, JawabanSiswa, JawabanPrePost,
        JawabanRemedial, JawabanPenguatan,
    )
    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Hapus semua tabel yang FK ke soal sebelum hapus soalnya
    db.query(HintCache).filter(HintCache.soal_id == soal_id).delete()
    db.query(AIFeedback).filter(AIFeedback.soal_id == soal_id).delete()
    db.query(JawabanSiswa).filter(JawabanSiswa.soal_id == soal_id).delete()
    db.query(JawabanPrePost).filter(JawabanPrePost.soal_id == soal_id).delete()
    db.query(JawabanRemedial).filter(JawabanRemedial.soal_id == soal_id).delete()
    db.query(JawabanPenguatan).filter(JawabanPenguatan.soal_id == soal_id).delete()

    # Jika soal ini adalah tier 1, hapus juga tier 2-nya beserta dependensinya
    from models.models import Soal as SoalModel
    tier2 = db.query(SoalModel).filter(SoalModel.parent_soal_id == soal_id).first()
    if tier2:
        db.query(HintCache).filter(HintCache.soal_id == tier2.id).delete()
        db.query(AIFeedback).filter(AIFeedback.soal_id == tier2.id).delete()
        db.query(JawabanSiswa).filter(JawabanSiswa.soal_id == tier2.id).delete()
        db.query(JawabanPrePost).filter(JawabanPrePost.soal_id == tier2.id).delete()
        db.query(JawabanRemedial).filter(JawabanRemedial.soal_id == tier2.id).delete()
        db.query(JawabanPenguatan).filter(JawabanPenguatan.soal_id == tier2.id).delete()
        db.delete(tier2)

    db.delete(soal)
    db.commit()
    return {"message": "Soal berhasil dihapus"}

@router.get(
    "/siswa/sub/{sub_materi_id}/level/{level}", response_model=List[SoalUntukSiswa]
)
def get_soal_untuk_siswa(
    sub_materi_id: int,
    level: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    soal = (
        db.query(Soal)
        .filter(
            Soal.sub_materi_id == sub_materi_id,
            Soal.level == level,
            Soal.kategori == "adaptive",
        )
        .all()
    )
    if not soal:
        raise HTTPException(status_code=404, detail="Belum ada soal untuk level ini")
    return soal
