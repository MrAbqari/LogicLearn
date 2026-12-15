"""
Router Kuis Penguatan — wajib jika ada sub-materi dengan skor < 70% setelah quiz adaptif.
Soal diambil dari kategori 'penguatan', difilter berdasarkan sub_materi_id yang lemah.
Post-test TERKUNCI sampai kuis ini diselesaikan (jika diperlukan).
"""
import json, random, re as _re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import (
    Soal, KategoriSoalEnum, SubMateri,
    QuizSession, JawabanSiswa,
    HintCache,
    PenguatanSession, JawabanPenguatan,
    ProgressSiswa,
)
from utils.auth import get_current_user
from schemas.schemas import HintResponse

router = APIRouter(prefix="/penguatan", tags=["Kuis Penguatan"])

THRESHOLD_LEMAH = 70  # skor sub-materi < 70% → wajib kuis penguatan
THRESHOLD_INDIKATOR = 70  # skor indikator < 70% → indikator dianggap lemah


def _strip_html(teks: str, max_len: int = 150) -> str:
    if not teks:
        return ""
    bersih = _re.sub(r'<[^>]+>', ' ', teks)
    bersih = _re.sub(r'\s+', ' ', bersih).strip()
    return bersih[:max_len] + ("..." if len(bersih) > max_len else "")


def _analisis_indikator_lemah(siswa_id: int, materi_id: int, db: Session) -> list[str]:
    """
    Hitung skor per indikator logical thinking dari jawaban quiz adaptif pada materi ini.
    Return list indikator (keruntutan/argumentasi/kesimpulan) yang skornya < THRESHOLD_INDIKATOR.
    """
    from models.models import IndikatorEnum

    indikator_list = [e.value for e in IndikatorEnum]
    lemah = []

    for indikator in indikator_list:
        soal_ind = (
            db.query(Soal)
            .filter(
                Soal.materi_id == materi_id,
                Soal.kategori == KategoriSoalEnum.adaptive,
                Soal.indikator == indikator,
                Soal.tier != 2,
            )
            .all()
        )
        if not soal_ind:
            continue

        total_poin = sum(s.poin for s in soal_ind)
        if total_poin == 0:
            continue

        dapat_poin = 0.0
        for soal in soal_ind:
            jawaban_benar = (
                db.query(JawabanSiswa)
                .join(QuizSession, JawabanSiswa.session_id == QuizSession.id)
                .filter(
                    QuizSession.siswa_id == siswa_id,
                    QuizSession.materi_id == materi_id,
                    JawabanSiswa.soal_id == soal.id,
                    JawabanSiswa.adalah_benar == True,
                )
                .first()
            )
            if jawaban_benar:
                tier2 = db.query(Soal).filter(Soal.parent_soal_id == soal.id).first()
                if tier2:
                    jawaban_tier2 = (
                        db.query(JawabanSiswa)
                        .join(QuizSession, JawabanSiswa.session_id == QuizSession.id)
                        .filter(
                            QuizSession.siswa_id == siswa_id,
                            QuizSession.materi_id == materi_id,
                            JawabanSiswa.soal_id == tier2.id,
                            JawabanSiswa.adalah_benar == True,
                        )
                        .first()
                    )
                    dapat_poin += soal.poin if jawaban_tier2 else soal.poin * 0.5
                else:
                    dapat_poin += soal.poin

        skor = int((dapat_poin / total_poin) * 100)
        if skor < THRESHOLD_INDIKATOR:
            lemah.append(indikator)

    return lemah


def _analisis_sub_materi_lemah(siswa_id: int, materi_id: int, db: Session) -> list[int]:
    """
    Tentukan sub-materi yang lemah berdasarkan level_akhir quiz per sub-materi.
    Level 2 (cukup) atau Level 1 (remedial) = lemah → perlu penguatan.
    Level 3 (pengayaan) = tidak lemah.
    """
    sub_list = (
        db.query(SubMateri)
        .filter(SubMateri.materi_id == materi_id)
        .order_by(SubMateri.urutan)
        .all()
    )

    lemah = []
    for sub in sub_list:
        # Ambil session quiz terakhir yang selesai untuk sub-materi ini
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
        if not sesi:
            continue
        # Level 2 (cukup) atau Level 1 (remedial) → dianggap lemah, perlu penguatan
        if sesi.level_akhir in (1, 2):
            lemah.append(sub.id)

    return lemah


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

