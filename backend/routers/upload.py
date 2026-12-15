from fastapi import APIRouter, UploadFile, File, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from utils.auth import require_guru, get_current_user
from utils.cloudinary import upload_file, upload_video, delete_file
from utils.docx_parser import parse_docx
import uuid

router = APIRouter(prefix="/upload", tags=["Upload"])

ALLOWED_IMAGE = {"image/jpeg", "image/png", "image/gif", "image/webp"}
ALLOWED_VIDEO = {"video/mp4", "video/webm", "video/ogg"}
ALLOWED_PDF = {"application/pdf"}
ALLOWED_DOCX = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
}

@router.post("/gambar")
async def upload_gambar(
    file: UploadFile = File(...), current_user=Depends(require_guru)
):
    if file.content_type not in ALLOWED_IMAGE:
        raise HTTPException(
            status_code=400, detail="File harus berupa gambar (jpg, png, gif, webp)"
        )
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:  # 10MB
        raise HTTPException(status_code=400, detail="Ukuran gambar maksimal 10MB")
    filename = f"gambar_{uuid.uuid4().hex}"
    result = upload_file(contents, filename, folder="lms/gambar")
    return result

@router.post("/video")
async def upload_video_file(
    file: UploadFile = File(...), current_user=Depends(require_guru)
):
    if file.content_type not in ALLOWED_VIDEO:
        raise HTTPException(
            status_code=400, detail="File harus berupa video (mp4, webm, ogg)"
        )
    contents = await file.read()
    if len(contents) > 200 * 1024 * 1024:  # 200MB
        raise HTTPException(status_code=400, detail="Ukuran video maksimal 200MB")
    filename = f"video_{uuid.uuid4().hex}"
    result = upload_video(contents, filename)
    return result

@router.post("/pdf")
async def upload_pdf(file: UploadFile = File(...), current_user=Depends(require_guru)):
    if file.content_type not in ALLOWED_PDF:
        raise HTTPException(status_code=400, detail="File harus berupa PDF")
    contents = await file.read()
    if len(contents) > 50 * 1024 * 1024:  # 50MB
        raise HTTPException(status_code=400, detail="Ukuran PDF maksimal 50MB")
    filename = f"pdf_{uuid.uuid4().hex}"
    result = upload_file(contents, filename, folder="lms/pdf")
    return result

@router.post("/docx")
async def upload_docx(file: UploadFile = File(...), current_user=Depends(require_guru)):
    if file.content_type not in ALLOWED_DOCX:
        raise HTTPException(status_code=400, detail="File harus berupa .docx")
    contents = await file.read()

    bloks = parse_docx(contents)
    result_bloks = []
    for blok in bloks:
        if blok["tipe"] == "gambar" and blok.get("konten", "").startswith("data:"):
            import base64, re

            match = re.match(r"data:(.+);base64,(.+)", blok["konten"])
            if match:
                content_type, b64data = match.groups()
                img_bytes = base64.b64decode(b64data)
                filename = f"docx_img_{uuid.uuid4().hex}"
                uploaded = upload_file(img_bytes, filename, folder="lms/gambar")
                result_bloks.append(
                    {
                        "tipe": "gambar",
                        "url": uploaded["url"],
                        "public_id": uploaded["public_id"],
                    }
                )
        else:
            result_bloks.append(blok)

    return {"bloks": result_bloks}

@router.delete("/file")
async def hapus_file(
    public_id: str, resource_type: str = "image", current_user=Depends(require_guru)
):
    delete_file(public_id, resource_type)
    return {"message": "File berhasil dihapus"}

@router.post("/image")
async def upload_image_siswa(
    file: UploadFile = File(...), current_user=Depends(get_current_user)
):
    """
    Upload gambar oleh user yang login (termasuk siswa) — dipakai untuk
    jawaban flowchart LKPD dan sejenisnya.
    """
    if file.content_type not in ALLOWED_IMAGE:
        raise HTTPException(
            status_code=400, detail="File harus berupa gambar (jpg, png, gif, webp)"
        )
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:  # 10MB
        raise HTTPException(status_code=400, detail="Ukuran gambar maksimal 10MB")
    filename = f"jawaban_{current_user.id}_{uuid.uuid4().hex}"
    result = upload_file(contents, filename, folder="lms/jawaban")
    return result

@router.post("/deskripsikan-gambar")
def deskripsikan_gambar_endpoint(
    data: dict,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru)
):
    """
    Trigger deskripsi gambar menggunakan Gemini Flash.
    Guru bisa memanggil ini setelah upload gambar agar LOGI punya konteks.
    Hasil disimpan ke media_cache (cache global berdasarkan hash URL).
    Catatan: sync def — panggilan Gemini blocking dijalankan di threadpool,
    bukan di event loop.
    """
    from utils.media_describer import deskripsikan_gambar, _hash_url
    from models.models import MediaCache

    url = data.get("url", "").strip()
    keterangan = data.get("keterangan", "").strip() or None

    if not url:
        raise HTTPException(status_code=400, detail="URL gambar diperlukan")

    sudah_cache = (
        db.query(MediaCache).filter(MediaCache.url_hash == _hash_url(url)).first()
        is not None
    )
    deskripsi = deskripsikan_gambar(url, keterangan, db)
    if deskripsi is None:
        return {
            "url": url,
            "deskripsi": None,
            "berhasil": False,
            "pesan": "Gemini API tidak tersedia atau gagal — pastikan GEMINI_API_KEY sudah diisi",
        }
    tersimpan = sudah_cache or (
        db.query(MediaCache).filter(MediaCache.url_hash == _hash_url(url)).first()
        is not None
    )
    return {
        "url": url,
        "deskripsi": deskripsi,
        "berhasil": True,
        "pesan": "Deskripsi berhasil dibuat dan disimpan ke cache" if tersimpan
                 else "Deskripsi berhasil dibuat",
    }


@router.get("/cek-cache-media")
def cek_cache_media(
    url: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru)
):
    """Cek apakah gambar sudah punya deskripsi di cache."""
    from models.models import MediaCache
    from utils.media_describer import _hash_url

    url_hash = _hash_url(url)
    cached = db.query(MediaCache).filter(MediaCache.url_hash == url_hash).first()
    if cached:
        return {"ada_cache": True, "deskripsi": cached.deskripsi, "dibuat": str(cached.dibuat_at)}
    return {"ada_cache": False, "deskripsi": None}
