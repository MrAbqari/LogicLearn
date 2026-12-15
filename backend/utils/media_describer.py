"""
Utility untuk menghasilkan deskripsi teks dari gambar dan PDF menggunakan Gemini Flash.
Hasil disimpan di tabel media_cache dengan hash URL sebagai key.
- URL Cloudinary unik per konten → hash URL = cache key yang aman
- Jika gambar/PDF diganti di Cloudinary, URL baru → cache miss → generate ulang
"""
import hashlib, os, re
from sqlalchemy.orm import Session


def _hash_url(url: str) -> str:
    """SHA-256 hash dari URL — unik per file di Cloudinary."""
    return hashlib.sha256(url.strip().encode("utf-8")).hexdigest()


def _buat_gemini_client():
    """
    Buat client Gemini menggunakan OpenAI-compatible endpoint.
    Gemini 2.0 Flash Lite — model paling hemat yang support vision.
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key in ("isi-nanti", ""):
        return None, None
    try:
        import openai
        client = openai.OpenAI(
            api_key=api_key,
            base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        )
        return client, "gemini-2.0-flash-lite"
    except Exception:
        return None, None


def deskripsikan_gambar(url: str, keterangan: str | None, db: Session) -> str | None:
    """
    Hasilkan deskripsi teks dari URL gambar.
    Cek cache dulu — kalau sudah ada, langsung return tanpa panggil AI.
    Keterangan dari guru (caption) ikut disertakan dalam prompt jika ada.
    """
    from models.models import MediaCache

    url_hash = _hash_url(url)

    # Cek cache
    cached = db.query(MediaCache).filter(MediaCache.url_hash == url_hash).first()
    if cached:
        return cached.deskripsi

    client, model = _buat_gemini_client()
    if not client:
        return None  # Gemini tidak tersedia — caller memakai fallback keterangan

    prompt_tambahan = ""
    if keterangan:
        prompt_tambahan = f"\nCatatan dari guru untuk gambar ini: {keterangan}"

    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image_url",
                            "image_url": {"url": url},
                        },
                        {
                            "type": "text",
                            "text": (
                                "Deskripsikan gambar ini dalam Bahasa Indonesia dengan singkat dan jelas "
                                "(maksimal 150 kata). Fokus pada konten yang relevan untuk konteks belajar. "
                                "Jika ada teks dalam gambar, sertakan teksnya."
                                + prompt_tambahan
                            ),
                        },
                    ],
                }
            ],
            max_tokens=250,
        )
        deskripsi = (response.choices[0].message.content or "").strip()
        if not deskripsi:
            return None  # respons kosong — jangan di-cache agar bisa dicoba ulang

        # Simpan ke cache — tangani race: request lain bisa saja sudah menyisipkan
        from sqlalchemy.exc import IntegrityError
        try:
            db.add(MediaCache(url_hash=url_hash, url=url, tipe="image", deskripsi=deskripsi))
            db.commit()
        except IntegrityError:
            # Request paralel menang duluan — pakai hasilnya, buang transaksi gagal
            db.rollback()
            cached = db.query(MediaCache).filter(MediaCache.url_hash == url_hash).first()
            if cached:
                return cached.deskripsi
        return deskripsi
    except Exception:
        # Pastikan session bersih agar operasi DB berikutnya di request ini tidak ikut gagal
        db.rollback()
        return None


def deskripsikan_pdf_dari_teks(teks_ekstrak: str, judul: str | None = None) -> str:
    """
    PDF sudah di-ekstrak teksnya saat upload — tidak perlu panggil Gemini lagi.
    Fungsi ini hanya membersihkan dan memotong teks agar tidak boros token.
    """
    if not teks_ekstrak:
        return ""
    # Bersihkan karakter aneh
    bersih = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', ' ', teks_ekstrak)
    bersih = re.sub(r'\s+', ' ', bersih).strip()
    prefix = f"[Dari PDF: {judul}]\n" if judul else "[Dari PDF]\n"
    MAX = 3000
    if len(bersih) > MAX:
        bersih = bersih[:MAX] + "\n[... teks terpotong ...]"
    return prefix + bersih


def ambil_deskripsi_atau_fallback(url: str, keterangan: str | None, db: Session) -> str:
    """
    Untuk gambar di soal atau materi — cek cache dulu, baru generate jika perlu.
    Jika Gemini tidak tersedia, gunakan keterangan guru sebagai fallback.
    """
    if not url:
        return keterangan or ""

    deskripsi = deskripsikan_gambar(url, keterangan, db)  # None jika Gemini gagal/absen
    if deskripsi:
        return deskripsi
    if keterangan:
        return f"[Gambar dengan keterangan: {keterangan}]"
    return "[Gambar tersedia — tidak ada deskripsi]"
