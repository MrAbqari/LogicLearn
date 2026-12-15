"""
Router Latihan Tambahan (Remedial) — opsional setelah quiz adaptif.
Soal dari kategori 'remedial', difilter dari sub-materi dengan level akhir L1.
Bisa dikerjakan maksimal 2 kali sesi.
"""
import json, random, re as _re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_
from database import get_db
from models.models import (
    Soal, KategoriSoalEnum, SubMateri,
    QuizSession,
    RemedialSession, JawabanRemedial,
    ProgressSiswa,
)
from utils.auth import get_current_user

router = APIRouter(prefix="/remedial", tags=["Latihan"])

THRESHOLD_LEMAH = 70       # skor < 70 → sub-materi dianggap lemah
MAX_PERCOBAAN_LATIHAN = 2  # maks 2 sesi latihan tambahan


def _analisis_kelemahan(siswa_id: int, materi_id: int, db: Session) -> list[int]:
    """
    Return list sub_materi_id dengan level_akhir == 1 (Remedial).
    Konsisten dengan logika analisis_kelemahan endpoint.
    """
    sub_list = (
        db.query(SubMateri)
        .filter(SubMateri.materi_id == materi_id)
        .order_by(SubMateri.urutan)
        .all()
    )
    lemah = []
    for sub in sub_list:
        sesi = (
            db.query(QuizSession)
            .filter(
                QuizSession.siswa_id == siswa_id,
                QuizSession.materi_id == materi_id,
                QuizSession.sub_materi_id == sub.id,
                QuizSession.selesai == True,
                QuizSession.level_akhir != None,
            )
            .order_by(QuizSession.id.desc())
            .first()
        )
        if sesi and sesi.level_akhir == 1:
            lemah.append(sub.id)
    return lemah


def _ambil_soal_remedial(
    materi_id: int,
    sub_materi_ids: list[int],
    db: Session,
) -> list[Soal]:
    """Ambil soal latihan tambahan dari sub-materi yang lemah (kategori remedial)."""
    if not sub_materi_ids:
        all_subs = [s.id for s in db.query(SubMateri).filter(SubMateri.materi_id == materi_id).all()]
        sub_filter = or_(
            Soal.sub_materi_id.in_(all_subs) if all_subs else (Soal.materi_id == materi_id),
            (Soal.materi_id == materi_id) & (Soal.sub_materi_id == None),
        )
    else:
        sub_filter = or_(
            Soal.sub_materi_id.in_(sub_materi_ids),
            (Soal.materi_id == materi_id) & (Soal.sub_materi_id == None),
        )

    soal_list = (
        db.query(Soal)
        .filter(
            sub_filter,
            Soal.kategori == KategoriSoalEnum.remedial,
            Soal.tier != 2,
        )
        .all()
    )
    random.shuffle(soal_list)
    return soal_list


def _evaluasi_jawaban(soal: Soal, jawaban_raw: str) -> bool:
    if soal.tipe == "pg":
        pilihan_benar = next((p for p in soal.pilihan if p.adalah_benar), None)
        return str(jawaban_raw).strip() == str(pilihan_benar.id) if pilihan_benar else False
    elif soal.tipe == "bf":
        if not soal.jawaban_bf:
            return False
        benar = soal.jawaban_bf[0].jawaban_benar
        return str(jawaban_raw).strip().lower() in (["true", "benar"] if benar else ["false", "salah"])
    elif soal.tipe == "isian":
        if not soal.jawaban_isian:
            return False
        from utils.evaluasi_isian import evaluasi_isian
        return evaluasi_isian(soal, jawaban_raw)
    elif soal.tipe == "jodoh":
        from utils.evaluasi_jodoh import evaluasi_jodoh
        return evaluasi_jodoh(soal, jawaban_raw)
    elif soal.tipe == "drag_drop":
        try:
            urutan_siswa = json.loads(jawaban_raw)
            langkah_benar = sorted(soal.langkah_drag_drop, key=lambda l: l.urutan_benar)
            return list(urutan_siswa) == [l.id for l in langkah_benar]
        except Exception:
            return False
    return False


