"""
Helper evaluasi jawaban soal menjodohkan.

Format jawaban_raw (JSON array):
  Text-based  : [{"kiri": "...", "kanan": "..."}, ...]
  Index-based : [{"idx_kiri": 0, "idx_kanan": 1, "kanan": "..."}, ...]
  (Index-based dipakai saat soal hanya bergambar tanpa teks)
"""
import json as _json
import re as _re


def _strip_html(teks: str) -> str:
    if not teks:
        return ""
    return _re.sub(r'<[^>]+>', ' ', teks).strip()


def evaluasi_jodoh(soal, jawaban_raw: str) -> bool:
    """
    Evaluasi jawaban soal menjodohkan.
    - Text-based : cocokkan kolom_kiri → kolom_kanan
    - Index-based: siswa pilih idx_kiri pasangkan ke idx_kanan
                   Benar jika idx_kiri == idx_kanan (pasangan urutan asli)
    """
    try:
        jawaban_list = _json.loads(jawaban_raw)
    except Exception:
        return False

    if not jawaban_list:
        return False

    pasangan_soal = soal.pasangan_jodoh

    # Deteksi apakah text-based atau index-based
    item0 = jawaban_list[0]
    menggunakan_idx = "idx_kiri" in item0

    if not menggunakan_idx:
        # Text-based matching — strip HTML karena kolom bisa berisi HTML dari InlineEditor
        pasangan_benar = {
            _strip_html(p.kolom_kiri): _strip_html(p.kolom_kanan)
            for p in pasangan_soal
            if p.kolom_kiri
        }
        if not pasangan_benar:
            menggunakan_idx = True
        else:
            return all(
                pasangan_benar.get(_strip_html(item.get("kiri", ""))) == _strip_html(item.get("kanan", ""))
                for item in jawaban_list
            )

    if menggunakan_idx:
        # Index-based: idx_kiri ke-i harus berpasangan dengan pasangan_soal ke-i
        # (urutan asli = pasangan yang benar)
        def _benar(item):
            idx_kiri = item.get("idx_kiri")
            idx_kanan = item.get("idx_kanan")

            if idx_kiri is None:
                return False

            # Jika idx_kanan tersedia: benar saat idx_kiri == idx_kanan
            if idx_kanan is not None:
                return idx_kiri == idx_kanan

            # Fallback: cocokkan dengan teks kanan
            if 0 <= idx_kiri < len(pasangan_soal):
                kanan_benar = pasangan_soal[idx_kiri].kolom_kanan
                return kanan_benar == item.get("kanan")

            return False

        return all(_benar(item) for item in jawaban_list)

    return False
