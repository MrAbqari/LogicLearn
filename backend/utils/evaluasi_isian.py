"""
Helper evaluasi jawaban isian singkat dengan dukungan:
- Multi-kunci jawaban (dipisahkan dengan "|" di database)
- Toleransi typo berbasis Levenshtein distance
- Normalisasi: strip, lowercase, hapus tanda baca berlebih

Format kunci_jawaban di DB:
  Satu  : "flowline"
  Multi : "garis tanda panah|garis panah|flowline"
"""

import re


def _levenshtein(a: str, b: str) -> int:
    """Hitung Levenshtein distance antara dua string."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    # DP iteratif — hemat memori
    baris = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        baris_baru = [i]
        for j, cb in enumerate(b, 1):
            biaya = 0 if ca == cb else 1
            baris_baru.append(min(
                baris_baru[-1] + 1,        # insert
                baris[j] + 1,              # delete
                baris[j - 1] + biaya,      # replace
            ))
        baris = baris_baru
    return baris[-1]


def _normalisasi(teks: str) -> str:
    """Lowercase, strip, hapus tanda baca di awal/akhir, normalisasi spasi."""
    teks = teks.strip().lower()
    teks = re.sub(r'\s+', ' ', teks)
    # Hapus tanda baca umum di ujung kata
    teks = re.sub(r'^[.,;:!?()\[\]"\']+|[.,;:!?()\[\]"\']+$', '', teks)
    return teks.strip()


def _threshold_typo(panjang: int) -> int:
    """
    Tentukan berapa maksimum perbedaan karakter yang masih diterima.
    Pendek (≤4)  : harus persis (0 kesalahan)
    Sedang (5-7) : toleransi 1 kesalahan
    Panjang (≥8) : toleransi 2 kesalahan
    Sangat panjang (≥14): toleransi 3 kesalahan
    """
    if panjang <= 4:
        return 0
    if panjang <= 7:
        return 1
    if panjang <= 13:
        return 2
    return 3


def _cocok_satu_kunci(kunci: str, jawaban: str, toleransi_typo: bool) -> bool:
    """Cek apakah jawaban cocok dengan SATU kunci tertentu."""
    k = _normalisasi(kunci)
    j = _normalisasi(jawaban)
    if k == j:
        return True
    if not toleransi_typo:
        return False
    # Toleransi typo: pakai Levenshtein
    threshold = _threshold_typo(len(k))
    return _levenshtein(k, j) <= threshold


def evaluasi_isian(soal, jawaban_raw: str) -> bool:
    """
    Evaluasi jawaban isian singkat dengan dukungan multi-kunci.

    Kunci jawaban di DB disimpan dengan separator "|":
      "garis tanda panah|garis panah|flowline"

    Jawaban dianggap benar jika cocok dengan SALAH SATU kunci.
    """
    if not soal.jawaban_isian:
        return False

    jawaban = jawaban_raw.strip() if jawaban_raw else ""
    if not jawaban:
        return False

    toleransi = soal.jawaban_isian[0].toleransi_typo

    # Split kunci berdasarkan "|"
    raw_kunci = soal.jawaban_isian[0].kunci_jawaban or ""
    kunci_list = [k.strip() for k in raw_kunci.split("|") if k.strip()]

    if not kunci_list:
        return False

    for kunci in kunci_list:
        if _cocok_satu_kunci(kunci, jawaban, toleransi):
            return True

    return False


def format_kunci_untuk_tampil(kunci_jawaban: str) -> str:
    """
    Ubah kunci dari format DB ("a|b|c") ke format tampil ("a / b / c").
    Dipakai di laporan/hint AI agar guru dan sistem tahu semua opsi yang diterima.
    """
    if not kunci_jawaban:
        return "(tidak ada kunci)"
    bagian = [k.strip() for k in kunci_jawaban.split("|") if k.strip()]
    return " / ".join(bagian)
