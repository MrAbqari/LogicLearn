from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models.models import Materi, SubMateri, KontenBlok, ProgressSiswa, MediaFile
from models.models import Lkpd, BlokirLkpd
from utils.cloudinary import delete_file as cloudinary_delete
from schemas.schemas import (
    MateriCreate,
    MateriUpdate,
    MateriResponse,
    MateriListResponse,
    SubMateriCreate,
)
from utils.auth import get_current_user, require_guru
from typing import List, Optional

router = APIRouter(prefix="/materi", tags=["Materi"])

@router.get("/", response_model=List[MateriListResponse])
def get_all_materi(
    db: Session = Depends(get_db), current_user=Depends(get_current_user)
):
    return db.query(Materi).order_by(Materi.urutan).all()

@router.put("/{materi_id}/terkunci")
def set_materi_terkunci(
    materi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Kunci / buka kunci akses siswa ke materi ini. Body: {"terkunci": bool}"""
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    terkunci = bool(data.get("terkunci", False))
    materi.terkunci = terkunci
    db.commit()
    db.refresh(materi)
    return {"id": materi.id, "terkunci": materi.terkunci}

@router.put("/sub/{sub_id}/terkunci")
def set_sub_terkunci(
    sub_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Kunci / buka kunci akses siswa ke sub-materi ini. Body: {"terkunci": bool}"""
    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")
    terkunci = bool(data.get("terkunci", False))
    sub.terkunci = terkunci
    db.commit()
    db.refresh(sub)
    return {"id": sub.id, "terkunci": sub.terkunci}


@router.put("/sub/{sub_id}/tersedia-mulai")
def set_sub_tersedia_mulai(
    sub_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Set jadwal buka otomatis sub-materi. Body: {"tersedia_mulai": "ISO8601 | null"}"""
    from datetime import datetime, timezone
    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")
    raw = data.get("tersedia_mulai")
    sub.tersedia_mulai = datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else None
    db.commit()
    return {"id": sub.id, "tersedia_mulai": sub.tersedia_mulai.isoformat() if sub.tersedia_mulai else None}


@router.put("/{materi_id}/tersedia-mulai")
def set_materi_tersedia_mulai(
    materi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Set jadwal buka otomatis materi. Body: {"tersedia_mulai": "ISO8601 | null"}"""
    from datetime import datetime, timezone
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    raw = data.get("tersedia_mulai")
    materi.tersedia_mulai = datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else None
    db.commit()
    return {"id": materi.id, "tersedia_mulai": materi.tersedia_mulai.isoformat() if materi.tersedia_mulai else None}

@router.get("/{materi_id}", response_model=MateriResponse)
def get_materi(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    return materi

@router.post("/", response_model=MateriListResponse)
def create_materi(
    data: MateriCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    materi = Materi(**data.model_dump())
    db.add(materi)
    db.commit()
    db.refresh(materi)
    return materi

@router.put("/{materi_id}", response_model=MateriListResponse)
def update_materi(
    materi_id: int,
    data: MateriUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(materi, key, value)
    db.commit()
    db.refresh(materi)
    return materi

@router.delete("/{materi_id}")
def delete_materi(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru)
):
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")

    # Hapus soal dulu (beserta semua dependensinya), baru media, baru materi
    sub_list = db.query(SubMateri).filter(SubMateri.materi_id == materi_id).all()
    for sub in sub_list:
        _hapus_soal_sub(sub.id, db)
        _hapus_media_sub(sub.id, db)

    db.delete(materi)
    db.commit()
    return {"message": "Materi berhasil dihapus"}

@router.post("/{materi_id}/sub")
def create_sub_materi(
    materi_id: int,
    data: SubMateriCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    materi = db.query(Materi).filter(Materi.id == materi_id).first()
    if not materi:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan")
    sub = SubMateri(materi_id=materi_id, **data.model_dump())
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub

@router.put("/sub/{sub_id}")
def update_sub_materi(
    sub_id: int,
    data: SubMateriCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(sub, key, value)
    db.commit()
    db.refresh(sub)
    return sub

@router.delete("/sub/{sub_id}")
def delete_sub_materi(
    sub_id: int, db: Session = Depends(get_db), current_user=Depends(require_guru)
):
    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")

    # Urutan wajib: soal dulu (beserta semua dependensinya), baru media, baru sub
    _hapus_soal_sub(sub_id, db)
    _hapus_media_sub(sub_id, db)
    db.delete(sub)
    db.commit()
    return {"message": "Sub materi berhasil dihapus"}

def _hapus_media_sub(sub_id: int, db: Session):
    import re
    from utils.cloudinary import delete_file as cloudinary_delete

    cloudinary_pattern = r'https://res\.cloudinary\.com/[^"\'>\s]+'

    media_files = db.query(MediaFile).filter(
        MediaFile.sub_materi_id == sub_id
    ).all()
    for media in media_files:
        try:
            resource_type = "video" if media.tipe == "video" else "image" if media.tipe in ["image", "pdf"] else "raw"
            cloudinary_delete(media.public_id, resource_type)
        except Exception as e:
            print(f"Gagal hapus media {media.public_id}: {e}")
        db.delete(media)

    bloks = db.query(KontenBlok).filter(
        KontenBlok.sub_materi_id == sub_id
    ).all()
    for blok in bloks:
        if blok.url and "cloudinary.com" in blok.url:
            try:
                parts = blok.url.split("/upload/")
                if len(parts) == 2:
                    path = re.sub(r'^v\d+/', '', parts[1])
                    public_id = path.rsplit(".", 1)[0]
                    resource_type = "video" if blok.tipe == "video" else "image"
                    cloudinary_delete(public_id, resource_type)
            except Exception as e:
                print(f"Gagal hapus blok url {blok.url}: {e}")

        if blok.konten:
            urls = re.findall(cloudinary_pattern, blok.konten)
            for url in urls:
                try:
                    parts = url.split("/upload/")
                    if len(parts) == 2:
                        path = re.sub(r'^v\d+/', '', parts[1])
                        public_id = path.rsplit(".", 1)[0]
                        cloudinary_delete(public_id)
                except Exception as e:
                    print(f"Gagal hapus inline url {url}: {e}")

    # Jangan commit di sini — biarkan caller yang commit setelah semua operasi selesai

def _hapus_soal_sub(sub_id: int, db: Session):
    """
    Hapus semua soal yang terkait sub_materi_id ini beserta seluruh dependensinya.
    Semua operasi pakai bulk DELETE eksplisit + synchronize_session=False
    agar tidak bergantung pada cascade ORM (yang tidak berjalan di bulk delete).
    Tidak memanggil commit — biarkan caller yang commit.
    """
    from models.models import (
        Soal, HintCache, AIFeedback,
        JawabanSiswa, JawabanPrePost, JawabanRemedial, JawabanPenguatan,
        PilihanJawaban, JawabanIsian, JawabanBF, PasanganJodoh, LangkahDragDrop,
    )

    soal_list = db.query(Soal).filter(Soal.sub_materi_id == sub_id).all()
    if not soal_list:
        return

    soal_ids = [s.id for s in soal_list]

    # Layer 1 — tabel yang FK ke soal, tidak ada cascade ORM
    db.query(HintCache).filter(HintCache.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(AIFeedback).filter(AIFeedback.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanSiswa).filter(JawabanSiswa.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanPrePost).filter(JawabanPrePost.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanRemedial).filter(JawabanRemedial.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanPenguatan).filter(JawabanPenguatan.soal_id.in_(soal_ids)).delete(synchronize_session=False)

    # Layer 2 — child tables soal (pilihan, jawaban, pasangan, langkah)
    # Cascade ORM hanya jalan saat db.delete() per-objek, bukan bulk.
    # Hapus eksplisit agar aman.
    db.query(PilihanJawaban).filter(PilihanJawaban.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanIsian).filter(JawabanIsian.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(JawabanBF).filter(JawabanBF.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(PasanganJodoh).filter(PasanganJodoh.soal_id.in_(soal_ids)).delete(synchronize_session=False)
    db.query(LangkahDragDrop).filter(LangkahDragDrop.soal_id.in_(soal_ids)).delete(synchronize_session=False)

    db.flush()  # kirim semua DELETE di atas ke DB dalam transaksi yang sama

    # Layer 3 — hapus soal itu sendiri
    db.query(Soal).filter(Soal.sub_materi_id == sub_id).delete(synchronize_session=False)
    db.flush()

@router.post("/sub/{sub_id}/konten")
def tambah_konten_blok(
    sub_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")
    blok = KontenBlok(
        sub_materi_id=sub_id,
        tipe=data.get("tipe"),
        konten=data.get("konten"),
        url=data.get("url"),
        public_id=data.get("public_id"),
        urutan=data.get("urutan", 0),
    )
    db.add(blok)
    db.commit()
    db.refresh(blok)
    return blok

@router.post("/sub/{sub_id}/konten/bulk")
def tambah_konten_bulk(
    sub_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    import re, base64, uuid
    from utils.cloudinary import upload_file as cloudinary_upload
    from utils.cloudinary import delete_file as cloudinary_delete
    from utils.pdf_parser import extract_text_from_pdf_url

    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub materi tidak ditemukan")

    if data.get("replace", False):
        old_media = db.query(MediaFile).filter(MediaFile.sub_materi_id == sub_id).all()
        old_public_ids = {m.public_id for m in old_media}

        old_bloks = (
            db.query(KontenBlok).filter(KontenBlok.sub_materi_id == sub_id).all()
        )
        cloudinary_pattern = r'https://res\.cloudinary\.com/[^"\'>\s]+'
        old_urls_in_html = set()
        for blok in old_bloks:
            if blok.konten:
                found = re.findall(cloudinary_pattern, blok.konten)
                old_urls_in_html.update(found)

        db.query(KontenBlok).filter(KontenBlok.sub_materi_id == sub_id).delete()
        for m in old_media:
            db.delete(m)

        new_bloks_data = data.get("bloks", [])
        new_urls = set()
        for blok in new_bloks_data:
            if blok.get("url"):
                new_urls.add(blok["url"])
            if blok.get("konten"):
                found = re.findall(cloudinary_pattern, blok["konten"])
                new_urls.update(found)

        for old_url in old_urls_in_html:
            if old_url not in new_urls:
                try:
                    parts = old_url.split("/upload/")
                    if len(parts) == 2:
                        path = parts[1]
                        path = re.sub(r"^v\d+/", "", path)
                        public_id = path.rsplit(".", 1)[0]
                        cloudinary_delete(public_id)
                except:
                    pass

        for pid in old_public_ids:
            try:
                cloudinary_delete(pid)
            except:
                pass

    # Proses blok baru
    bloks = data.get("bloks", [])
    for i, blok in enumerate(bloks):
        url = blok.get("url")
        public_id = blok.get("public_id")
        konten = blok.get("konten")

        if blok.get("tipe") == "gambar" and konten and konten.startswith("data:"):
            try:
                match = re.match(r"data:(.+);base64,(.+)", konten)
                if match:
                    ct, b64data = match.groups()
                    img_bytes = base64.b64decode(b64data)
                    filename = f"materi_{uuid.uuid4().hex}"
                    result = cloudinary_upload(img_bytes, filename, folder="lms/gambar")
                    url = result["url"]
                    public_id = result["public_id"]
                    konten = None
                    db.add(
                        MediaFile(
                            public_id=public_id,
                            url=url,
                            tipe="image",
                            sub_materi_id=sub_id,
                        )
                    )
            except Exception as e:
                print(f"Gagal upload gambar blok: {e}")

        elif blok.get("tipe") == "teks" and konten:
            import re as re2

            base64_images = re2.findall(r'src="(data:image/[^"]+)"', konten)
            for b64_img in base64_images:
                try:
                    match = re.match(r"data:(.+);base64,(.+)", b64_img)
                    if match:
                        ct, b64data = match.groups()
                        img_bytes = base64.b64decode(b64data)
                        filename = f"materi_inline_{uuid.uuid4().hex}"
                        result = cloudinary_upload(
                            img_bytes, filename, folder="lms/gambar"
                        )
                        konten = konten.replace(b64_img, result["url"])
                        db.add(
                            MediaFile(
                                public_id=result["public_id"],
                                url=result["url"],
                                tipe="image",
                                sub_materi_id=sub_id,
                            )
                        )
                except Exception as e:
                    print(f"Gagal upload inline image: {e}")

        elif blok.get("tipe") in ["gambar", "video", "pdf"] and url and public_id:
            existing = (
                db.query(MediaFile).filter(MediaFile.public_id == public_id).first()
            )
            if not existing:
                db.add(
                    MediaFile(
                        public_id=public_id,
                        url=url,
                        tipe=(
                            "image"
                            if blok.get("tipe") == "gambar"
                            else blok.get("tipe")
                        ),
                        sub_materi_id=sub_id,
                    )
                )

        teks_ekstrak = None
        if blok.get("tipe") == "pdf" and url:
            try:
                teks_ekstrak = extract_text_from_pdf_url(url)
            except Exception as e:
                print(f"[materi] Gagal extract PDF: {e}")

        keterangan_blok = blok.get("keterangan", None) or None

        db.add(
            KontenBlok(
                sub_materi_id=sub_id,
                tipe=blok.get("tipe"),
                konten=konten,
                url=url,
                public_id=public_id,
                teks_ekstrak=teks_ekstrak,
                keterangan=keterangan_blok,
                urutan=i,
            )
        )

    db.commit()

    # Trigger deskripsi gambar di background setelah commit
    # Hanya untuk blok gambar yang sudah punya URL (sudah di-upload)
    for blok in bloks:
        if blok.get("tipe") == "gambar" and blok.get("url"):
            try:
                from utils.media_describer import deskripsikan_gambar
                keterangan = blok.get("keterangan") or None
                deskripsikan_gambar(blok["url"], keterangan, db)
            except Exception as e:
                print(f"[materi] Gagal generate deskripsi gambar: {e}")

    # Invalidasi cache konteks materi AI — agar LOGI membaca konten terbaru
    try:
        from models.models import MateriKonteksCache
        db.query(MateriKonteksCache).filter(
            MateriKonteksCache.sub_materi_id == sub_id
        ).delete()
        db.commit()
    except Exception:
        pass

    return {"message": f"{len(bloks)} blok berhasil disimpan"}

@router.delete("/konten/{blok_id}")
def hapus_konten_blok(
    blok_id: int, db: Session = Depends(get_db), current_user=Depends(require_guru)
):
    blok = db.query(KontenBlok).filter(KontenBlok.id == blok_id).first()
    if not blok:
        raise HTTPException(status_code=404, detail="Blok tidak ditemukan")
    db.delete(blok)
    db.commit()
    return {"message": "Blok berhasil dihapus"}

@router.get("/{materi_id}/progress")
def get_progress(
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
    if not progress:
        return {
            "materi_id": materi_id,
            "pre_test_selesai": False,
            "materi_selesai": False,
            "quiz_selesai": False,
            "post_test_selesai": False,
        }
    return progress

@router.post("/sub/{sub_id}/selesai")
def tandai_sub_selesai(
    sub_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Siswa menandai sub-materi sudah selesai dibaca."""
    from models.models import ProgressSubMateri, ProgressSiswa

    sub = db.query(SubMateri).filter(SubMateri.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Sub-materi tidak ditemukan")

    existing = (
        db.query(ProgressSubMateri)
        .filter(
            ProgressSubMateri.siswa_id == current_user.id,
            ProgressSubMateri.sub_materi_id == sub_id,
        )
        .first()
    )
    if existing:
        existing.selesai = True
    else:
        db.add(ProgressSubMateri(
            siswa_id=current_user.id,
            sub_materi_id=sub_id,
            selesai=True,
        ))

    # Cek apakah semua sub-materi di materi ini sudah selesai
    semua_sub = db.query(SubMateri).filter(SubMateri.materi_id == sub.materi_id).all()
    sub_selesai_ids = {
        p.sub_materi_id
        for p in db.query(ProgressSubMateri).filter(
            ProgressSubMateri.siswa_id == current_user.id,
            ProgressSubMateri.selesai == True,
        ).all()
    }
    semua_selesai = all(s.id in sub_selesai_ids or s.id == sub_id for s in semua_sub)

    if semua_selesai:
        progress = (
            db.query(ProgressSiswa)
            .filter(
                ProgressSiswa.siswa_id == current_user.id,
                ProgressSiswa.materi_id == sub.materi_id,
            )
            .first()
        )
        if not progress:
            progress = ProgressSiswa(siswa_id=current_user.id, materi_id=sub.materi_id)
            db.add(progress)
        progress.materi_selesai = True

    db.commit()
    return {"selesai": True, "materi_selesai": semua_selesai}


@router.get("/sub/{sub_id}/status-baca")
def status_baca_sub(
    sub_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    from models.models import ProgressSubMateri
    p = db.query(ProgressSubMateri).filter(
        ProgressSubMateri.siswa_id == current_user.id,
        ProgressSubMateri.sub_materi_id == sub_id,
    ).first()
    return {"sudah_baca": p.selesai if p else False}


@router.get("/{materi_id}/progress-sub")
def progress_semua_sub(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Kembalikan progress semua sub-materi dalam satu materi sekaligus.
    Lebih efisien dari N+1 request terpisah per sub-materi.
    Format: {sub_id: {sudah_baca: bool, quiz_selesai: bool, quiz_level_akhir: int|null}}
    """
    from models.models import ProgressSubMateri, SubMateri

    sub_list = db.query(SubMateri).filter(SubMateri.materi_id == materi_id).all()
    sub_ids = [s.id for s in sub_list]

    progress_list = db.query(ProgressSubMateri).filter(
        ProgressSubMateri.siswa_id == current_user.id,
        ProgressSubMateri.sub_materi_id.in_(sub_ids),
    ).all()

    prog_map = {p.sub_materi_id: p for p in progress_list}
    hasil = {}
    for sid in sub_ids:
        p = prog_map.get(sid)
        hasil[sid] = {
            "sudah_baca": p.selesai if p else False,
            "quiz_selesai": p.quiz_selesai if p else False,
            "quiz_level_akhir": p.quiz_level_akhir if p else None,
        }
    return hasil


@router.post("/konten/{blok_id}/ekstrak-pdf")
def ekstrak_ulang_pdf(
    blok_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Re-extract teks dari PDF yang sudah ada (untuk PDF yang diupload
    sebelum fitur teks_ekstrak ditambahkan).
    """
    from utils.pdf_parser import extract_text_from_pdf_url

    blok = db.query(KontenBlok).filter(KontenBlok.id == blok_id).first()
    if not blok:
        raise HTTPException(status_code=404, detail="Blok tidak ditemukan")
    if blok.tipe != "pdf":
        raise HTTPException(status_code=400, detail="Blok bukan bertipe PDF")
    if not blok.url:
        raise HTTPException(status_code=400, detail="Blok tidak memiliki URL")

    teks = extract_text_from_pdf_url(blok.url)
    blok.teks_ekstrak = teks
    db.commit()

    if teks:
        return {"message": "Berhasil mengekstrak teks PDF", "panjang_teks": len(teks)}
    else:
        return {"message": "PDF tidak mengandung teks yang bisa diekstrak (kemungkinan PDF hasil scan/gambar)", "panjang_teks": 0}

@router.delete("/konten/{blok_id}/file")
def hapus_file_blok(
    blok_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru)
):
    import re
    from utils.cloudinary import delete_file as cloudinary_delete

    blok = db.query(KontenBlok).filter(KontenBlok.id == blok_id).first()
    if not blok:
        raise HTTPException(status_code=404, detail="Blok tidak ditemukan")

    if blok.public_id:
        try:
            resource_type = "video" if blok.tipe == "video" else "image"
            cloudinary_delete(blok.public_id, resource_type)
        except: pass

    elif blok.url and "cloudinary.com" in blok.url:
        try:
            parts = blok.url.split("/upload/")
            if len(parts) == 2:
                path = re.sub(r'^v\d+/', '', parts[1])
                public_id = path.rsplit(".", 1)[0]
                cloudinary_delete(public_id)
        except: pass

    if blok.public_id:
        media = db.query(MediaFile).filter(
            MediaFile.public_id == blok.public_id
        ).first()
        if media:
            db.delete(media)

    blok.url = None
    blok.public_id = None
    db.commit()

    return {"message": "File berhasil dihapus dari cloud"}

@router.get("/{materi_id}/items")
def get_materi_items(
    materi_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """
    Kembalikan daftar gabungan sub-materi + LKPD dalam satu materi,
    diurutkan berdasarkan urutan_global.
    Format: [{tipe: "sub"|"lkpd", id, judul, urutan_global, ...}]
    """
    from models.models import Lkpd

    subs = db.query(SubMateri).filter(SubMateri.materi_id == materi_id).all()
    lkpds = db.query(Lkpd).filter(Lkpd.materi_id == materi_id).all()

    items = []
    for s in subs:
        items.append({
            "tipe": "sub",
            "id": s.id,
            "judul": s.judul,
            "urutan": s.urutan,
            "urutan_global": s.urutan_global if s.urutan_global is not None else s.urutan * 2,
            "terkunci": bool(s.terkunci),
            "tersedia_mulai": s.tersedia_mulai.isoformat() if s.tersedia_mulai else None,
            "konten_blok_count": len(s.konten_blok) if hasattr(s, 'konten_blok') else 0,
        })
    for l in lkpds:
        try:
            jumlah_blok = db.query(BlokirLkpd).filter(BlokirLkpd.lkpd_id == l.id).count()
        except Exception:
            jumlah_blok = 0
        items.append({
            "tipe": "lkpd",
            "id": l.id,
            "judul": l.judul,
            "urutan": l.urutan,
            "urutan_global": l.urutan_global if l.urutan_global is not None else l.urutan * 2 + 1,
            "jumlah_blok": jumlah_blok,
            "kunci_sub_materi_id": l.kunci_sub_materi_id,
            "terkunci": bool(l.terkunci),
            "tersedia_mulai": l.tersedia_mulai.isoformat() if l.tersedia_mulai else None,
        })

    items.sort(key=lambda x: x["urutan_global"])
    return items


@router.put("/{materi_id}/reorder")
def reorder_items(
    materi_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Simpan urutan baru campuran sub-materi + LKPD.
    Body: {"items": [{"tipe": "sub"|"lkpd", "id": int, "urutan_global": int}]}
    """
    from models.models import Lkpd

    items = data.get("items", [])
    for item in items:
        tipe = item.get("tipe")
        item_id = item.get("id")
        ug = item.get("urutan_global", 0)
        if tipe == "sub":
            sub = db.query(SubMateri).filter(
                SubMateri.id == item_id, SubMateri.materi_id == materi_id
            ).first()
            if sub:
                sub.urutan_global = ug
                sub.urutan = ug  # sinkronisasi urutan lama
        elif tipe == "lkpd":
            lkpd = db.query(Lkpd).filter(
                Lkpd.id == item_id, Lkpd.materi_id == materi_id
            ).first()
            if lkpd:
                lkpd.urutan_global = ug
                lkpd.urutan = ug
    db.commit()
    return {"ok": True}
