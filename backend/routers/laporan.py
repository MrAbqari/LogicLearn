from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    User, Materi, PrePostSession, JawabanPrePost,
    QuizSession, JawabanSiswa, AIFeedback,
    MasterySiswa, ProgressSiswa, RoleEnum
)
from utils.auth import require_guru
import re as _html_re

router = APIRouter(prefix="/laporan", tags=["Laporan"])


def _strip_html(teks: str, max_len: int = 120) -> str:
    """Strip HTML tags dan potong untuk tampilan laporan."""
    if not teks:
        return ""
    bersih = _html_re.sub(r'<[^>]+>', ' ', teks)
    bersih = _html_re.sub(r'\s+', ' ', bersih).strip()
    return bersih[:max_len] + ("..." if len(bersih) > max_len else "")


def hitung_ngain(pre: float, post: float) -> float | None:
    """
    N-Gain = (post - pre) / (100 - pre)
    Return None jika pre = 100 (ceiling effect) atau data tidak valid.
    """
    if pre is None or post is None:
        return None
    if pre >= 100:
        return None
    return round((post - pre) / (100 - pre), 3)


def kategori_ngain(nilai: float | None) -> str:
    if nilai is None:
        return "–"
    if nilai > 0.7:
        return "Tinggi"
    if nilai >= 0.3:
        return "Sedang"
    if nilai > 0:
        return "Rendah"
    return "Tidak Meningkat"

@router.get("/pelanggaran/siswa/{siswa_id}")
def get_pelanggaran_siswa(
    siswa_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Rekap pelanggaran siswa pada semua sesi pre/post test."""
    from models.models import Pelanggaran, PrePostSession
    sesi_list = db.query(PrePostSession).filter(
        PrePostSession.siswa_id == siswa_id
    ).all()
    hasil = []
    for sesi in sesi_list:
        pelanggaran = db.query(Pelanggaran).filter(
            Pelanggaran.session_id == sesi.id
        ).all()
        if pelanggaran:
            materi = db.query(Materi).filter(Materi.id == sesi.materi_id).first()
            hasil.append({
                "session_id": sesi.id,
                "tipe_test": sesi.tipe,
                "materi_judul": materi.judul if materi else "–",
                "pelanggaran": [{"tipe": p.tipe, "jumlah": p.jumlah} for p in pelanggaran],
                "total": sum(p.jumlah for p in pelanggaran),
            })
    return hasil


@router.get("/siswa")
def laporan_semua_siswa(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Rekap semua siswa: skor pre/post test, level quiz akhir, jumlah hint AI.
    Bisa difilter per materi_id.
    """
    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    materi_list = db.query(Materi).order_by(Materi.urutan).all()

    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]

    hasil = []
    for siswa in siswa_list:
        rekap_materi = []
        for materi in materi_list:
            # Pre-test
            pre = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "pre_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            # Post-test
            post = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "post_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            # Quiz adaptif — dengan sistem baru ada banyak session per sub-materi
            # Ambil semua session selesai untuk materi ini
            quiz_sessions = (
                db.query(QuizSession)
                .filter(
                    QuizSession.siswa_id == siswa.id,
                    QuizSession.materi_id == materi.id,
                    QuizSession.selesai == True,
                    QuizSession.level_akhir != None,
                )
                .all()
            )
            # Ringkasan: distribusi level akhir dan skor rata-rata
            if quiz_sessions:
                level_list = [q.level_akhir for q in quiz_sessions if q.level_akhir]
                skor_list = [q.skor for q in quiz_sessions]
                # Level dominan (yang paling banyak muncul, atau yang paling rendah)
                from collections import Counter
                level_counter = Counter(level_list)
                level_dominan = level_counter.most_common(1)[0][0] if level_counter else None
                skor_rata = int(sum(skor_list) / len(skor_list)) if skor_list else None
                quiz_level_akhir = level_dominan
                quiz_skor_akhir = skor_rata
            else:
                quiz_level_akhir = None
                quiz_skor_akhir = None
            # Jumlah hint AI yang diminta
            jumlah_hint = (
                db.query(AIFeedback)
                .join(QuizSession, AIFeedback.session_id == QuizSession.id)
                .filter(
                    AIFeedback.siswa_id == siswa.id,
                    QuizSession.materi_id == materi.id,
                )
                .count()
            )
            # Progress
            progress = (
                db.query(ProgressSiswa)
                .filter(
                    ProgressSiswa.siswa_id == siswa.id,
                    ProgressSiswa.materi_id == materi.id,
                )
                .first()
            )

            rekap_materi.append({
                "materi_id": materi.id,
                "materi_judul": materi.judul,
                "pre_test_skor": pre.skor if pre else None,
                "post_test_skor": post.skor if post else None,
                "peningkatan": (post.skor - pre.skor) if (pre and post) else None,
                "ngain": hitung_ngain(
                    pre.skor if pre else None,
                    post.skor if post else None,
                ),
                "kategori_ngain": kategori_ngain(hitung_ngain(
                    pre.skor if pre else None,
                    post.skor if post else None,
                )),
                "quiz_level_akhir": quiz_level_akhir,
                "quiz_skor_akhir": quiz_skor_akhir,
                "jumlah_hint_ai": jumlah_hint,
                "pre_test_selesai": progress.pre_test_selesai if progress else False,
                "materi_selesai": progress.materi_selesai if progress else False,
                "quiz_selesai": progress.quiz_selesai if progress else False,
                "post_test_selesai": progress.post_test_selesai if progress else False,
            })

        hasil.append({
            "siswa_id": siswa.id,
            "nama": siswa.nama,
            "email": siswa.email,
            "rekap": rekap_materi,
        })

    return {
        "materi_list": [{"id": m.id, "judul": m.judul} for m in materi_list],
        "data": hasil,
    }

def _detail_soal_per_sesi(session_id: int, db) -> list:
    """
    Untuk setiap sesi quiz, kembalikan detail per soal:
    - level soal, tipe, indikator
    - apakah benar, berapa percobaan
    - apakah minta bantuan LOGI (hint)
    - apakah ada percakapan lanjutan
    """
    jawaban_list = (
        db.query(JawabanSiswa)
        .filter(JawabanSiswa.session_id == session_id)
        .order_by(JawabanSiswa.soal_id, JawabanSiswa.percobaan_ke)
        .all()
    )
    from models.models import Soal

    # Group by soal_id, ambil hasil akhir
    soal_map = {}
    for j in jawaban_list:
        if j.soal_id not in soal_map:
            soal_map[j.soal_id] = {"percobaan": 0, "benar": False, "level": j.level}
        soal_map[j.soal_id]["percobaan"] = j.percobaan_ke
        if j.adalah_benar:
            soal_map[j.soal_id]["benar"] = True

    # Cek feedback AI per soal
    feedback_map = {
        f.soal_id: f for f in db.query(AIFeedback)
        .filter(AIFeedback.session_id == session_id)
        .all()
    }

    hasil = []
    for soal_id, data in soal_map.items():
        soal = db.query(Soal).filter(Soal.id == soal_id).first()
        if not soal or soal.tier == 2:
            continue
        fb = feedback_map.get(soal_id)
        import json as json_mod
        hint_teks, refleksi_teks = None, None
        if fb:
            try:
                parsed = json_mod.loads(fb.feedback_ai)
                hint_teks = parsed.get("hint")
                refleksi_teks = parsed.get("refleksi")
            except Exception:
                hint_teks = fb.feedback_ai
        hasil.append({
            "soal_id": soal_id,
            "level": data["level"],
            "tipe": soal.tipe,
            "indikator": soal.indikator,
            "percobaan": data["percobaan"],
            "benar": data["benar"],
            "minta_logi": fb is not None,
            "logi_hint": hint_teks,
            "logi_refleksi": refleksi_teks,
            "logi_percakapan": (fb.percakapan or []) if fb else [],
        })
    return hasil


