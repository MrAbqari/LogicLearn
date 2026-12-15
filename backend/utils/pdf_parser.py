import io
import httpx
from pypdf import PdfReader

MAX_CHARS = 6000  # ~1500 token — cukup untuk konteks hint, tidak terlalu mahal

def extract_text_from_pdf_url(url: str) -> str | None:
    """
    Download PDF dari URL (Cloudinary) lalu extract semua teksnya.
    Return string teks, atau None kalau gagal / PDF tidak punya teks (scan/gambar).
    """
    try:
        # Download PDF bytes
        response = httpx.get(url, timeout=15, follow_redirects=True)
        response.raise_for_status()

        pdf_bytes = response.content
        return extract_text_from_pdf_bytes(pdf_bytes)

    except Exception as e:
        print(f"[pdf_parser] Gagal download PDF dari {url}: {e}")
        return None

def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str | None:
    """
    Extract teks dari raw bytes PDF.
    """
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        halaman_teks = []

        for page in reader.pages:
            teks = page.extract_text()
            if teks and teks.strip():
                halaman_teks.append(teks.strip())

        if not halaman_teks:
            # PDF berupa scan / hanya gambar, tidak ada teks yang bisa diekstrak
            return None

        teks_gabung = "\n\n".join(halaman_teks)

        # Potong jika terlalu panjang agar tidak boros token
        if len(teks_gabung) > MAX_CHARS:
            teks_gabung = teks_gabung[:MAX_CHARS] + "\n\n[... konten terpotong ...]"

        return teks_gabung

    except Exception as e:
        print(f"[pdf_parser] Gagal extract teks PDF: {e}")
        return None