def _strip_html(teks: str) -> str:
    if not teks:
        return ""
    bersih = _re.sub(r'<[^>]+>', ' ', teks)
    return _re.sub(r'\s+', ' ', bersih).strip()[:150]


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/analisis/{materi_id}")
def analisis_kelemahan(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Analisis sub-materi mana yang lemah (level L1) untuk siswa ini.
    Latihan tambahan bersifat opsional — tidak memblokir post-test.
    """
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == materi_id,
        )
        .first()
    )
    if not progress or not progress.quiz_selesai:
        raise HTTPException(status_code=403, detail="Selesaikan semua quiz terlebih dahulu")

    # Cek sub-materi dengan level akhir L1
    sub_list = db.query(SubMateri).filter(SubMateri.materi_id == materi_id).all()
    lemah_ids = []
    for sub in sub_list:
        sesi = (
            db.query(QuizSession)
            .filter(
                QuizSession.siswa_id == current_user.id,
                QuizSession.materi_id == materi_id,
                QuizSession.sub_materi_id == sub.id,
                QuizSession.selesai == True,
                QuizSession.level_akhir != None,
            )
            .order_by(QuizSession.id.desc())
            .first()
        )
        if sesi and sesi.level_akhir == 1:
            lemah_ids.append(sub.id)

    sub_lemah = []
    for sid in lemah_ids:
        sub = db.query(SubMateri).filter(SubMateri.id == sid).first()
        if sub:
            sub_lemah.append({"id": sub.id, "judul": sub.judul, "urutan": sub.urutan})

    perlu_remedial = len(lemah_ids) > 0

    if perlu_remedial and not progress.remedial_diperlukan:
        progress.remedial_diperlukan = True
        db.commit()

    percobaan_lalu = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.siswa_id == current_user.id,
            RemedialSession.materi_id == materi_id,
        )
        .count()
    )
    post_test_bisa_dibuka = (
        not perlu_remedial
        or progress.remedial_selesai
        or percobaan_lalu >= MAX_PERCOBAAN_LATIHAN
    )

    soal_preview = _ambil_soal_remedial(materi_id, lemah_ids, db)
    jumlah_soal = len(soal_preview)

    # Cek sesi aktif yang belum selesai
    sesi_aktif = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.siswa_id == current_user.id,
            RemedialSession.materi_id == materi_id,
            RemedialSession.selesai == False,
        )
        .first()
    )

    return {
        "perlu_remedial": perlu_remedial,
        "sub_materi_lemah": sub_lemah,
        "percobaan_remedial": percobaan_lalu,
        "maks_percobaan": MAX_PERCOBAAN_LATIHAN,
        "post_test_bisa_dibuka": post_test_bisa_dibuka,
        "jumlah_soal_latihan": jumlah_soal,
        "sesi_aktif_id": sesi_aktif.id if sesi_aktif else None,
        "pesan": (
            "Ada sub-materi yang perlu diperkuat. Kerjakan latihan tambahan dulu."
            if perlu_remedial and not post_test_bisa_dibuka
            else "Post-test sudah bisa dikerjakan."
        ),
    }


@router.post("/mulai/{materi_id}")
def mulai_remedial(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Mulai sesi latihan tambahan."""
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == materi_id,
        )
        .first()
    )
    if not progress or not progress.quiz_selesai:
        raise HTTPException(status_code=403, detail="Selesaikan semua quiz terlebih dahulu")

    percobaan_lalu = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.siswa_id == current_user.id,
            RemedialSession.materi_id == materi_id,
            RemedialSession.selesai == True,
        )
        .count()
    )
    if percobaan_lalu >= MAX_PERCOBAAN_LATIHAN:
        raise HTTPException(
            status_code=400,
            detail=f"Sudah mencapai maks {MAX_PERCOBAAN_LATIHAN}x latihan tambahan."
        )

    existing = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.siswa_id == current_user.id,
            RemedialSession.materi_id == materi_id,
            RemedialSession.selesai == False,
        )
        .first()
    )
    if existing:
        return {"session_id": existing.id, "percobaan_ke": existing.percobaan_ke}

    lemah_ids = _analisis_kelemahan(current_user.id, materi_id, db)

    sesi = RemedialSession(
        siswa_id=current_user.id,
        materi_id=materi_id,
        sub_materi_lemah=lemah_ids,
        percobaan_ke=percobaan_lalu + 1,
        skor=0,
        selesai=False,
    )
    db.add(sesi)
    db.commit()
    db.refresh(sesi)
    return {"session_id": sesi.id, "percobaan_ke": sesi.percobaan_ke}