@router.get("/analisis/{materi_id}")
def analisis_penguatan(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Cek apakah siswa perlu kuis penguatan untuk materi ini.
    Dipanggil setelah quiz adaptif selesai.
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
        raise HTTPException(status_code=403, detail="Selesaikan quiz terlebih dahulu")

    # Analisis sub-materi lemah (level akhir L1 atau L2)
    lemah_ids = _analisis_sub_materi_lemah(current_user.id, materi_id, db)

    # Analisis indikator lemah (akumulasi seluruh sub-materi)
    indikator_lemah = _analisis_indikator_lemah(current_user.id, materi_id, db)

    LABEL_IND = {
        "keruntutan": "Keruntutan Berpikir",
        "argumentasi": "Kemampuan Berargumen",
        "kesimpulan": "Penarikan Kesimpulan",
    }
    indikator_lemah_detail = [{"nilai": i, "label": LABEL_IND.get(i, i)} for i in indikator_lemah]

    # Kuis penguatan diperlukan jika:
    # 1. Ada sub-materi dengan level akhir L1/L2, ATAU
    # 2. Ada indikator lemah secara akumulasi (meskipun semua level akhir L3)
    perlu_penguatan = len(lemah_ids) > 0 or len(indikator_lemah) > 0

    # Semua L3 tapi ada indikator lemah → tidak ada rekomendasi baca ulang
    semua_l3_indikator_lemah = len(lemah_ids) == 0 and len(indikator_lemah) > 0

    if not perlu_penguatan:
        return {
            "perlu_penguatan": False,
            "penguatan_selesai": True,
            "sub_materi_lemah": [],
            "indikator_lemah": [],
            "semua_l3_indikator_lemah": False,
            "jumlah_soal": 0,
            "sesi_aktif_id": None,
            "post_test_bisa_dibuka": True,
        }

    # Cek apakah sudah ada sesi penguatan yang selesai
    sesi_selesai = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.siswa_id == current_user.id,
            PenguatanSession.materi_id == materi_id,
            PenguatanSession.selesai == True,
        )
        .first()
    )

    sub_lemah = []
    for sid in lemah_ids:
        sub = db.query(SubMateri).filter(SubMateri.id == sid).first()
        if sub:
            sub_lemah.append({"id": sub.id, "judul": sub.judul, "urutan": sub.urutan})

    penguatan_selesai = sesi_selesai is not None or progress.penguatan_selesai

    # Update progress jika perlu
    if perlu_penguatan and not progress.penguatan_diperlukan:
        progress.penguatan_diperlukan = True
        db.commit()

    # Hitung jumlah soal yang akan muncul
    jumlah_soal = 0
    ids_sudah: set = set()

    if semua_l3_indikator_lemah:
        # Kondisi: semua L3 tapi indikator lemah
        # Soal = kategori penguatan + indikator lemah + dari SEMUA sub-materi
        # Jumlah = max 5 per indikator lemah
        semua_sub_ids = [
            r[0] for r in db.query(Soal.sub_materi_id)
            .filter(
                Soal.kategori == KategoriSoalEnum.penguatan,
                Soal.tier != 2,
            ).distinct().all()
            if r[0] is not None
        ]
        for ind in indikator_lemah:
            n = min(5, db.query(Soal).filter(
                Soal.sub_materi_id.in_(semua_sub_ids),
                Soal.kategori == KategoriSoalEnum.penguatan,
                Soal.indikator == ind,
                Soal.tier != 2,
                ~Soal.id.in_(ids_sudah),
            ).count())
            ekstra_ids = [s.id for s in db.query(Soal).filter(
                Soal.sub_materi_id.in_(semua_sub_ids),
                Soal.kategori == KategoriSoalEnum.penguatan,
                Soal.indikator == ind,
                Soal.tier != 2,
                ~Soal.id.in_(ids_sudah),
            ).limit(n).all()]
            ids_sudah.update(ekstra_ids)
            jumlah_soal += n
    else:
        # Kondisi: ada sub-materi L1/L2
        # Soal dasar dari sub-materi lemah
        soal_dasar_obj = db.query(Soal).filter(
            Soal.sub_materi_id.in_(lemah_ids),
            Soal.kategori == KategoriSoalEnum.penguatan,
            Soal.tier != 2,
        ).all()
        jumlah_soal = len(soal_dasar_obj)
        ids_sudah = {s.id for s in soal_dasar_obj}

        # Soal ekstra per indikator lemah dari sub-materi LAIN
        if indikator_lemah:
            semua_sub_ids_lain = [
                r[0] for r in db.query(Soal.sub_materi_id)
                .filter(
                    Soal.kategori == KategoriSoalEnum.penguatan,
                    Soal.tier != 2,
                ).distinct().all()
                if r[0] not in lemah_ids
            ]
            if semua_sub_ids_lain:
                for ind in indikator_lemah:
                    n = min(5, db.query(Soal).filter(
                        Soal.sub_materi_id.in_(semua_sub_ids_lain),
                        Soal.kategori == KategoriSoalEnum.penguatan,
                        Soal.indikator == ind,
                        Soal.tier != 2,
                        ~Soal.id.in_(ids_sudah),
                    ).count())
                    ekstra_ids = [s.id for s in db.query(Soal).filter(
                        Soal.sub_materi_id.in_(semua_sub_ids_lain),
                        Soal.kategori == KategoriSoalEnum.penguatan,
                        Soal.indikator == ind,
                        Soal.tier != 2,
                        ~Soal.id.in_(ids_sudah),
                    ).limit(n).all()]
                    ids_sudah.update(ekstra_ids)
                    jumlah_soal += n

    # Cek sesi aktif (belum selesai)
    sesi_aktif = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.siswa_id == current_user.id,
            PenguatanSession.materi_id == materi_id,
            PenguatanSession.selesai == False,
        )
        .first()
    )

    return {
        "perlu_penguatan": perlu_penguatan,
        "penguatan_selesai": penguatan_selesai,
        "sub_materi_lemah": sub_lemah,
        "indikator_lemah": indikator_lemah_detail,
        "semua_l3_indikator_lemah": semua_l3_indikator_lemah,
        "jumlah_soal": jumlah_soal,
        "sesi_aktif_id": sesi_aktif.id if sesi_aktif else None,
        "post_test_bisa_dibuka": not perlu_penguatan or penguatan_selesai,
    }


