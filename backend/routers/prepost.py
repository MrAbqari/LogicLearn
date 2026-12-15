from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    Soal,
    PrePostSession,
    JawabanPrePost,
    ProgressSiswa,
    KategoriSoalEnum,
)
from utils.auth import get_current_user
from models.models import Pelanggaran
import random, json

router = APIRouter(prefix="/prepost", tags=["Pre-Post Test"])

def evaluasi_jawaban(soal, jawaban_raw):
    if soal.tipe == "pg":
        pilihan_benar = next((p for p in soal.pilihan if p.adalah_benar), None)
        return (
            str(jawaban_raw).strip() == str(pilihan_benar.id)
            if pilihan_benar
            else False
        )
    elif soal.tipe == "bf":
        if not soal.jawaban_bf:
            return False
        jawaban_benar = soal.jawaban_bf[0].jawaban_benar
        return str(jawaban_raw).strip().lower() in (
            ["true", "benar"] if jawaban_benar else ["false", "salah"]
        )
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
            id_benar = [l.id for l in langkah_benar]
            return list(urutan_siswa) == id_benar
        except:
            return False
    return False

def get_or_create_progress(siswa_id, materi_id, db):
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
        db.commit()
        db.refresh(progress)
    return progress

@router.get("/skor/{materi_id}")
def get_skor_prepost(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Skor pre dan post test siswa untuk materi tertentu."""
    pre = db.query(PrePostSession).filter(
        PrePostSession.siswa_id == current_user.id,
        PrePostSession.materi_id == materi_id,
        PrePostSession.tipe == "pre_test",
        PrePostSession.selesai == True,
    ).first()
    post = db.query(PrePostSession).filter(
        PrePostSession.siswa_id == current_user.id,
        PrePostSession.materi_id == materi_id,
        PrePostSession.tipe == "post_test",
        PrePostSession.selesai == True,
    ).first()
    return {
        "pre": pre.skor if pre else None,
        "post": post.skor if post else None,
    }


@router.get("/status/{materi_id}")
def get_status(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == materi_id,
        )
        .first()
    )

    return {
        "pre_test_selesai": progress.pre_test_selesai if progress else False,
        "materi_selesai": progress.materi_selesai if progress else False,
        "quiz_selesai": progress.quiz_selesai if progress else False,
        "remedial_diperlukan": progress.remedial_diperlukan if progress else False,
        "remedial_selesai": progress.remedial_selesai if progress else False,
        "penguatan_diperlukan": progress.penguatan_diperlukan if progress else False,
        "penguatan_selesai": progress.penguatan_selesai if progress else False,
        "post_test_selesai": progress.post_test_selesai if progress else False,
    }

@router.post("/mulai/{tipe}/{materi_id}")
def mulai_prepost(
    tipe: str,
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if tipe not in ["pre_test", "post_test"]:
        raise HTTPException(status_code=400, detail="Tipe tidak valid")

    progress = get_or_create_progress(current_user.id, materi_id, db)

    if tipe == "pre_test" and progress.pre_test_selesai:
        raise HTTPException(status_code=400, detail="Pre-test sudah dikerjakan")
    if tipe == "post_test":
        if not progress.materi_selesai:
            raise HTTPException(
                status_code=403, detail="Selesaikan materi terlebih dahulu"
            )
        if not progress.quiz_selesai:
            raise HTTPException(
                status_code=403, detail="Selesaikan quiz terlebih dahulu"
            )
        # Cek kuis penguatan — wajib diselesaikan jika diperlukan
        if progress.penguatan_diperlukan and not progress.penguatan_selesai:
            raise HTTPException(
                status_code=403,
                detail="Selesaikan Kuis Penguatan terlebih dahulu sebelum mengerjakan post-test"
            )
        if progress.post_test_selesai:
            raise HTTPException(status_code=400, detail="Post-test sudah dikerjakan")

    existing = (
        db.query(PrePostSession)
        .filter(
            PrePostSession.siswa_id == current_user.id,
            PrePostSession.materi_id == materi_id,
            PrePostSession.tipe == tipe,
            PrePostSession.selesai == False,
        )
        .first()
    )
    if existing:
        return {"session_id": existing.id, "tipe": tipe, "materi_id": materi_id}

    session = PrePostSession(
        siswa_id=current_user.id, materi_id=materi_id, tipe=tipe, skor=0, selesai=False
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"session_id": session.id, "tipe": tipe, "materi_id": materi_id}

@router.get("/{session_id}/soal")
def get_soal_prepost(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(PrePostSession)
        .filter(
            PrePostSession.id == session_id, PrePostSession.siswa_id == current_user.id
        )
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session tidak ditemukan")

    kategori = (
        KategoriSoalEnum.pre_test
        if session.tipe == "pre_test"
        else KategoriSoalEnum.post_test
    )
    soal_list = (
        db.query(Soal)
        .filter(Soal.kategori == kategori, Soal.materi_id == session.materi_id)
        .all()
    )
    if not soal_list:
        raise HTTPException(status_code=404, detail="Belum ada soal untuk test ini")

    # Pisahkan tier 1 dan tier 2, shuffle hanya tier 1
    tier1 = [s for s in soal_list if s.tier != 2]
    tier2_map = {s.parent_soal_id: s for s in soal_list if s.tier == 2}
    random.shuffle(tier1)

    sudah_jawab_ids = {
        j.soal_id
        for j in db.query(JawabanPrePost)
        .filter(JawabanPrePost.session_id == session_id)
        .all()
    }

    hasil = []
    for s in tier1:
        tier2 = tier2_map.get(s.id)
        entry = {
            "id": s.id,
            "pertanyaan": s.pertanyaan,
            "pseudocode_soal": s.pseudocode_soal,
            "flowchart_soal": s.flowchart_soal,
            "tipe": s.tipe,
            "tier": s.tier,
            "indikator": s.indikator,
            "poin": s.poin,
            "gambar_url": s.gambar_url,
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
            # Soal alasan (tier 2) disertakan inline jika ada
            "soal_alasan": {
                "id": tier2.id,
                "pertanyaan": tier2.pertanyaan,
                "pseudocode_soal": tier2.pseudocode_soal,
                "flowchart_soal": tier2.flowchart_soal,
                "tipe": tier2.tipe,
                "tier": tier2.tier,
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
        }
        hasil.append(entry)

    return hasil

@router.post("/{session_id}/jawab")
def jawab_soal_prepost(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(PrePostSession)
        .filter(
            PrePostSession.id == session_id, PrePostSession.siswa_id == current_user.id
        )
        .first()
    )
    if not session or session.selesai:
        raise HTTPException(status_code=400, detail="Session tidak valid")

    soal = db.query(Soal).filter(Soal.id == data["soal_id"]).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Update kalau sudah ada, insert kalau belum
    existing = (
        db.query(JawabanPrePost)
        .filter(
            JawabanPrePost.session_id == session_id,
            JawabanPrePost.soal_id == data["soal_id"],
        )
        .first()
    )

    adalah_benar = evaluasi_jawaban(soal, data["jawaban_raw"])

    if existing:
        existing.jawaban_raw = data["jawaban_raw"]
        existing.adalah_benar = adalah_benar
    else:
        db.add(
            JawabanPrePost(
                session_id=session_id,
                soal_id=data["soal_id"],
                jawaban_raw=data["jawaban_raw"],
                adalah_benar=adalah_benar,
            )
        )
    db.commit()
    return {"adalah_benar": adalah_benar, "soal_id": data["soal_id"]}

@router.post("/{session_id}/selesai")
def selesaikan_prepost(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    session = (
        db.query(PrePostSession)
        .filter(
            PrePostSession.id == session_id, PrePostSession.siswa_id == current_user.id
        )
        .first()
    )
    if not session or session.selesai:
        raise HTTPException(status_code=400, detail="Session tidak valid")

    jawaban = (
        db.query(JawabanPrePost).filter(JawabanPrePost.session_id == session_id).all()
    )
    jawaban_map = {j.soal_id: j for j in jawaban}

    # Ambil semua soal pre/post test untuk materi ini
    kategori = (
        KategoriSoalEnum.pre_test
        if session.tipe == "pre_test"
        else KategoriSoalEnum.post_test
    )
    soal_list = (
        db.query(Soal)
        .filter(Soal.kategori == kategori, Soal.materi_id == session.materi_id)
        .all()
    )

    # Hanya hitung soal tier 1. Soal tier 2 (argumentasi) dievaluasi bersama tier 1-nya.
    total_poin = 0
    dapat_poin = 0.0

    for soal in soal_list:
        if soal.tier == 2:
            continue  # diproses bersama tier 1-nya

        poin = soal.poin
        total_poin += poin

        j1 = jawaban_map.get(soal.id)
        tier1_benar = j1.adalah_benar if j1 else False

        # Cek apakah soal ini punya pasangan tier 2 (soal argumentasi)
        tier2_soal = (
            db.query(Soal)
            .filter(Soal.parent_soal_id == soal.id)
            .first()
        )

        if tier2_soal:
            j2 = jawaban_map.get(tier2_soal.id)
            tier2_benar = j2.adalah_benar if j2 else False

            if tier1_benar and tier2_benar:
                dapat_poin += poin          # benar + alasan benar = penuh
            elif tier1_benar and not tier2_benar:
                dapat_poin += poin * 0.5    # benar + alasan salah = setengah
            # tier1 salah = 0 (tidak peduli tier 2)
        else:
            if tier1_benar:
                dapat_poin += poin

    skor = int((dapat_poin / total_poin) * 100) if total_poin > 0 else 0

    session.skor = skor
    session.selesai = True

    progress = get_or_create_progress(current_user.id, session.materi_id, db)
    if session.tipe == "pre_test":
        progress.pre_test_selesai = True
    else:
        progress.post_test_selesai = True
    db.commit()

    benar_tier1 = sum(
        1 for s in soal_list
        if s.tier != 2 and jawaban_map.get(s.id) and jawaban_map[s.id].adalah_benar
    )
    total_tier1 = sum(1 for s in soal_list if s.tier != 2)

    # Bangun detail per nomor soal (tier 1 saja, nomor sesuai urutan tampil)
    tier1_soal = [s for s in soal_list if s.tier != 2]
    tier2_map_detail = {s.parent_soal_id: s for s in soal_list if s.tier == 2}
    detail_soal = []
    for nomor, soal in enumerate(tier1_soal, start=1):
        j1 = jawaban_map.get(soal.id)
        tier1_benar = j1.adalah_benar if j1 else False
        tier2_soal_d = tier2_map_detail.get(soal.id)
        status = "tidak_dijawab"
        if j1:
            if tier2_soal_d:
                j2 = jawaban_map.get(tier2_soal_d.id)
                tier2_benar = j2.adalah_benar if j2 else False
                if tier1_benar and tier2_benar:
                    status = "benar"
                elif tier1_benar and not tier2_benar:
                    status = "setengah"
                else:
                    status = "salah"
            else:
                status = "benar" if tier1_benar else "salah"
        detail_soal.append({
            "nomor": nomor,
            "soal_id": soal.id,
            "status": status,          # benar / salah / setengah / tidak_dijawab
            "tier1_benar": tier1_benar,
            "ada_alasan": tier2_soal_d is not None,
            "alasan_benar": (jawaban_map.get(tier2_soal_d.id).adalah_benar
                             if tier2_soal_d and jawaban_map.get(tier2_soal_d.id) else None),
        })

    nomor_benar = [d["nomor"] for d in detail_soal if d["status"] == "benar"]
    nomor_setengah = [d["nomor"] for d in detail_soal if d["status"] == "setengah"]
    nomor_salah = [d["nomor"] for d in detail_soal if d["status"] in ("salah", "tidak_dijawab")]

    return {
        "skor": skor,
        "tipe": session.tipe,
        "materi_id": session.materi_id,
        "benar": benar_tier1,
        "total": total_tier1,
        "salah": total_tier1 - benar_tier1,
        "detail_soal": detail_soal,
        "nomor_benar": nomor_benar,
        "nomor_setengah": nomor_setengah,
        "nomor_salah": nomor_salah,
    }

@router.post("/{session_id}/pelanggaran")
def catat_pelanggaran(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    # Cek apakah sudah ada pelanggaran tipe ini
    existing = (
        db.query(Pelanggaran)
        .filter(
            Pelanggaran.session_id == session_id,
            Pelanggaran.siswa_id == current_user.id,
            Pelanggaran.tipe == data.get("tipe"),
        )
        .first()
    )
    if existing:
        existing.jumlah += 1
        db.commit()
        return {"jumlah": existing.jumlah}
    else:
        p = Pelanggaran(
            siswa_id=current_user.id,
            session_id=session_id,
            tipe=data.get("tipe"),
            jumlah=1,
        )
        db.add(p)
        db.commit()
        return {"jumlah": 1}

@router.get("/{session_id}/pelanggaran")
def get_pelanggaran(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    data = db.query(Pelanggaran).filter(Pelanggaran.session_id == session_id).all()
    return [{"tipe": p.tipe, "jumlah": p.jumlah} for p in data]