@router.get("/{session_id}/soal")
def get_soal_remedial(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ambil soal untuk sesi latihan tambahan."""
    sesi = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.id == session_id,
            RemedialSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    sub_ids = sesi.sub_materi_lemah or []
    soal_list = _ambil_soal_remedial(sesi.materi_id, sub_ids, db)

    if not soal_list:
        raise HTTPException(
            status_code=404,
            detail="Belum ada soal latihan tambahan. Guru perlu menambahkan soal dengan kategori 'Latihan Tambahan'."
        )

    sudah_jawab_ids = {
        j.soal_id
        for j in db.query(JawabanRemedial)
        .filter(JawabanRemedial.session_id == session_id)
        .all()
    }

    hasil = []
    for s in soal_list:
        tier2 = db.query(Soal).filter(Soal.parent_soal_id == s.id).first()
        sub = db.query(SubMateri).filter(SubMateri.id == s.sub_materi_id).first()
        hasil.append({
            "id": s.id,
            "pertanyaan": s.pertanyaan,
            "pseudocode_soal": s.pseudocode_soal,
            "flowchart_soal": s.flowchart_soal,
            "tipe": s.tipe,
            "tier": s.tier,
            "indikator": s.indikator,
            "poin": s.poin,
            "gambar_url": s.gambar_url,
            "sub_materi_judul": sub.judul if sub else None,
            "sudah_dijawab": s.id in sudah_jawab_ids,
            "pilihan": [
                {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                for p in s.pilihan
            ],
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
                {"id": l.id, "teks": l.teks, "gambar_url": l.gambar_url}
                for l in sorted(s.langkah_drag_drop, key=lambda x: x.urutan_benar)
            ],
            "soal_alasan": {
                "id": tier2.id,
                "pertanyaan": tier2.pertanyaan,
                "pseudocode_soal": tier2.pseudocode_soal,
                "flowchart_soal": tier2.flowchart_soal,
                "tipe": tier2.tipe,
                "indikator": tier2.indikator,
                "poin": tier2.poin,
                "gambar_url": tier2.gambar_url,
                "sudah_dijawab": tier2.id in sudah_jawab_ids,
                "pilihan": [
                    {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                    for p in tier2.pilihan
                ],
                "pasangan_jodoh": [
                    {
                        "kiri": p.kolom_kiri,
                        "kanan": p.kolom_kanan,
                        "kiri_gambar": p.kolom_kiri_gambar,
                        "kanan_gambar": p.kolom_kanan_gambar,
                    }
                    for p in tier2.pasangan_jodoh
                ],
                "langkah_drag_drop": [
                    {"id": l.id, "teks": l.teks, "gambar_url": l.gambar_url}
                    for l in sorted(tier2.langkah_drag_drop, key=lambda x: x.urutan_benar)
                ],
            } if tier2 else None,
        })
    return hasil


@router.post("/{session_id}/jawab")
def jawab_soal_remedial(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Submit jawaban satu soal dalam sesi latihan tambahan."""
    sesi = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.id == session_id,
            RemedialSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    soal = db.query(Soal).filter(Soal.id == data["soal_id"]).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    existing = (
        db.query(JawabanRemedial)
        .filter(
            JawabanRemedial.session_id == session_id,
            JawabanRemedial.soal_id == data["soal_id"],
        )
        .first()
    )
    adalah_benar = _evaluasi_jawaban(soal, data["jawaban_raw"])

    if existing:
        existing.jawaban_raw = data["jawaban_raw"]
        existing.adalah_benar = adalah_benar
    else:
        db.add(JawabanRemedial(
            session_id=session_id,
            soal_id=data["soal_id"],
            jawaban_raw=data["jawaban_raw"],
            adalah_benar=adalah_benar,
        ))
    db.commit()
    return {"adalah_benar": adalah_benar, "soal_id": data["soal_id"]}


@router.post("/{session_id}/selesai")
def selesaikan_remedial(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Selesaikan sesi latihan tambahan dan hitung skor."""
    sesi = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.id == session_id,
            RemedialSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    jawaban = (
        db.query(JawabanRemedial)
        .filter(JawabanRemedial.session_id == session_id)
        .all()
    )

    # Hitung hanya soal tier 1
    jawaban_tier1 = []
    for j in jawaban:
        soal_obj = db.query(Soal).filter(Soal.id == j.soal_id).first()
        if soal_obj and soal_obj.tier != 2:
            jawaban_tier1.append(j)

    total = len(jawaban_tier1)
    benar = sum(1 for j in jawaban_tier1 if j.adalah_benar)
    skor = int((benar / total) * 100) if total > 0 else 0

    sesi.skor = skor
    sesi.selesai = True

    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == sesi.materi_id,
        )
        .first()
    )
    if progress:
        progress.remedial_selesai = True
    db.commit()

    percobaan_total = (
        db.query(RemedialSession)
        .filter(
            RemedialSession.siswa_id == current_user.id,
            RemedialSession.materi_id == sesi.materi_id,
            RemedialSession.selesai == True,
        )
        .count()
    )
    bisa_post_test = percobaan_total >= MAX_PERCOBAAN_LATIHAN or skor >= THRESHOLD_LEMAH

    detail_soal = []
    for j in jawaban_tier1:
        soal = db.query(Soal).filter(Soal.id == j.soal_id).first()
        if not soal:
            continue
        tier2 = db.query(Soal).filter(Soal.parent_soal_id == soal.id).first()
        jawaban_tier2 = None
        if tier2:
            jt2 = next((jj for jj in jawaban if jj.soal_id == tier2.id), None)
            jawaban_tier2 = {
                "benar": jt2.adalah_benar if jt2 else None,
                "dijawab": jt2 is not None,
            }
        detail_soal.append({
            "soal_id": soal.id,
            "pertanyaan": _strip_html(soal.pertanyaan),
            "tipe": soal.tipe,
            "indikator": soal.indikator,
            "benar": j.adalah_benar,
            "jawaban_siswa": j.jawaban_raw,
            "soal_alasan": jawaban_tier2,
        })

    return {
        "skor": skor,
        "benar": benar,
        "total": total,
        "percobaan_ke": sesi.percobaan_ke,
        "bisa_post_test": bisa_post_test,
        "bisa_latihan_lagi": percobaan_total < MAX_PERCOBAAN_LATIHAN and skor < THRESHOLD_LEMAH,
        "detail_soal": detail_soal,
        "pesan": (
            "Latihan selesai! Post-test sudah bisa dikerjakan."
            if skor >= THRESHOLD_LEMAH
            else "Post-test sudah bisa dikerjakan (maks percobaan tercapai)."
            if percobaan_total >= MAX_PERCOBAAN_LATIHAN
            else "Kamu bisa coba latihan sekali lagi."
        ),
    }
