"""
Router Kuis Komprehensif — wajib per sub-materi, setelah quiz adaptif selesai.
Soal diambil dari kategori 'adaptive' semua level (L1→L2→L3), berurutan.
Tujuan: semua siswa merasakan semua level soal.
Tampilan & LOGI sama seperti Kuis Penguatan.
"""
import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    Soal, KategoriSoalEnum, SubMateri, Materi,
    QuizSession, JawabanSiswa,
    HintCache,
    KuisKomprehensifSession, JawabanKuisKomprehensif,
    ProgressSubMateri,
)
from utils.auth import get_current_user
from schemas.schemas import HintResponse

router = APIRouter(prefix="/kuis-komprehensif", tags=["Kuis Komprehensif"])

MAX_COBA = 2        # Non-BF: 2 percobaan
MAX_COBA_BF = 1     # BF: 1 percobaan


def _strip_html(teks: str, max_len: int = 150) -> str:
    import re
    if not teks:
        return ""
    bersih = re.sub(r'<[^>]+>', ' ', teks)
    bersih = re.sub(r'\s+', ' ', bersih).strip()
    return bersih[:max_len] + ("..." if len(bersih) > max_len else "")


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


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/status/{sub_materi_id}")
def status_kuis_komprehensif(
    sub_materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Cek status kuis komprehensif untuk sub-materi ini."""
    try:
        sub = db.query(SubMateri).filter(SubMateri.id == sub_materi_id).first()
        if not sub:
            raise HTTPException(status_code=404, detail="Sub-materi tidak ditemukan")

        # Cek apakah quiz adaptif untuk sub-materi ini sudah selesai
        quiz_selesai = (
            db.query(QuizSession)
            .filter(
                QuizSession.siswa_id == current_user.id,
                QuizSession.sub_materi_id == sub_materi_id,
                QuizSession.selesai == True,
                QuizSession.level_akhir != None,
            )
            .order_by(QuizSession.id.desc())
            .first()
        )

        if not quiz_selesai:
            # Hitung soal tetap ditampilkan meski quiz adaptif belum selesai (untuk info di SubMateriPage)
            jumlah_soal_info = (
                db.query(Soal)
                .filter(
                    Soal.sub_materi_id == sub_materi_id,
                    Soal.kategori == KategoriSoalEnum.adaptive,
                    Soal.tier != 2,
                )
                .count()
            )
            if jumlah_soal_info == 0:
                jumlah_soal_info = (
                    db.query(Soal)
                    .filter(
                        Soal.materi_id == sub.materi_id,
                        Soal.sub_materi_id == None,
                        Soal.kategori == KategoriSoalEnum.adaptive,
                        Soal.tier != 2,
                    )
                    .count()
                )
            return {
                "adaptive_selesai": False,
                "komprehensif_selesai": False,
                "sesi_aktif_id": None,
                "jumlah_soal": jumlah_soal_info,
                "sub_materi_judul": sub.judul,
                "materi_id": sub.materi_id,
            }

        # Hitung jumlah soal adaptive di sub-materi ini (tier 1 saja)
        jumlah_soal = (
            db.query(Soal)
            .filter(
                Soal.sub_materi_id == sub_materi_id,
                Soal.kategori == KategoriSoalEnum.adaptive,
                Soal.tier != 2,
            )
            .count()
        )

        # Fallback: jika sub-materi tidak punya soal sendiri, hitung dari soal materi tanpa sub-materi
        if jumlah_soal == 0:
            jumlah_soal = (
                db.query(Soal)
                .filter(
                    Soal.materi_id == sub.materi_id,
                    Soal.sub_materi_id == None,
                    Soal.kategori == KategoriSoalEnum.adaptive,
                    Soal.tier != 2,
                )
                .count()
            )

        # Cek progress sub-materi
        progress_sub = (
            db.query(ProgressSubMateri)
            .filter(
                ProgressSubMateri.siswa_id == current_user.id,
                ProgressSubMateri.sub_materi_id == sub_materi_id,
            )
            .first()
        )
        komprehensif_selesai = bool(progress_sub.kuis_komprehensif_selesai) if progress_sub else False

        # Cek sesi aktif (belum selesai)
        sesi_aktif = (
            db.query(KuisKomprehensifSession)
            .filter(
                KuisKomprehensifSession.siswa_id == current_user.id,
                KuisKomprehensifSession.sub_materi_id == sub_materi_id,
                KuisKomprehensifSession.selesai == False,
            )
            .first()
        )

        # Cek sesi selesai
        sesi_selesai = (
            db.query(KuisKomprehensifSession)
            .filter(
                KuisKomprehensifSession.siswa_id == current_user.id,
                KuisKomprehensifSession.sub_materi_id == sub_materi_id,
                KuisKomprehensifSession.selesai == True,
            )
            .order_by(KuisKomprehensifSession.id.desc())
            .first()
        )

        return {
            "adaptive_selesai": True,
            "komprehensif_selesai": komprehensif_selesai,
            "sesi_aktif_id": sesi_aktif.id if sesi_aktif else None,
            "sesi_selesai_id": sesi_selesai.id if sesi_selesai else None,
            "sesi_selesai_skor": sesi_selesai.skor if sesi_selesai else None,
            "jumlah_soal": jumlah_soal,
            "sub_materi_judul": sub.judul,
            "materi_id": sub.materi_id,
        }

    except HTTPException:
        raise
    except Exception as e:
        import logging
        logging.error(f"kuis-komprehensif/status/{sub_materi_id}: {e}", exc_info=True)
        return {
            "adaptive_selesai": False,
            "komprehensif_selesai": False,
            "sesi_aktif_id": None,
            "jumlah_soal": 0,
        }


@router.post("/mulai/{sub_materi_id}")
def mulai_kuis_komprehensif(
    sub_materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Mulai sesi kuis komprehensif untuk sub-materi ini."""
    sub = db.query(SubMateri).filter(SubMateri.id == sub_materi_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub-materi tidak ditemukan")

    # Cek quiz adaptif selesai
    quiz_selesai = (
        db.query(QuizSession)
        .filter(
            QuizSession.siswa_id == current_user.id,
            QuizSession.sub_materi_id == sub_materi_id,
            QuizSession.selesai == True,
            QuizSession.level_akhir != None,
        )
        .first()
    )
    if not quiz_selesai:
        raise HTTPException(status_code=403, detail="Selesaikan quiz adaptif terlebih dahulu")

    # Cek apakah sudah selesai
    progress_sub = (
        db.query(ProgressSubMateri)
        .filter(
            ProgressSubMateri.siswa_id == current_user.id,
            ProgressSubMateri.sub_materi_id == sub_materi_id,
        )
        .first()
    )
    if progress_sub and progress_sub.kuis_komprehensif_selesai:
        raise HTTPException(status_code=400, detail="Kuis komprehensif sudah diselesaikan")

    # Cek sesi aktif
    existing = (
        db.query(KuisKomprehensifSession)
        .filter(
            KuisKomprehensifSession.siswa_id == current_user.id,
            KuisKomprehensifSession.sub_materi_id == sub_materi_id,
            KuisKomprehensifSession.selesai == False,
        )
        .first()
    )
    if existing:
        return {"session_id": existing.id}

    sesi = KuisKomprehensifSession(
        siswa_id=current_user.id,
        materi_id=sub.materi_id,
        sub_materi_id=sub_materi_id,
        skor=0,
        benar=0,
        total=0,
        selesai=False,
    )
    db.add(sesi)
    db.commit()
    db.refresh(sesi)
    return {"session_id": sesi.id}


@router.get("/{session_id}/soal")
def get_soal_komprehensif(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ambil soal untuk sesi kuis komprehensif — urut Level 1 → 2 → 3."""
    sesi = (
        db.query(KuisKomprehensifSession)
        .filter(
            KuisKomprehensifSession.id == session_id,
            KuisKomprehensifSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    # Ambil semua soal adaptive tier 1 untuk sub-materi ini
    # Prioritas 1: soal yang di-assign ke sub_materi_id ini
    soal_list = (
        db.query(Soal)
        .filter(
            Soal.sub_materi_id == sesi.sub_materi_id,
            Soal.kategori == KategoriSoalEnum.adaptive,
            Soal.tier != 2,
        )
        .order_by(Soal.level.asc(), Soal.id.asc())
        .all()
    )

    # Prioritas 2: soal materi tanpa sub_materi_id (soal lama yang belum di-assign)
    if not soal_list:
        soal_list = (
            db.query(Soal)
            .filter(
                Soal.materi_id == sesi.materi_id,
                Soal.sub_materi_id == None,
                Soal.kategori == KategoriSoalEnum.adaptive,
                Soal.tier != 2,
            )
            .order_by(Soal.level.asc(), Soal.id.asc())
            .all()
        )

    if not soal_list:
        raise HTTPException(
            status_code=404,
            detail="Belum ada soal adaptive untuk sub-materi ini. Hubungi guru untuk menambahkan soal."
        )

    # Shuffle per level agar L1→L2→L3 tetap terjaga tapi urutan dalam level acak
    # Gunakan siswa_id + sub_materi_id sebagai seed agar urutan konsisten per user
    import random as _rnd
    seed = current_user.id * 1000 + sesi.sub_materi_id
    rng = _rnd.Random(seed)

    dari_level: dict[int, list] = {}
    for s in soal_list:
        lvl = s.level or 0
        dari_level.setdefault(lvl, []).append(s)

    soal_urut = []
    for lvl in sorted(dari_level.keys()):
        grup = dari_level[lvl][:]
        rng.shuffle(grup)
        soal_urut.extend(grup)
    soal_list = soal_urut

    # Cek soal yang sudah dijawab — termasuk detail percobaan dan hasil jawaban
    semua_jawaban = (
        db.query(JawabanKuisKomprehensif)
        .filter(JawabanKuisKomprehensif.session_id == session_id)
        .order_by(JawabanKuisKomprehensif.soal_id, JawabanKuisKomprehensif.id)
        .all()
    )

    # Bangun map: soal_id → {percobaan_ke, sudah_benar, jawaban_terakhir}
    jawaban_map: dict[int, dict] = {}
    for j in semua_jawaban:
        if j.soal_id not in jawaban_map:
            jawaban_map[j.soal_id] = {"percobaan_ke": 0, "sudah_benar": False, "jawaban_terakhir": None}
        jawaban_map[j.soal_id]["percobaan_ke"] += 1
        jawaban_map[j.soal_id]["jawaban_terakhir"] = j.jawaban_raw
        if j.adalah_benar:
            jawaban_map[j.soal_id]["sudah_benar"] = True

    sudah_jawab_ids = set(jawaban_map.keys())

    hasil = []
    for s in soal_list:
        tier2 = db.query(Soal).filter(Soal.parent_soal_id == s.id).first()
        sub = db.query(SubMateri).filter(SubMateri.id == s.sub_materi_id).first()
        info = jawaban_map.get(s.id, {})
        max_coba = MAX_COBA_BF if s.tipe == "bf" else MAX_COBA

        # Shuffle pilihan PG dengan seed yang sama agar konsisten saat resume
        pilihan = list(s.pilihan)
        if s.tipe == "pg" and pilihan:
            rng_p = _rnd.Random(seed + s.id)
            rng_p.shuffle(pilihan)

        hasil.append({
            "id": s.id,
            "pertanyaan": s.pertanyaan,
            "pseudocode_soal": s.pseudocode_soal,
            "flowchart_soal": s.flowchart_soal,
            "tipe": s.tipe,
            "tier": s.tier,
            "level": s.level,
            "indikator": s.indikator,
            "poin": s.poin,
            "gambar_url": s.gambar_url,
            "sub_materi_id": s.sub_materi_id,
            "sub_materi_judul": sub.judul if sub else None,
            "sudah_dijawab": s.id in sudah_jawab_ids,
            "percobaan_ke": info.get("percobaan_ke", 0),
            "sudah_benar": info.get("sudah_benar", False),
            "jawaban_terakhir": info.get("jawaban_terakhir"),
            "sudah_selesai": info.get("sudah_benar", False) or info.get("percobaan_ke", 0) >= max_coba,
            "pilihan": [
                {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                for p in pilihan
            ],
            "pasangan_jodoh": [
                {
                    "kiri": p.kolom_kiri, "kanan": p.kolom_kanan,
                    "kiri_gambar": p.kolom_kiri_gambar, "kanan_gambar": p.kolom_kanan_gambar,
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
                "percobaan_ke": jawaban_map.get(tier2.id, {}).get("percobaan_ke", 0),
                "sudah_benar": jawaban_map.get(tier2.id, {}).get("sudah_benar", False),
                "pilihan": [
                    {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                    for p in tier2.pilihan
                ],
            } if tier2 else None,
        })
    return hasil


@router.post("/{session_id}/jawab")
def jawab_soal_komprehensif(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Submit jawaban satu soal dalam sesi kuis komprehensif."""
    sesi = (
        db.query(KuisKomprehensifSession)
        .filter(
            KuisKomprehensifSession.id == session_id,
            KuisKomprehensifSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    soal = db.query(Soal).filter(Soal.id == data["soal_id"]).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Cek percobaan sebelumnya
    percobaan_lalu = (
        db.query(JawabanKuisKomprehensif)
        .filter(
            JawabanKuisKomprehensif.session_id == session_id,
            JawabanKuisKomprehensif.soal_id == data["soal_id"],
        )
        .all()
    )

    # Batas percobaan
    max_coba = MAX_COBA_BF if soal.tipe == "bf" else MAX_COBA
    if soal.tier == 2:
        max_coba = 1  # tier 2 hanya 1x

    if len(percobaan_lalu) >= max_coba:
        raise HTTPException(status_code=400, detail="Sudah mencapai batas percobaan")
    if any(j.adalah_benar for j in percobaan_lalu):
        raise HTTPException(status_code=400, detail="Soal sudah dijawab dengan benar")

    percobaan_ke = len(percobaan_lalu) + 1
    adalah_benar = _evaluasi_jawaban(soal, data["jawaban_raw"])

    db.add(JawabanKuisKomprehensif(
        session_id=session_id,
        soal_id=data["soal_id"],
        jawaban_raw=data["jawaban_raw"],
        adalah_benar=adalah_benar,
    ))
    db.commit()

    return {
        "adalah_benar": adalah_benar,
        "soal_id": data["soal_id"],
        "percobaan_ke": percobaan_ke,
        "maks_percobaan": max_coba,
    }


@router.post("/{session_id}/selesai")
def selesaikan_komprehensif(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Selesaikan sesi kuis komprehensif dan hitung skor."""
    sesi = (
        db.query(KuisKomprehensifSession)
        .filter(
            KuisKomprehensifSession.id == session_id,
            KuisKomprehensifSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    jawaban = (
        db.query(JawabanKuisKomprehensif)
        .filter(JawabanKuisKomprehensif.session_id == session_id)
        .all()
    )

    # Group jawaban per soal_id (tier 1 only) — ambil hasil terbaik per soal
    # Jika ada jawaban benar di salah satu percobaan, soal dihitung benar
    soal_hasil: dict[int, dict] = {}  # {soal_id: {"benar": bool, "jawaban": str}}
    for j in jawaban:
        soal = db.query(Soal).filter(Soal.id == j.soal_id, Soal.tier != 2).first()
        if not soal:
            continue
        sid = j.soal_id
        if sid not in soal_hasil:
            soal_hasil[sid] = {"benar": False, "jawaban": j.jawaban_raw, "obj": soal}
        # Ambil jawaban terakhir, tapi benar jika ANY percobaan benar
        soal_hasil[sid]["jawaban"] = j.jawaban_raw
        if j.adalah_benar:
            soal_hasil[sid]["benar"] = True

    total = len(soal_hasil)
    benar = sum(1 for v in soal_hasil.values() if v["benar"])
    skor = int((benar / total) * 100) if total > 0 else 0

    sesi.skor = skor
    sesi.benar = benar
    sesi.total = total
    sesi.selesai = True

    # Update progress sub-materi
    progress_sub = (
        db.query(ProgressSubMateri)
        .filter(
            ProgressSubMateri.siswa_id == current_user.id,
            ProgressSubMateri.sub_materi_id == sesi.sub_materi_id,
        )
        .first()
    )
    if not progress_sub:
        progress_sub = ProgressSubMateri(
            siswa_id=current_user.id,
            sub_materi_id=sesi.sub_materi_id,
        )
        db.add(progress_sub)
    progress_sub.kuis_komprehensif_selesai = True
    db.commit()

    # Detail per soal (unique soal, hasil terbaik)
    detail_soal = []
    for sid, info in soal_hasil.items():
        soal = info["obj"]
        sub = db.query(SubMateri).filter(SubMateri.id == soal.sub_materi_id).first()
        detail_soal.append({
            "soal_id": soal.id,
            "pertanyaan": _strip_html(soal.pertanyaan),
            "tipe": soal.tipe,
            "level": soal.level,
            "indikator": soal.indikator,
            "sub_materi_judul": sub.judul if sub else None,
            "benar": info["benar"],
            "jawaban_siswa": info["jawaban"],
        })

    return {
        "skor": skor,
        "benar": benar,
        "total": total,
        "detail_soal": detail_soal,
        "pesan": f"Kuis Komprehensif selesai! Skor kamu: {skor}%.",
    }


@router.post("/{session_id}/hint", response_model=HintResponse)
def minta_hint_komprehensif(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Minta hint LOGI untuk soal dalam sesi kuis komprehensif."""
    from routers.quiz import (
        panggil_ai_hint, _sanitasi_input, _ambil_konteks_materi,
        _ambil_soal_tier1, _hash_konten_soal, _bersihkan_output_ai,
    )

    soal_id = data.get("soal_id")
    jawaban_siswa = data.get("jawaban_siswa", "")

    sesi = (
        db.query(KuisKomprehensifSession)
        .filter(
            KuisKomprehensifSession.id == session_id,
            KuisKomprehensifSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    percobaan = (
        db.query(JawabanKuisKomprehensif)
        .filter(
            JawabanKuisKomprehensif.session_id == session_id,
            JawabanKuisKomprehensif.soal_id == soal_id,
        )
        .all()
    )
    if len(percobaan) < 1:
        raise HTTPException(status_code=400, detail="Jawab soal terlebih dahulu sebelum meminta hint")

    # ── Cache global (HintCache) ──────────────────────────────────────────────
    konten_hash = _hash_konten_soal(soal)
    global_cache = (
        db.query(HintCache)
        .filter(HintCache.soal_id == soal_id, HintCache.konten_hash == konten_hash)
        .first()
    )
    if global_cache:
        hint_bersih = _bersihkan_output_ai(global_cache.hint)
        refleksi_bersih = _bersihkan_output_ai(global_cache.refleksi or "") or None
        return HintResponse(hint=hint_bersih, soal_id=soal_id, refleksi=refleksi_bersih)

    # ── Generate dari AI ──────────────────────────────────────────────────────
    hasil = panggil_ai_hint(
        soal,
        _sanitasi_input(jawaban_siswa, max_len=300),
        percobaan_ke=len(percobaan),
        konteks_materi=_ambil_konteks_materi(soal, db),
        soal_tier1=_ambil_soal_tier1(soal, db),
        jawaban_tier1_siswa=None,
        mode_klarifikasi=(soal.tipe == "bf"),
        db=db,
    )
    db.add(HintCache(
        soal_id=soal_id, konten_hash=konten_hash,
        hint=hasil["hint"], refleksi=hasil.get("refleksi"),
    ))
    db.commit()
    return HintResponse(hint=hasil["hint"], soal_id=soal_id, refleksi=hasil.get("refleksi"))


@router.post("/{session_id}/logi-tanya")
def logi_tanya_komprehensif(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Tanya lanjutan ke LOGI (1x) dalam sesi kuis komprehensif."""
    from routers.quiz import (
        _sanitasi_input, _hash_konten_soal, _logi_tanya_dengan_cache,
    )
    from sqlalchemy.orm.attributes import flag_modified
    from datetime import datetime

    soal_id = data.get("soal_id")
    pertanyaan_siswa = _sanitasi_input(data.get("pertanyaan", ""), max_len=400)

    if not pertanyaan_siswa:
        raise HTTPException(status_code=400, detail="Pertanyaan tidak boleh kosong")

    sesi = (
        db.query(KuisKomprehensifSession)
        .filter(KuisKomprehensifSession.id == session_id, KuisKomprehensifSession.siswa_id == current_user.id)
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    percakapan_map = sesi.percakapan_logi or {}
    percakapan = percakapan_map.get(str(soal_id), [])

    MAX_PUTARAN = 1
    jumlah_siswa = sum(1 for p in percakapan if p.get("role") == "siswa")
    if jumlah_siswa >= MAX_PUTARAN:
        raise HTTPException(status_code=400, detail=f"Maksimal {MAX_PUTARAN} pertanyaan lanjutan per soal")

    konten_hash = _hash_konten_soal(soal)
    cache = db.query(HintCache).filter(HintCache.soal_id == soal_id, HintCache.konten_hash == konten_hash).first()
    hint_awal = cache.hint if cache else ""

    balasan_logi = _logi_tanya_dengan_cache(soal, pertanyaan_siswa, hint_awal, db)

    waktu = datetime.utcnow().isoformat()
    percakapan.append({"role": "siswa", "teks": pertanyaan_siswa, "waktu": waktu})
    percakapan.append({"role": "logi", "teks": balasan_logi, "waktu": waktu})

    percakapan_map[str(soal_id)] = percakapan
    sesi.percakapan_logi = percakapan_map
    flag_modified(sesi, "percakapan_logi")
    db.commit()

    return {
        "balasan": balasan_logi,
        "soal_id": soal_id,
        "jumlah_tanya": jumlah_siswa + 1,
        "sisa_tanya": MAX_PUTARAN - (jumlah_siswa + 1),
    }