@router.get("/siswa/{siswa_id}")
def laporan_detail_siswa(    siswa_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Detail lengkap satu siswa: semua sesi quiz, jawaban per soal, history hint AI.
    """
    siswa = db.query(User).filter(User.id == siswa_id).first()
    if not siswa or siswa.role != RoleEnum.siswa:
        raise HTTPException(status_code=404, detail="Siswa tidak ditemukan")

    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    detail_materi = []

    for materi in materi_list:
        # Pre/Post test detail
        pre = (
            db.query(PrePostSession)
            .filter(
                PrePostSession.siswa_id == siswa_id,
                PrePostSession.materi_id == materi.id,
                PrePostSession.tipe == "pre_test",
            )
            .first()
        )
        post = (
            db.query(PrePostSession)
            .filter(
                PrePostSession.siswa_id == siswa_id,
                PrePostSession.materi_id == materi.id,
                PrePostSession.tipe == "post_test",
            )
            .first()
        )

        # Semua sesi quiz (termasuk yang ulang)
        quiz_sesi = (
            db.query(QuizSession)
            .filter(
                QuizSession.siswa_id == siswa_id,
                QuizSession.materi_id == materi.id,
            )
            .order_by(QuizSession.id)
            .all()
        )

        # Hint AI yang diminta untuk materi ini
        hints = (
            db.query(AIFeedback)
            .join(QuizSession, AIFeedback.session_id == QuizSession.id)
            .filter(
                AIFeedback.siswa_id == siswa_id,
                QuizSession.materi_id == materi.id,
            )
            .all()
        )

        # Sesi latihan tambahan (remedial) untuk materi ini
        from models.models import RemedialSession, JawabanRemedial, Soal as SoalModel
        latihan_sesi_list = (
            db.query(RemedialSession)
            .filter(
                RemedialSession.siswa_id == siswa_id,
                RemedialSession.materi_id == materi.id,
            )
            .order_by(RemedialSession.id)
            .all()
        )

        def _detail_soal_latihan(sesi_id: int) -> list:
            """Detail jawaban per soal dalam sesi latihan tambahan."""
            jawaban_list = (
                db.query(JawabanRemedial)
                .filter(JawabanRemedial.session_id == sesi_id)
                .all()
            )
            hasil = []
            for j in jawaban_list:
                soal = db.query(SoalModel).filter(SoalModel.id == j.soal_id).first()
                if not soal or soal.tier == 2:
                    continue
                hasil.append({
                    "soal_id": j.soal_id,
                    "pertanyaan": _strip_html(soal.pertanyaan),
                    "tipe": soal.tipe,
                    "indikator": soal.indikator,
                    "benar": j.adalah_benar,
                    "jawaban_siswa": j.jawaban_raw,
                })
            return hasil

        detail_materi.append({
            "materi_id": materi.id,
            "materi_judul": materi.judul,
            "pre_test": {
                "skor": pre.skor if pre else None,
                "selesai": pre.selesai if pre else False,
            },
            "post_test": {
                "skor": post.skor if post else None,
                "selesai": post.selesai if post else False,
            },
            "peningkatan": (post.skor - pre.skor) if (pre and post and pre.selesai and post.selesai) else None,
            "ngain": hitung_ngain(
                pre.skor if (pre and pre.selesai) else None,
                post.skor if (post and post.selesai) else None,
            ),
            "kategori_ngain": kategori_ngain(hitung_ngain(
                pre.skor if (pre and pre.selesai) else None,
                post.skor if (post and post.selesai) else None,
            )),
            "quiz_sesi": [
                {
                    "sesi_ke": i + 1,
                    "level_awal": s.level_awal,
                    "level_akhir": s.level_akhir,
                    "skor": s.skor,
                    "selesai": s.selesai,
                    "detail_soal": _detail_soal_per_sesi(s.id, db),
                }
                for i, s in enumerate(quiz_sesi)
            ],
            "latihan_sesi": [
                {
                    "sesi_ke": i + 1,
                    "percobaan_ke": ls.percobaan_ke,
                    "skor": ls.skor,
                    "selesai": ls.selesai,
                    "sub_materi_lemah": ls.sub_materi_lemah,
                    "benar": sum(1 for j in db.query(JawabanRemedial).filter(JawabanRemedial.session_id == ls.id).all() if j.adalah_benar),
                    "total": db.query(JawabanRemedial).filter(JawabanRemedial.session_id == ls.id).count(),
                    "detail_soal": _detail_soal_latihan(ls.id),
                }
                for i, ls in enumerate(latihan_sesi_list)
            ],
            "hint_ai": [
                {
                    "soal_id": h.soal_id,
                    "jawaban_siswa": h.jawaban_siswa,
                    "feedback_ai": h.feedback_ai,
                    "percakapan": h.percakapan or [],
                    "waktu": str(h.dibuat_at),
                }
                for h in hints
            ],
        })

    return {
        "siswa": {"id": siswa.id, "nama": siswa.nama, "email": siswa.email},
        "detail": detail_materi,
    }

@router.get("/hint-ai")
def laporan_hint_ai(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Rekap penggunaan hint AI: soal mana yang paling banyak diminta hint,
    dikelompokkan per indikator. Berguna untuk analisis penelitian.
    """
    from models.models import Soal
    from sqlalchemy import func

    query = (
        db.query(
            AIFeedback.soal_id,
            func.count(AIFeedback.id).label("jumlah_hint"),
        )
        .group_by(AIFeedback.soal_id)
        .order_by(func.count(AIFeedback.id).desc())
    )

    rows = query.all()
    hasil = []
    for row in rows:
        soal = db.query(Soal).filter(Soal.id == row.soal_id).first()
        if not soal:
            continue
        if materi_id and soal.materi_id != materi_id:
            continue
        hasil.append({
            "soal_id": soal.id,
            "pertanyaan": _strip_html(soal.pertanyaan, 100),
            "indikator": soal.indikator,
            "level": soal.level,
            "materi_id": soal.materi_id,
            "jumlah_hint": row.jumlah_hint,
        })

    # Ringkasan per indikator
    per_indikator = {}
    for item in hasil:
        ind = item["indikator"] or "tidak_dispesifikkan"
        if ind not in per_indikator:
            per_indikator[ind] = 0
        per_indikator[ind] += item["jumlah_hint"]

    return {
        "total_hint": sum(r.jumlah_hint for r in rows),
        "per_indikator": per_indikator,
        "detail_per_soal": hasil,
    }

@router.get("/statistik")
def statistik_dashboard(
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Statistik cepat untuk dashboard guru:
    total siswa aktif, rata-rata peningkatan, distribusi level quiz.
    """
    from sqlalchemy import func

    total_siswa = db.query(User).filter(User.role == RoleEnum.siswa).count()
    total_hint = db.query(AIFeedback).count()

    # Siswa yang sudah selesai pre+post test
    sudah_selesai = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.pre_test_selesai == True,
            ProgressSiswa.post_test_selesai == True,
        )
        .count()
    )

    # Rata-rata peningkatan (post - pre) dari semua siswa yang sudah selesai keduanya
    pre_sessions = (
        db.query(PrePostSession)
        .filter(PrePostSession.tipe == "pre_test", PrePostSession.selesai == True)
        .all()
    )
    post_sessions = (
        db.query(PrePostSession)
        .filter(PrePostSession.tipe == "post_test", PrePostSession.selesai == True)
        .all()
    )

    # Buat mapping (siswa_id, materi_id) -> skor
    pre_map = {(s.siswa_id, s.materi_id): s.skor for s in pre_sessions}
    post_map = {(s.siswa_id, s.materi_id): s.skor for s in post_sessions}

    peningkatan_list = []
    ngain_list = []
    ceiling_count = 0  # siswa dengan pre=100 (N-Gain tidak berlaku)
    for key, post_skor in post_map.items():
        if key in pre_map:
            peningkatan_list.append(post_skor - pre_map[key])
            ng = hitung_ngain(pre_map[key], post_skor)
            if ng is not None:
                ngain_list.append(ng)
            elif pre_map[key] >= 100:
                ceiling_count += 1

    rata_peningkatan = (
        round(sum(peningkatan_list) / len(peningkatan_list), 1)
        if peningkatan_list else None
    )
    rata_ngain = (
        round(sum(ngain_list) / len(ngain_list), 3)
        if ngain_list else None
    )

    # Distribusi level akhir quiz
    distribusi_level = {1: 0, 2: 0, 3: 0}
    quiz_selesai = (
        db.query(QuizSession)
        .filter(QuizSession.selesai == True, QuizSession.level_akhir != None)
        .all()
    )
    for q in quiz_selesai:
        if q.level_akhir in distribusi_level:
            distribusi_level[q.level_akhir] += 1

    return {
        "total_siswa": total_siswa,
        "total_hint_ai_digunakan": total_hint,
        "siswa_selesai_pre_post": sudah_selesai,
        "rata_rata_peningkatan": rata_peningkatan,
        "rata_ngain_kelas": rata_ngain,
        "kategori_ngain_kelas": kategori_ngain(rata_ngain),
        "distribusi_level_quiz": distribusi_level,
        "persen_meningkat": round(
            sum(1 for p in peningkatan_list if p > 0) / len(peningkatan_list) * 100
        ) if peningkatan_list else None,
        "siswa_ceiling_effect": ceiling_count,  # siswa yg pre=100, N-Gain tidak berlaku
    }

@router.get("/ngain")
def laporan_ngain(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Hitung N-Gain setiap siswa per materi.
    Jika materi_id disertakan, hanya hitung untuk materi tersebut.
    Menyertakan juga rata-rata kelas dan distribusi kategori.
    """
    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]

    hasil_siswa = []
    for siswa in siswa_list:
        ngain_per_materi = []
        for materi in materi_list:
            pre = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "pre_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            post = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "post_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            ng = hitung_ngain(
                pre.skor if pre else None,
                post.skor if post else None,
            )
            # Tandai ceiling effect: pre=100, N-Gain tidak berlaku
            ceiling = (pre is not None and pre.skor >= 100)
            ngain_per_materi.append({
                "materi_id": materi.id,
                "materi_judul": materi.judul,
                "pre_skor": pre.skor if pre else None,
                "post_skor": post.skor if post else None,
                "ngain": ng,
                "kategori": kategori_ngain(ng),
                "ceiling_effect": ceiling,  # pre=100, rumus tidak berlaku
            })

        # Rata-rata N-Gain siswa ini (hanya yang bisa dihitung, skip ceiling)
        valid = [x["ngain"] for x in ngain_per_materi if x["ngain"] is not None]
        ceiling_materi = [x for x in ngain_per_materi if x.get("ceiling_effect")]
        rata = round(sum(valid) / len(valid), 3) if valid else None

        hasil_siswa.append({
            "siswa_id": siswa.id,
            "nama": siswa.nama,
            "email": siswa.email,
            "ngain_per_materi": ngain_per_materi,
            "rata_ngain": rata,
            "kategori_rata": kategori_ngain(rata),
            "ceiling_effect": len(ceiling_materi) > 0 and len(valid) == 0,
        })

    semua_ngain = [
        s["rata_ngain"] for s in hasil_siswa if s["rata_ngain"] is not None
    ]
    rata_kelas = round(sum(semua_ngain) / len(semua_ngain), 3) if semua_ngain else None

    # Hitung siswa dengan ceiling effect (semua materi pre=100)
    jumlah_ceiling = sum(1 for s in hasil_siswa if s.get("ceiling_effect"))

    distribusi = {"Tinggi": 0, "Sedang": 0, "Rendah": 0, "Tidak Meningkat": 0, "–": 0}
    for s in hasil_siswa:
        kat = s["kategori_rata"]
        distribusi[kat] = distribusi.get(kat, 0) + 1

    # Buang kategori "–" dari distribusi kalau tidak ada
    if distribusi["–"] == 0:
        del distribusi["–"]

    return {
        "materi_list": [{"id": m.id, "judul": m.judul} for m in materi_list],
        "rata_ngain_kelas": rata_kelas,
        "kategori_kelas": kategori_ngain(rata_kelas),
        "distribusi_kategori": distribusi,
        "jumlah_siswa_dihitung": len(semua_ngain),
        "jumlah_ceiling_effect": jumlah_ceiling,
        "data": hasil_siswa,
    }

@router.get("/ngain/indikator")
def laporan_ngain_indikator(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Hitung N-Gain per indikator logical thinking (keruntutan, argumentasi, kesimpulan).
    Cara kerja: bandingkan jawaban soal ber-indikator di pre-test vs post-test.
    Setiap soal dihitung sebagai poin benar/salah, lalu dirata-rata per indikator.
    """
    from models.models import Soal, KategoriSoalEnum

    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]

    INDIKATOR = ["keruntutan", "argumentasi", "kesimpulan"]

    # Kumpulkan semua soal per indikator per materi
    def skor_indikator_siswa(siswa_id, sesi: PrePostSession, db) -> dict:
        """
        Return dict {indikator: skor_persen} dari jawaban siswa pada satu sesi.
        Untuk soal argumentasi (tier 2), skor dihitung berdasarkan kombinasi tier 1+2:
          - tier1 benar + tier2 benar  = poin penuh
          - tier1 benar + tier2 salah  = 0.5 poin
          - tier1 salah                = 0 poin
        Untuk soal lain, skor = benar/total per indikator.
        """
        if not sesi or not sesi.selesai:
            return {}

        from models.models import Soal as SoalModel, KategoriSoalEnum as KatEnum

        jawaban = (
            db.query(JawabanPrePost)
            .filter(JawabanPrePost.session_id == sesi.id)
            .all()
        )
        jawaban_map = {j.soal_id: j for j in jawaban}

        # Ambil semua soal sesi ini
        kategori_sesi = (
            KatEnum.pre_test if sesi.tipe == "pre_test" else KatEnum.post_test
        )
        soal_list = (
            db.query(SoalModel)
            .filter(
                SoalModel.kategori == kategori_sesi,
                SoalModel.materi_id == sesi.materi_id,
            )
            .all()
        )

        # Kumpulkan poin per indikator {indikator: [dapat, total]}
        per_ind: dict[str, list] = {}

        for soal in soal_list:
            if soal.tier == 2:
                continue  # diproses bersama tier 1-nya
            if not soal.indikator:
                continue

            ind = soal.indikator
            if ind not in per_ind:
                per_ind[ind] = [0.0, 0]

            per_ind[ind][1] += 1  # total soal indikator ini

            j1 = jawaban_map.get(soal.id)
            tier1_benar = j1.adalah_benar if j1 else False

            # Cek tier 2 (soal argumentasi pasangan)
            tier2_soal = next(
                (s for s in soal_list if s.parent_soal_id == soal.id), None
            )

            if tier2_soal:
                j2 = jawaban_map.get(tier2_soal.id)
                tier2_benar = j2.adalah_benar if j2 else False
                if tier1_benar and tier2_benar:
                    per_ind[ind][0] += 1.0
                elif tier1_benar and not tier2_benar:
                    per_ind[ind][0] += 0.5
                # tier1 salah → 0
            else:
                if tier1_benar:
                    per_ind[ind][0] += 1.0

            # Khusus indikator argumentasi: hitung dari soal tier 2 itu sendiri
            # (soal yang indikatornya argumentasi = soal tier 2)
        # Soal tier 2 dengan indikator argumentasi dihitung lewat pasangan tier 1-nya
        # tapi kita perlu juga menghitung langsung soal argumentasi jika ada

        # Tambah soal argumentasi (tier 2) sebagai soal mandiri di indikator argumentasi
        for soal in soal_list:
            if soal.tier != 2 or soal.indikator != "argumentasi":
                continue
            ind = "argumentasi"
            if ind not in per_ind:
                per_ind[ind] = [0.0, 0]

            # Cari tier 1 pasangannya
            tier1_soal = next(
                (s for s in soal_list if s.id == soal.parent_soal_id), None
            )
            j1 = jawaban_map.get(tier1_soal.id) if tier1_soal else None
            j2 = jawaban_map.get(soal.id)

            tier1_benar = j1.adalah_benar if j1 else False
            tier2_benar = j2.adalah_benar if j2 else False

            per_ind[ind][1] += 1
            if tier1_benar and tier2_benar:
                per_ind[ind][0] += 1.0
            elif tier1_benar and not tier2_benar:
                per_ind[ind][0] += 0.5

        hasil = {}
        for ind, (dapat, total) in per_ind.items():
            if total > 0:
                hasil[ind] = round((dapat / total) * 100, 1)
        return hasil

    # Kumpulkan N-Gain per indikator per materi untuk semua siswa
    # Struktur: {indikator: [ngain_nilai, ...]}
    ngain_per_ind: dict[str, list[float]] = {ind: [] for ind in INDIKATOR}

    detail_per_materi = []
    for materi in materi_list:
        ngain_ind_materi: dict[str, list[float]] = {ind: [] for ind in INDIKATOR}

        for siswa in siswa_list:
            pre_sesi = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "pre_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            post_sesi = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "post_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )

            if not pre_sesi or not post_sesi:
                continue

            pre_ind = skor_indikator_siswa(siswa.id, pre_sesi, db)
            post_ind = skor_indikator_siswa(siswa.id, post_sesi, db)

            for ind in INDIKATOR:
                if ind in pre_ind and ind in post_ind:
                    ng = hitung_ngain(pre_ind[ind], post_ind[ind])
                    if ng is not None:
                        ngain_ind_materi[ind].append(ng)
                        ngain_per_ind[ind].append(ng)

        # Rata per indikator untuk materi ini
        ind_summary = {}
        for ind in INDIKATOR:
            vals = ngain_ind_materi[ind]
            rata = round(sum(vals) / len(vals), 3) if vals else None
            ind_summary[ind] = {
                "rata_ngain": rata,
                "kategori": kategori_ngain(rata),
                "jumlah_siswa": len(vals),
            }

        detail_per_materi.append({
            "materi_id": materi.id,
            "materi_judul": materi.judul,
            "per_indikator": ind_summary,
        })

    # Rata N-Gain per indikator semua materi digabung
    ringkasan_indikator = {}
    for ind in INDIKATOR:
        vals = ngain_per_ind[ind]
        rata = round(sum(vals) / len(vals), 3) if vals else None
        ringkasan_indikator[ind] = {
            "rata_ngain": rata,
            "kategori": kategori_ngain(rata),
            "jumlah_data": len(vals),
        }

    return {
        "ringkasan_per_indikator": ringkasan_indikator,
        "detail_per_materi": detail_per_materi,
        "catatan": (
            "N-Gain per indikator dihitung dari skor jawaban soal ber-indikator "
            "di pre/post test. Pastikan soal pre/post test sudah diisi field indikatornya."
        ),
    }

@router.get("/riwayat-ai")
def riwayat_ai_per_soal(
    materi_id: int = None,
    indikator: str = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Riwayat semua hint + refleksi AI yang pernah diberikan, dikelompokkan per soal.
    Berguna untuk evaluasi: guru bisa lihat soal mana yang paling membingungkan
    dan apa yang AI katakan kepada siswa.
    """
    import json as json_mod
    from models.models import Soal
    from sqlalchemy import func

    # Ambil semua feedback AI, group by soal
    rows = (
        db.query(
            AIFeedback.soal_id,
            func.count(AIFeedback.id).label("jumlah"),
        )
        .group_by(AIFeedback.soal_id)
        .order_by(func.count(AIFeedback.id).desc())
        .all()
    )

    hasil = []
    for row in rows:
        soal = db.query(Soal).filter(Soal.id == row.soal_id).first()
        if not soal:
            continue
        if materi_id and soal.materi_id != materi_id:
            continue
        if indikator and soal.indikator != indikator:
            continue

        # Ambil semua feedback untuk soal ini
        feedbacks = (
            db.query(AIFeedback)
            .filter(AIFeedback.soal_id == row.soal_id)
            .order_by(AIFeedback.dibuat_at.desc())
            .all()
        )

        # Kumpulkan jawaban salah yang umum
        jawaban_salah = {}
        riwayat_list = []
        for fb in feedbacks:
            if fb.jawaban_siswa:
                jawaban_salah[fb.jawaban_siswa] = jawaban_salah.get(fb.jawaban_siswa, 0) + 1

            # Parse hint + refleksi (format baru JSON, format lama plain string)
            hint_text = fb.feedback_ai
            refleksi_text = None
            try:
                parsed = json_mod.loads(fb.feedback_ai)
                hint_text = parsed.get("hint", fb.feedback_ai)
                refleksi_text = parsed.get("refleksi")
            except (json_mod.JSONDecodeError, TypeError):
                pass

            siswa = db.query(User).filter(User.id == fb.siswa_id).first()
            riwayat_list.append({
                "siswa_id": fb.siswa_id,
                "nama_siswa": siswa.nama if siswa else "–",
                "jawaban_salah": fb.jawaban_siswa,
                "hint": hint_text,
                "refleksi": refleksi_text,
                "percakapan": fb.percakapan or [],
                "waktu": str(fb.dibuat_at),
            })

        # Urutkan jawaban salah terbanyak
        jawaban_salah_sorted = sorted(
            [{"jawaban": k, "frekuensi": v} for k, v in jawaban_salah.items()],
            key=lambda x: x["frekuensi"],
            reverse=True,
        )

        hasil.append({
            "soal_id": soal.id,
            "pertanyaan": _strip_html(soal.pertanyaan),
            "indikator": soal.indikator,
            "level": soal.level,
            "materi_id": soal.materi_id,
            "jumlah_hint": row.jumlah,
            "jawaban_salah_umum": jawaban_salah_sorted[:5],
            "riwayat": riwayat_list,
        })

    return {
        "total_soal_dengan_hint": len(hasil),
        "data": hasil,
    }

@router.get("/insight")
def insight_rekomendasi(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Ringkasan otomatis untuk evaluasi guru:
    - Soal yang perlu ditinjau ulang (hint terbanyak)
    - Indikator logical thinking terlemah
    - Siswa yang perlu perhatian khusus
    - Progres keseluruhan kelas
    """
    from models.models import Soal
    from sqlalchemy import func

    insights = []
    rekomendasi = []

    THRESHOLD_HINT = 3  # soal dianggap perlu review jika >3 siswa minta hint
    hint_counts = (
        db.query(AIFeedback.soal_id, func.count(AIFeedback.id).label("n"))
        .group_by(AIFeedback.soal_id)
        .order_by(func.count(AIFeedback.id).desc())
        .limit(5)
        .all()
    )

    soal_perlu_review = []
    for hc in hint_counts:
        soal = db.query(Soal).filter(Soal.id == hc.soal_id).first()
        if not soal:
            continue
        if materi_id and soal.materi_id != materi_id:
            continue
        if hc.n >= THRESHOLD_HINT:
            soal_perlu_review.append({
                "soal_id": soal.id,
                "pertanyaan": _strip_html(soal.pertanyaan, 80),
                "indikator": soal.indikator,
                "level": soal.level,
                "jumlah_hint": hc.n,
            })

    if soal_perlu_review:
        insights.append({
            "tipe": "soal_sulit",
            "ikon": "⚠️",
            "judul": f"{len(soal_perlu_review)} soal perlu ditinjau ulang",
            "deskripsi": f"Soal-soal berikut memiliki lebih dari {THRESHOLD_HINT} siswa yang meminta hint AI. "
                         "Pertimbangkan menyederhanakan redaksi, menambah gambar penjelas, "
                         "atau memperkaya materi pendukung.",
            "data": soal_perlu_review,
        })
        rekomendasi.append(
            "Tinjau ulang soal dengan hint terbanyak dan pastikan materi yang terkait sudah "
            "cukup menjelaskan konsep yang diuji."
        )

    INDIKATOR_LABEL = {
        "keruntutan": "Keruntutan Berpikir",
        "argumentasi": "Kemampuan Berargumen",
        "kesimpulan": "Penarikan Kesimpulan",
    }

    hint_per_ind = {}
    for hc in (db.query(AIFeedback.soal_id, func.count(AIFeedback.id).label("n"))
               .group_by(AIFeedback.soal_id).all()):
        soal = db.query(Soal).filter(Soal.id == hc.soal_id).first()
        if soal and soal.indikator:
            if materi_id and soal.materi_id != materi_id:
                continue
            hint_per_ind[soal.indikator] = hint_per_ind.get(soal.indikator, 0) + hc.n

    if hint_per_ind:
        ind_terlemah = max(hint_per_ind, key=hint_per_ind.get)
        insights.append({
            "tipe": "indikator_lemah",
            "ikon": "📉",
            "judul": f"Indikator terbanyak diminta hint: {INDIKATOR_LABEL.get(ind_terlemah, ind_terlemah)}",
            "deskripsi": f"Siswa paling banyak kesulitan pada soal dengan indikator ini "
                         f"({hint_per_ind[ind_terlemah]} total hint). "
                         "Pertimbangkan menambah materi atau latihan yang lebih eksplisit "
                         "untuk indikator ini.",
            "data": [{"indikator": k, "jumlah_hint": v} for k, v in
                     sorted(hint_per_ind.items(), key=lambda x: x[1], reverse=True)],
        })
        rekomendasi.append(
            f"Perkuat materi untuk indikator '{INDIKATOR_LABEL.get(ind_terlemah, ind_terlemah)}' "
            "dengan contoh kasus dan latihan tambahan."
        )

    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    siswa_perhatian = []
    for siswa in siswa_list:
        query_prog = db.query(ProgressSiswa).filter(ProgressSiswa.siswa_id == siswa.id)
        if materi_id:
            query_prog = query_prog.filter(ProgressSiswa.materi_id == materi_id)
        progres = query_prog.all()

        # Siswa yang sudah mengerjakan pre-test tapi belum selesai post-test setelah lama
        for p in progres:
            if p.pre_test_selesai and not p.post_test_selesai:
                materi = db.query(Materi).filter(Materi.id == p.materi_id).first()
                siswa_perhatian.append({
                    "siswa_id": siswa.id,
                    "nama": siswa.nama,
                    "materi": materi.judul if materi else "–",
                    "status": "Pre-test selesai, belum post-test",
                    "quiz_selesai": p.quiz_selesai,
                    "materi_selesai": p.materi_selesai,
                })
                break

    if siswa_perhatian:
        insights.append({
            "tipe": "siswa_perhatian",
            "ikon": "👥",
            "judul": f"{len(siswa_perhatian)} siswa belum menyelesaikan alur belajar",
            "deskripsi": "Siswa-siswa ini sudah memulai tapi belum menyelesaikan post-test. "
                         "Follow up diperlukan agar data penelitian lengkap.",
            "data": siswa_perhatian[:10],
        })
        rekomendasi.append(
            f"Hubungi {len(siswa_perhatian)} siswa yang belum menyelesaikan post-test "
            "untuk melengkapi data penelitian."
        )

    total_siswa = len(siswa_list)
    selesai_semua = sum(
        1 for s in siswa_list
        if db.query(ProgressSiswa).filter(
            ProgressSiswa.siswa_id == s.id,
            ProgressSiswa.post_test_selesai == True,
        ).first()
    )

    insights.append({
        "tipe": "progres_kelas",
        "ikon": "📊",
        "judul": f"{selesai_semua}/{total_siswa} siswa menyelesaikan semua tahap",
        "deskripsi": f"{selesai_semua} dari {total_siswa} siswa sudah menyelesaikan "
                     "pre-test, materi, quiz, dan post-test.",
        "data": {
            "total": total_siswa,
            "selesai": selesai_semua,
            "persen": round(selesai_semua / total_siswa * 100) if total_siswa > 0 else 0,
        },
    })

    return {
        "insights": insights,
        "rekomendasi": rekomendasi,
    }

@router.get("/export/prepost")
def export_prepost_csv(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Export data pre/post test semua siswa dalam format CSV.
    Siap dipakai untuk analisis di Excel atau SPSS.
    Kolom: Nama, Email, Materi, Pre-test, Post-test, N-Gain, Kategori N-Gain
    """
    from fastapi.responses import StreamingResponse
    import csv, io

    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow([
        "No", "Nama Siswa", "Email", "Materi",
        "Skor Pre-test", "Skor Post-test", "N-Gain", "Kategori N-Gain",
        "Level Quiz Akhir", "Jumlah Hint AI",
    ])

    no = 1
    for siswa in siswa_list:
        for materi in materi_list:
            pre = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "pre_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            post = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "post_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            quiz = (
                db.query(QuizSession)
                .filter(
                    QuizSession.siswa_id == siswa.id,
                    QuizSession.materi_id == materi.id,
                    QuizSession.selesai == True,
                )
                .order_by(QuizSession.id.desc())
                .first()
            )
            hint_count = (
                db.query(AIFeedback)
                .join(QuizSession, AIFeedback.session_id == QuizSession.id)
                .filter(
                    AIFeedback.siswa_id == siswa.id,
                    QuizSession.materi_id == materi.id,
                )
                .count()
            )

            pre_skor = pre.skor if pre else ""
            post_skor = post.skor if post else ""

            # Hitung N-Gain
            ngain_val = ""
            kategori_val = ""
            if pre and post:
                if pre.skor < 100:
                    ng = round((post.skor - pre.skor) / (100 - pre.skor), 3)
                    ngain_val = ng
                    if ng > 0.7:
                        kategori_val = "Tinggi"
                    elif ng >= 0.3:
                        kategori_val = "Sedang"
                    elif ng > 0:
                        kategori_val = "Rendah"
                    else:
                        kategori_val = "Tidak Meningkat"

            level_akhir = quiz.level_akhir if quiz else ""
            level_label = {1: "Rendah", 2: "Sedang", 3: "Sulit"}.get(level_akhir, level_akhir)

            writer.writerow([
                no, siswa.nama, siswa.email, materi.judul,
                pre_skor, post_skor, ngain_val, kategori_val,
                level_label, hint_count,
            ])
            no += 1

    output.seek(0)
    filename = f"data_penelitian{'_materi' + str(materi_id) if materi_id else ''}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/logi-per-siswa")
def logi_per_siswa(
    materi_id: int = None,
    siswa_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Riwayat interaksi LOGI dikelompokkan per siswa — detail per soal:
    - hint awal LOGI (apa yang dikatakan LOGI pertama kali)
    - refleksi LOGI
    - percakapan lanjutan (siswa tanya apa, LOGI jawab apa)
    Untuk kebutuhan analisis penelitian kualitatif.
    """
    import json as json_mod
    from models.models import Soal

    # Filter siswa
    query_siswa = db.query(User).filter(User.role == RoleEnum.siswa)
    if siswa_id:
        query_siswa = query_siswa.filter(User.id == siswa_id)
    siswa_list = query_siswa.order_by(User.nama).all()

    hasil = []
    for siswa in siswa_list:
        # Ambil semua AIFeedback siswa ini
        fb_query = (
            db.query(AIFeedback)
            .filter(AIFeedback.siswa_id == siswa.id)
            .order_by(AIFeedback.dibuat_at)
        )
        if materi_id:
            # Filter lewat QuizSession.materi_id
            quiz_ids = [
                q.id for q in db.query(QuizSession)
                .filter(QuizSession.siswa_id == siswa.id, QuizSession.materi_id == materi_id)
                .all()
            ]
            if not quiz_ids:
                continue
            fb_query = fb_query.filter(AIFeedback.session_id.in_(quiz_ids))

        feedbacks = fb_query.all()
        if not feedbacks:
            continue

        interaksi_list = []
        for fb in feedbacks:
            soal = db.query(Soal).filter(Soal.id == fb.soal_id).first()
            if not soal:
                continue

            # Cari materi dari quiz session
            session = db.query(QuizSession).filter(QuizSession.id == fb.session_id).first()
            materi_judul = "–"
            if session:
                materi_obj = db.query(Materi).filter(Materi.id == session.materi_id).first()
                if materi_obj:
                    materi_judul = materi_obj.judul

            # Parse hint + refleksi
            hint_text = fb.feedback_ai
            refleksi_text = None
            try:
                parsed = json_mod.loads(fb.feedback_ai)
                hint_text = parsed.get("hint", fb.feedback_ai)
                refleksi_text = parsed.get("refleksi")
            except (json_mod.JSONDecodeError, TypeError):
                pass

            # Susun percakapan lanjutan dengan jelas
            percakapan_detail = []
            percakapan_raw = fb.percakapan or []
            # raw: [{role, teks, waktu}, ...]
            i = 0
            while i < len(percakapan_raw):
                p = percakapan_raw[i]
                if p.get("role") == "siswa":
                    tanya = p.get("teks", "")
                    jawab = ""
                    if i + 1 < len(percakapan_raw) and percakapan_raw[i + 1].get("role") == "logi":
                        jawab = percakapan_raw[i + 1].get("teks", "")
                        i += 2
                    else:
                        i += 1
                    percakapan_detail.append({
                        "urutan": len(percakapan_detail) + 1,
                        "siswa_tanya": tanya,
                        "logi_jawab": jawab,
                    })
                else:
                    i += 1

            level_map = {1: "L1 Rendah", 2: "L2 Sedang", 3: "L3 Sulit"}
            tipe_map = {
                "pg": "Pilihan Ganda", "bf": "Benar/Salah", "isian": "Isian Singkat",
                "jodoh": "Menjodohkan", "drag_drop": "Drag & Drop",
            }

            interaksi_list.append({
                "feedback_id": fb.id,
                "materi_judul": materi_judul,
                "soal_id": soal.id,
                "soal_pertanyaan": _strip_html(soal.pertanyaan, 150),
                "soal_tipe": tipe_map.get(soal.tipe, soal.tipe),
                "soal_level": soal.level,
                "soal_level_label": level_map.get(soal.level, f"L{soal.level}"),
                "soal_indikator": soal.indikator,
                "jawaban_salah_siswa": fb.jawaban_siswa,
                "logi_hint": hint_text,
                "logi_refleksi": refleksi_text,
                "ada_tanya_lanjutan": len(percakapan_detail) > 0,
                "jumlah_tanya_lanjutan": len(percakapan_detail),
                "percakapan_lanjutan": percakapan_detail,
                "waktu": str(fb.dibuat_at),
            })

        if interaksi_list:
            hasil.append({
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "jumlah_interaksi_logi": len(interaksi_list),
                "interaksi": interaksi_list,
            })

    return {
        "total_siswa_pakai_logi": len(hasil),
        "data": hasil,
    }


@router.get("/remedial")
def laporan_remedial(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Riwayat semua sesi latihan tambahan (remedial) beserta nilai per siswa.
    Bisa difilter per materi_id.
    """
    from models.models import RemedialSession, JawabanRemedial, SubMateri

    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]
    materi_map = {m.id: m.judul for m in materi_list}
    materi_ids = [m.id for m in materi_list]

    sesi_list = (
        db.query(RemedialSession)
        .filter(RemedialSession.materi_id.in_(materi_ids))
        .order_by(RemedialSession.materi_id, RemedialSession.siswa_id, RemedialSession.id)
        .all()
    )

    # Group per siswa
    siswa_map: dict[int, dict] = {}
    for sesi in sesi_list:
        siswa = db.query(User).filter(User.id == sesi.siswa_id).first()
        if not siswa:
            continue

        if sesi.siswa_id not in siswa_map:
            siswa_map[sesi.siswa_id] = {
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "sesi": [],
            }

        # Detail sub-materi lemah
        sub_lemah = []
        for sid in (sesi.sub_materi_lemah or []):
            sub = db.query(SubMateri).filter(SubMateri.id == sid).first()
            if sub:
                sub_lemah.append({"id": sub.id, "judul": sub.judul})

        # Jawaban detail
        jawaban = db.query(JawabanRemedial).filter(
            JawabanRemedial.session_id == sesi.id
        ).all()
        benar = sum(1 for j in jawaban if j.adalah_benar)
        total = len([j for j in jawaban])

        siswa_map[sesi.siswa_id]["sesi"].append({
            "session_id": sesi.id,
            "materi_id": sesi.materi_id,
            "materi_judul": materi_map.get(sesi.materi_id, "–"),
            "percobaan_ke": sesi.percobaan_ke,
            "skor": sesi.skor,
            "benar": benar,
            "total_soal": total,
            "selesai": sesi.selesai,
            "sub_materi_lemah": sub_lemah,
            "dikerjakan_at": str(sesi.dibuat_at),
        })

    # Ringkasan per materi
    ringkasan_per_materi = {}
    for m in materi_list:
        sesi_materi = [s for s in sesi_list if s.materi_id == m.id and s.selesai]
        if not sesi_materi:
            continue
        nilai_list = [s.skor for s in sesi_materi]
        ringkasan_per_materi[m.id] = {
            "materi_judul": m.judul,
            "total_sesi": len(sesi_materi),
            "siswa_unik": len({s.siswa_id for s in sesi_materi}),
            "rata_skor": round(sum(nilai_list) / len(nilai_list), 1) if nilai_list else 0,
            "skor_tertinggi": max(nilai_list) if nilai_list else 0,
            "skor_terendah": min(nilai_list) if nilai_list else 0,
        }

    return {
        "materi_list": [{"id": m.id, "judul": m.judul} for m in materi_list],
        "ringkasan_per_materi": ringkasan_per_materi,
        "total_siswa_mengerjakan": len(siswa_map),
        "total_sesi": len(sesi_list),
        "data": list(siswa_map.values()),
    }


@router.get("/penguatan")
def laporan_penguatan(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Riwayat semua sesi Kuis Penguatan beserta nilai per siswa.
    Bisa difilter per materi_id.
    """
    from models.models import PenguatanSession, JawabanPenguatan, SubMateri

    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]
    materi_map = {m.id: m.judul for m in materi_list}
    materi_ids = [m.id for m in materi_list]

    sesi_list = (
        db.query(PenguatanSession)
        .filter(PenguatanSession.materi_id.in_(materi_ids))
        .order_by(PenguatanSession.materi_id, PenguatanSession.siswa_id, PenguatanSession.id)
        .all()
    )

    # Group per siswa
    siswa_map: dict[int, dict] = {}
    for sesi in sesi_list:
        siswa = db.query(User).filter(User.id == sesi.siswa_id).first()
        if not siswa:
            continue

        if sesi.siswa_id not in siswa_map:
            siswa_map[sesi.siswa_id] = {
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "sesi": [],
            }

        sub_lemah = []
        for sid in (sesi.sub_materi_lemah or []):
            sub = db.query(SubMateri).filter(SubMateri.id == sid).first()
            if sub:
                sub_lemah.append({"id": sub.id, "judul": sub.judul})

        LABEL_IND = {
            "keruntutan": "Keruntutan Berpikir",
            "argumentasi": "Kemampuan Berargumen",
            "kesimpulan": "Penarikan Kesimpulan",
        }
        indikator_lemah = sesi.indikator_lemah or []
        indikator_lemah_label = [LABEL_IND.get(i, i) for i in indikator_lemah]

        siswa_map[sesi.siswa_id]["sesi"].append({
            "session_id": sesi.id,
            "materi_id": sesi.materi_id,
            "materi_judul": materi_map.get(sesi.materi_id, "–"),
            "skor": sesi.skor,
            "benar": sesi.benar,
            "total_soal": sesi.total,
            "selesai": sesi.selesai,
            "sub_materi_lemah": sub_lemah,
            "indikator_lemah": indikator_lemah,
            "indikator_lemah_label": indikator_lemah_label,
            "dikerjakan_at": str(sesi.dibuat_at),
        })

    # Ringkasan per materi
    ringkasan_per_materi = {}
    for m in materi_list:
        sesi_materi = [s for s in sesi_list if s.materi_id == m.id and s.selesai]
        if not sesi_materi:
            continue
        nilai_list = [s.skor for s in sesi_materi]
        ringkasan_per_materi[m.id] = {
            "materi_judul": m.judul,
            "total_sesi": len(sesi_materi),
            "siswa_unik": len({s.siswa_id for s in sesi_materi}),
            "rata_skor": round(sum(nilai_list) / len(nilai_list), 1) if nilai_list else 0,
            "skor_tertinggi": max(nilai_list) if nilai_list else 0,
            "skor_terendah": min(nilai_list) if nilai_list else 0,
            "lulus_70": sum(1 for s in sesi_materi if s.skor >= 70),
        }

    return {
        "materi_list": [{"id": m.id, "judul": m.judul} for m in materi_list],
        "ringkasan_per_materi": ringkasan_per_materi,
        "total_siswa_mengerjakan": len(siswa_map),
        "total_sesi": len(sesi_list),
        "data": list(siswa_map.values()),
    }


@router.get("/prepost/detail")
def laporan_detail_prepost(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Detail jawaban per soal pre/post test untuk semua siswa.
    Dipakai untuk export Excel kolom per nomor soal.
    """
    from models.models import Soal, KategoriSoalEnum

    siswa_list = db.query(User).filter(User.role == RoleEnum.siswa).all()
    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]

    hasil = []
    for materi in materi_list:
        # Soal tier 1 pre-test dan post-test untuk materi ini
        soal_pre = (
            db.query(Soal)
            .filter(
                Soal.kategori == KategoriSoalEnum.pre_test,
                Soal.materi_id == materi.id,
                Soal.tier != 2,
            )
            .order_by(Soal.id)
            .all()
        )
        soal_post = (
            db.query(Soal)
            .filter(
                Soal.kategori == KategoriSoalEnum.post_test,
                Soal.materi_id == materi.id,
                Soal.tier != 2,
            )
            .order_by(Soal.id)
            .all()
        )
        tier2_pre_map = {
            s.parent_soal_id: s
            for s in db.query(Soal).filter(
                Soal.kategori == KategoriSoalEnum.pre_test,
                Soal.materi_id == materi.id,
                Soal.tier == 2,
            ).all()
        }
        tier2_post_map = {
            s.parent_soal_id: s
            for s in db.query(Soal).filter(
                Soal.kategori == KategoriSoalEnum.post_test,
                Soal.materi_id == materi.id,
                Soal.tier == 2,
            ).all()
        }

        siswa_rows = []
        for siswa in siswa_list:
            pre_sesi = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "pre_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )
            post_sesi = (
                db.query(PrePostSession)
                .filter(
                    PrePostSession.siswa_id == siswa.id,
                    PrePostSession.materi_id == materi.id,
                    PrePostSession.tipe == "post_test",
                    PrePostSession.selesai == True,
                )
                .first()
            )

            def _jawaban_per_soal(sesi, soal_list, tier2_map):
                if not sesi:
                    return {}
                jawaban_list = (
                    db.query(JawabanPrePost)
                    .filter(JawabanPrePost.session_id == sesi.id)
                    .all()
                )
                jwb_map = {j.soal_id: j for j in jawaban_list}
                hasil_per_soal = {}
                for nomor, soal in enumerate(soal_list, start=1):
                    j1 = jwb_map.get(soal.id)
                    tier2 = tier2_map.get(soal.id)
                    tier1_benar = j1.adalah_benar if j1 else False
                    if not j1:
                        status = "–"
                    elif tier2:
                        j2 = jwb_map.get(tier2.id)
                        tier2_benar = j2.adalah_benar if j2 else False
                        if tier1_benar and tier2_benar:
                            status = "B"      # Benar penuh
                        elif tier1_benar and not tier2_benar:
                            status = "½"      # Benar tanpa alasan
                        else:
                            status = "S"      # Salah
                    else:
                        status = "B" if tier1_benar else "S"
                    hasil_per_soal[nomor] = status
                return hasil_per_soal

            pre_detail = _jawaban_per_soal(pre_sesi, soal_pre, tier2_pre_map)
            post_detail = _jawaban_per_soal(post_sesi, soal_post, tier2_post_map)

            siswa_rows.append({
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "pre_skor": pre_sesi.skor if pre_sesi else None,
                "post_skor": post_sesi.skor if post_sesi else None,
                "pre_detail": pre_detail,   # {nomor: "B"/"S"/"½"/"–"}
                "post_detail": post_detail,
                "jumlah_soal_pre": len(soal_pre),
                "jumlah_soal_post": len(soal_post),
            })

        hasil.append({
            "materi_id": materi.id,
            "materi_judul": materi.judul,
            "jumlah_soal_pre": len(soal_pre),
            "jumlah_soal_post": len(soal_post),
            "siswa": siswa_rows,
        })

    return hasil


@router.get("/kuis-komprehensif")
def laporan_kuis_komprehensif(
    materi_id: int = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Riwayat semua sesi Kuis Komprehensif beserta nilai per siswa.
    Kuis komprehensif = kuis wajib per sub-materi, soal dari adaptive semua level.
    """
    from models.models import (
        KuisKomprehensifSession, JawabanKuisKomprehensif, SubMateri,
    )

    materi_list = db.query(Materi).order_by(Materi.urutan).all()
    if materi_id:
        materi_list = [m for m in materi_list if m.id == materi_id]
    materi_map = {m.id: m.judul for m in materi_list}
    materi_ids = [m.id for m in materi_list]

    sesi_list = (
        db.query(KuisKomprehensifSession)
        .filter(KuisKomprehensifSession.materi_id.in_(materi_ids))
        .order_by(KuisKomprehensifSession.materi_id, KuisKomprehensifSession.siswa_id, KuisKomprehensifSession.id)
        .all()
    )

    # Group per siswa
    siswa_map: dict[int, dict] = {}
    for sesi in sesi_list:
        siswa = db.query(User).filter(User.id == sesi.siswa_id).first()
        if not siswa:
            continue

        if sesi.siswa_id not in siswa_map:
            siswa_map[sesi.siswa_id] = {
                "siswa_id": siswa.id,
                "nama": siswa.nama,
                "email": siswa.email,
                "sesi": [],
            }

        sub = db.query(SubMateri).filter(SubMateri.id == sesi.sub_materi_id).first()
        sub_judul = sub.judul if sub else "–"

        siswa_map[sesi.siswa_id]["sesi"].append({
            "session_id": sesi.id,
            "materi_id": sesi.materi_id,
            "materi_judul": materi_map.get(sesi.materi_id, "–"),
            "sub_materi_id": sesi.sub_materi_id,
            "sub_materi_judul": sub_judul,
            "skor": sesi.skor,
            "benar": sesi.benar,
            "total_soal": sesi.total,
            "selesai": sesi.selesai,
            "dikerjakan_at": str(sesi.dibuat_at),
        })

    # Ringkasan per materi
    ringkasan_per_materi = {}
    for m in materi_list:
        sesi_materi = [s for s in sesi_list if s.materi_id == m.id and s.selesai]
        if not sesi_materi:
            continue
        nilai_list = [s.skor for s in sesi_materi]
        ringkasan_per_materi[m.id] = {
            "materi_judul": m.judul,
            "total_sesi": len(sesi_materi),
            "siswa_unik": len({s.siswa_id for s in sesi_materi}),
            "rata_skor": round(sum(nilai_list) / len(nilai_list), 1) if nilai_list else 0,
            "skor_tertinggi": max(nilai_list) if nilai_list else 0,
            "skor_terendah": min(nilai_list) if nilai_list else 0,
            "lulus_70": sum(1 for s in sesi_materi if s.skor >= 70),
        }

    return {
        "materi_list": [{"id": m.id, "judul": m.judul} for m in materi_list],
        "ringkasan_per_materi": ringkasan_per_materi,
        "total_siswa_mengerjakan": len(siswa_map),
        "total_sesi": len(sesi_list),
        "data": list(siswa_map.values()),
    }