@router.post("/mulai/{materi_id}")
def mulai_penguatan(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Mulai sesi kuis penguatan."""
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == materi_id,
        )
        .first()
    )
    if not progress or not progress.quiz_selesai:
        raise HTTPException(status_code=403, detail="Selesaikan quiz terlebih dahulu")

    if progress.penguatan_selesai:
        raise HTTPException(status_code=400, detail="Kuis penguatan sudah diselesaikan")

    # Cek sesi aktif
    existing = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.siswa_id == current_user.id,
            PenguatanSession.materi_id == materi_id,
            PenguatanSession.selesai == False,
        )
        .first()
    )
    if existing:
        return {"session_id": existing.id}

    lemah_ids = _analisis_sub_materi_lemah(current_user.id, materi_id, db)
    indikator_lemah = _analisis_indikator_lemah(current_user.id, materi_id, db)

    if not lemah_ids and not indikator_lemah:
        raise HTTPException(status_code=400, detail="Tidak ada sub-materi atau indikator yang perlu penguatan")

    sesi = PenguatanSession(
        siswa_id=current_user.id,
        materi_id=materi_id,
        sub_materi_lemah=lemah_ids,
        indikator_lemah=indikator_lemah,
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
def get_soal_penguatan(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ambil soal untuk sesi kuis penguatan."""
    sesi = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.id == session_id,
            PenguatanSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    sub_ids = sesi.sub_materi_lemah or []
    indikator_ids = sesi.indikator_lemah or []

    # Deteksi kondisi: semua L3 tapi ada indikator lemah
    semua_l3_indikator_lemah = len(sub_ids) == 0 and len(indikator_ids) > 0

    if semua_l3_indikator_lemah:
        # Kondisi: semua L3 tapi indikator lemah
        # Soal = kategori penguatan + indikator lemah + dari SEMUA sub-materi, max 5 per indikator
        import random as _rnd
        semua_sub_ids = [
            r[0] for r in db.query(Soal.sub_materi_id)
            .filter(
                Soal.kategori == KategoriSoalEnum.penguatan,
                Soal.tier != 2,
            ).distinct().all()
            if r[0] is not None
        ]
        soal_list = []
        soal_ids_sudah: set = set()
        for ind in indikator_ids:
            kandidat = (
                db.query(Soal)
                .filter(
                    Soal.sub_materi_id.in_(semua_sub_ids),
                    Soal.kategori == KategoriSoalEnum.penguatan,
                    Soal.indikator == ind,
                    Soal.tier != 2,
                    ~Soal.id.in_(soal_ids_sudah),
                )
                .all()
            )
            _rnd.shuffle(kandidat)
            dipilih = kandidat[:5]
            soal_list.extend(dipilih)
            soal_ids_sudah.update(s.id for s in dipilih)

    elif sub_ids:
        # Kondisi: ada sub-materi L1/L2
        query_base = (
            db.query(Soal)
            .filter(
                Soal.sub_materi_id.in_(sub_ids),
                Soal.kategori == KategoriSoalEnum.penguatan,
                Soal.tier != 2,
            )
        )

        if indikator_ids:
            # Soal dasar dari sub-materi lemah
            soal_dasar = query_base.all()
            soal_ids_sudah = {s.id for s in soal_dasar}

            # Soal ekstra per indikator dari sub-materi LAIN, max 5 per indikator
            semua_sub_ids_lain = [
                r[0] for r in db.query(Soal.sub_materi_id)
                .filter(
                    Soal.kategori == KategoriSoalEnum.penguatan,
                    Soal.tier != 2,
                ).distinct().all()
                if r[0] not in sub_ids
            ]

            soal_ekstra_total = []
            if semua_sub_ids_lain:
                import random as _rnd
                for ind in indikator_ids:
                    ekstra_ind = (
                        db.query(Soal)
                        .filter(
                            Soal.sub_materi_id.in_(semua_sub_ids_lain),
                            Soal.kategori == KategoriSoalEnum.penguatan,
                            Soal.indikator == ind,
                            Soal.tier != 2,
                            ~Soal.id.in_(soal_ids_sudah),
                        )
                        .all()
                    )
                    _rnd.shuffle(ekstra_ind)
                    dipilih = ekstra_ind[:5]
                    soal_ekstra_total.extend(dipilih)
                    soal_ids_sudah.update(s.id for s in dipilih)

            soal_list = soal_dasar + soal_ekstra_total
        else:
            # Tidak ada indikator lemah → hanya soal dasar dari sub-materi lemah
            soal_list = query_base.all()
    else:
        soal_list = []

    if not soal_list:
        raise HTTPException(
            status_code=404,
            detail="Belum ada soal kuis penguatan. Guru perlu menambahkan soal dengan kategori 'Kuis Penguatan'."
        )

    # Acak soal (urutan acak per-user, tapi simpan di session — re-use saat resume)
    # Gunakan urutan dari jawaban yang sudah ada sebagai referensi
    sudah_jawab_ids = {
        j.soal_id
        for j in db.query(JawabanPenguatan)
        .filter(JawabanPenguatan.session_id == session_id)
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
            "sub_materi_id": s.sub_materi_id,
            "sub_materi_judul": sub.judul if sub else None,
            "sudah_dijawab": s.id in sudah_jawab_ids,
            "pilihan": [
                {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                for p in s.pilihan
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
                "pilihan": [
                    {"id": p.id, "teks_pilihan": p.teks_pilihan, "gambar_url": p.gambar_url, "pseudocode_pilihan": p.pseudocode_pilihan}
                    for p in tier2.pilihan
                ],
            } if tier2 else None,
        })
    return hasil


@router.post("/{session_id}/jawab")
def jawab_soal_penguatan(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Submit jawaban satu soal dalam sesi kuis penguatan."""
    sesi = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.id == session_id,
            PenguatanSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    soal = db.query(Soal).filter(Soal.id == data["soal_id"]).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    existing = (
        db.query(JawabanPenguatan)
        .filter(
            JawabanPenguatan.session_id == session_id,
            JawabanPenguatan.soal_id == data["soal_id"],
        )
        .first()
    )
    adalah_benar = _evaluasi_jawaban(soal, data["jawaban_raw"])

    if existing:
        existing.jawaban_raw = data["jawaban_raw"]
        existing.adalah_benar = adalah_benar
    else:
        db.add(JawabanPenguatan(
            session_id=session_id,
            soal_id=data["soal_id"],
            jawaban_raw=data["jawaban_raw"],
            adalah_benar=adalah_benar,
        ))
    db.commit()
    return {"adalah_benar": adalah_benar, "soal_id": data["soal_id"]}


@router.post("/{session_id}/selesai")
def selesaikan_penguatan(
    session_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Selesaikan sesi kuis penguatan dan hitung skor."""
    sesi = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.id == session_id,
            PenguatanSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi or sesi.selesai:
        raise HTTPException(status_code=400, detail="Sesi tidak valid")

    jawaban = (
        db.query(JawabanPenguatan)
        .filter(JawabanPenguatan.session_id == session_id)
        .all()
    )

    # Hanya soal tier 1
    jawaban_tier1 = [
        j for j in jawaban
        if db.query(Soal).filter(Soal.id == j.soal_id, Soal.tier != 2).first()
    ]
    total = len(jawaban_tier1)
    benar = sum(1 for j in jawaban_tier1 if j.adalah_benar)
    skor = int((benar / total) * 100) if total > 0 else 0

    sesi.skor = skor
    sesi.benar = benar
    sesi.total = total
    sesi.selesai = True

    # Update progress — penguatan selesai → post-test bisa dibuka
    progress = (
        db.query(ProgressSiswa)
        .filter(
            ProgressSiswa.siswa_id == current_user.id,
            ProgressSiswa.materi_id == sesi.materi_id,
        )
        .first()
    )
    if progress:
        progress.penguatan_selesai = True
    db.commit()

    # Detail per soal
    detail_soal = []
    for j in jawaban_tier1:
        soal = db.query(Soal).filter(Soal.id == j.soal_id).first()
        if not soal:
            continue
        sub = db.query(SubMateri).filter(SubMateri.id == soal.sub_materi_id).first()
        detail_soal.append({
            "soal_id": soal.id,
            "pertanyaan": _strip_html(soal.pertanyaan),
            "tipe": soal.tipe,
            "indikator": soal.indikator,
            "sub_materi_judul": sub.judul if sub else None,
            "benar": j.adalah_benar,
            "jawaban_siswa": j.jawaban_raw,
        })

    return {
        "skor": skor,
        "benar": benar,
        "total": total,
        "detail_soal": detail_soal,
        "pesan": f"Kuis Penguatan selesai! Skor kamu: {skor}%. Post-test sudah bisa dikerjakan.",
    }


@router.post("/{session_id}/hint", response_model=HintResponse)
def minta_hint_penguatan(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Minta hint LOGI untuk soal dalam sesi kuis penguatan.
    Mekanisme sama dengan quiz adaptif:
    - Cache per-session (AIFeedback) → cache global (HintCache) → generate AI
    - Hint tersedia setelah 1x salah (non-BF) atau langsung saat BF salah
    """
    from routers.quiz import (
        panggil_ai_hint, _sanitasi_input, _ambil_konteks_materi,
        _ambil_soal_tier1, _hash_konten_soal,
        _bersihkan_output_ai,
    )

    soal_id = data.get("soal_id")
    jawaban_siswa = data.get("jawaban_siswa", "")

    sesi = (
        db.query(PenguatanSession)
        .filter(
            PenguatanSession.id == session_id,
            PenguatanSession.siswa_id == current_user.id,
        )
        .first()
    )
    if not sesi:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")

    soal = db.query(Soal).filter(Soal.id == soal_id).first()
    if not soal:
        raise HTTPException(status_code=404, detail="Soal tidak ditemukan")

    # Cek jumlah percobaan — hint tersedia setelah 1x salah
    percobaan = (
        db.query(JawabanPenguatan)
        .filter(
            JawabanPenguatan.session_id == session_id,
            JawabanPenguatan.soal_id == soal_id,
        )
        .all()
    )
    if len(percobaan) < 1:
        raise HTTPException(status_code=400, detail="Jawab soal terlebih dahulu sebelum meminta hint")

    # ── Layer 1: Cache per-session ────────────────────────────────────────────
    # Cek di HintCache langsung — tidak perlu AIFeedback karena session_id FK constraint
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

    # ── Layer 2: Generate dari AI ─────────────────────────────────────────────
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
    # Simpan ke HintCache global agar user lain juga dapat hint tanpa panggil AI lagi
    db.add(HintCache(
        soal_id=soal_id, konten_hash=konten_hash,
        hint=hasil["hint"], refleksi=hasil.get("refleksi"),
    ))
    db.commit()
    return HintResponse(hint=hasil["hint"], soal_id=soal_id, refleksi=hasil.get("refleksi"))


@router.post("/{session_id}/logi-tanya")
def logi_tanya_penguatan(
    session_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Tanya lanjutan ke LOGI (1x) dalam sesi kuis penguatan."""
    from routers.quiz import (
        _sanitasi_input, _bangun_kunci_jawaban, _bangun_konteks_soal,
        _buat_ai_client, _chat_completion, _bersihkan_output_ai,
        _hash_konten_soal, _logi_tanya_dengan_cache,
    )
    from sqlalchemy.orm.attributes import flag_modified
    from datetime import datetime

    soal_id = data.get("soal_id")
    pertanyaan_siswa = _sanitasi_input(data.get("pertanyaan", ""), max_len=400)

    if not pertanyaan_siswa:
        raise HTTPException(status_code=400, detail="Pertanyaan tidak boleh kosong")

    sesi = (
        db.query(PenguatanSession)
        .filter(PenguatanSession.id == session_id, PenguatanSession.siswa_id == current_user.id)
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

    # Ambil hint awal dari HintCache sebagai konteks
    konten_hash = _hash_konten_soal(soal)
    cache = db.query(HintCache).filter(HintCache.soal_id == soal_id, HintCache.konten_hash == konten_hash).first()
    hint_awal = cache.hint if cache else ""

    # Generate atau ambil dari cache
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
