# Black Box Testing — LMS LogicLearn

**Versi Sistem:** 1.0  
**Metode:** Black Box Testing (Equivalence Partitioning + Boundary Value Analysis)  
**Aktor:** Siswa, Guru, Admin  

---

## Modul 1 — Autentikasi

### TC-AUTH-01 — Register Siswa
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-AUTH-01-01 | Register berhasil | Nama, email baru, password ≥ 8 karakter | Akun dibuat, token dikembalikan | |
| TC-AUTH-01-02 | Email sudah terdaftar | Email yang sudah ada di sistem | HTTP 400: "Email sudah terdaftar" | |
| TC-AUTH-01-03 | Password terlalu pendek | Password < 8 karakter | HTTP 422 / pesan validasi | |
| TC-AUTH-01-04 | Format email tidak valid | `bukanemailvalid` | HTTP 422 / pesan validasi | |
| TC-AUTH-01-05 | Field kosong | Nama / email / password kosong | HTTP 422 / pesan validasi | |

### TC-AUTH-02 — Login
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-AUTH-02-01 | Login berhasil (siswa) | Email + password benar | Token JWT dikembalikan, role = siswa | |
| TC-AUTH-02-02 | Login berhasil (guru) | Email + password guru benar | Token JWT dikembalikan, role = guru | |
| TC-AUTH-02-03 | Password salah | Email benar, password salah | HTTP 401: "Email atau password salah" | |
| TC-AUTH-02-04 | Email tidak terdaftar | Email tidak ada di sistem | HTTP 401: "Email atau password salah" | |
| TC-AUTH-02-05 | Field kosong | Email atau password kosong | HTTP 422 / pesan validasi | |

### TC-AUTH-03 — Logout
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-AUTH-03-01 | Logout berhasil | Token valid | Token diblacklist, tidak bisa dipakai lagi | |
| TC-AUTH-03-02 | Akses setelah logout | Token yang sudah di-blacklist | HTTP 401: Unauthorized | |

---

## Modul 2 — Kelola Materi (Guru)

### TC-MAT-01 — Buat & Edit Materi
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-MAT-01-01 | Buat materi baru | Judul, deskripsi, urutan | Materi tersimpan, muncul di daftar | |
| TC-MAT-01-02 | Judul kosong | Judul = "" | HTTP 422 / toast error "Judul wajib diisi" | |
| TC-MAT-01-03 | Edit judul materi | Materi yang sudah ada, judul baru | Judul terupdate | |
| TC-MAT-01-04 | Hapus materi | Materi yang ada soal/sub-materi | Materi + semua data terkait terhapus (cascade) | |
| TC-MAT-01-05 | Lock materi | Tombol 🔒 di materi | `terkunci = true`, siswa tidak bisa akses | |
| TC-MAT-01-06 | Set jadwal buka materi | `tersedia_mulai` = waktu mendatang | Siswa lihat badge "Tersedia mulai [tanggal]" | |
| TC-MAT-01-07 | Jadwal buka terlewat | `tersedia_mulai` = waktu lampau | Materi terbuka otomatis | |

### TC-MAT-02 — Sub-materi
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-MAT-02-01 | Tambah sub-materi | Judul, urutan valid | Sub-materi tersimpan di urutan yang benar | |
| TC-MAT-02-02 | Upload konten teks | HTML dari RichEditor | Tersimpan & tampil ke siswa | |
| TC-MAT-02-03 | Upload gambar ke konten | File JPG/PNG ≤ 10MB | Upload ke Cloudinary, URL tersimpan | |
| TC-MAT-02-04 | Upload gambar > 10MB | File > 10MB | HTTP 400: "Ukuran gambar maksimal 10MB" | |
| TC-MAT-02-05 | Upload video | File MP4 ≤ 200MB | Upload berhasil, video tampil di konten | |
| TC-MAT-02-06 | Upload PDF | File PDF ≤ 50MB | Upload berhasil, teks diekstrak untuk AI | |
| TC-MAT-02-07 | Lock sub-materi | Tombol 🔒 di sub-materi | Siswa lihat "Materi ini dikunci oleh guru" | |
| TC-MAT-02-08 | Set jadwal buka sub-materi | `tersedia_mulai` = waktu mendatang | Siswa lihat "Tersedia mulai [tanggal]" | |
| TC-MAT-02-09 | Autosave konten (lokal) | Edit konten, belum klik Simpan | Draft tersimpan di localStorage, indikator "● Draf tersimpan lokal" | |
| TC-MAT-02-10 | Restore draft konten | Tutup browser, buka kembali editor | Draft lokal dipulihkan otomatis | |
| TC-MAT-02-11 | Simpan konten ke server | Klik tombol "Simpan Konten" | Konten tersimpan di server, draft lokal terhapus | |

---

## Modul 3 — Pre-Test & Post-Test

### TC-PP-01 — Pre-Test
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-PP-01-01 | Mulai pre-test | Siswa klik "Mulai Pre-Test" | Sesi dibuat, soal ditampilkan satu per satu | |
| TC-PP-01-02 | Jawab soal PG | Pilih salah satu opsi | Jawaban tersimpan, pindah ke soal berikutnya | |
| TC-PP-01-03 | Jawab soal Benar/Salah | Klik "Benar" atau "Salah" | Jawaban tersimpan langsung | |
| TC-PP-01-04 | Jawab soal isian | Ketik jawaban, klik "Jawab" | Jawaban tersimpan, skor dihitung dengan toleransi typo | |
| TC-PP-01-05 | Selesaikan pre-test | Semua soal dijawab | Skor dihitung (0–100), `pre_test_selesai = true` | |
| TC-PP-01-06 | Akses materi sebelum pre-test | Siswa belum pre-test, coba buka sub-materi | Sub-materi terkunci: "Kerjakan pre-test terlebih dahulu" | |
| TC-PP-01-07 | Pre-test sudah pernah dikerjakan | Siswa coba mulai lagi | Langsung tampil hasil, tidak bisa mengulang | |
| TC-PP-01-08 | Tab switch saat pre-test | Pindah tab browser | Pelanggaran dicatat, peringatan tampil | |

### TC-PP-02 — Post-Test
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-PP-02-01 | Post-test terkunci (quiz belum selesai) | Siswa belum selesai quiz adaptif | Tombol post-test disabled / pesan terkunci | |
| TC-PP-02-02 | Post-test tersedia | Semua prasyarat terpenuhi | Siswa bisa mulai post-test | |
| TC-PP-02-03 | Skor post-test > pre-test | Siswa menjawab lebih baik | Skor baru lebih tinggi, tampil di laporan | |

---

## Modul 4 — Quiz Adaptif

### TC-QUIZ-01 — Alur Quiz
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-QUIZ-01-01 | Mulai quiz baru | Siswa klik "Mulai Quiz" | Sesi dibuat di Level 2, soal diacak & urutan persisten | |
| TC-QUIZ-01-02 | Jawaban benar di L2 (> 70%) | Semua/mayoritas soal benar | Naik ke Level 3 | |
| TC-QUIZ-01-03 | Jawaban rendah di L2 (< 30%) | Mayoritas soal salah | Turun ke Level 1 | |
| TC-QUIZ-01-04 | Skor sedang di L2 (30–70%) | Setengah benar | Tetap di Level 2, quiz selesai | |
| TC-QUIZ-01-05 | Percobaan ke-2 (non-BF) | Jawab salah di percobaan 1, coba lagi | Form jawaban reset otomatis, bisa jawab baru | |
| TC-QUIZ-01-06 | Soal Benar/Salah (BF) | 1 percobaan langsung kunci | Setelah jawab, soal terkunci, LOGI muncul otomatis | |
| TC-QUIZ-01-07 | Resume quiz setelah keluar | Siswa keluar, masuk lagi | Kembali ke soal & level yang sama, urutan soal sama | |
| TC-QUIZ-01-08 | Nomor soal di progress bar | Siswa di soal ke-3 L2 keluar, lanjut | Counter tampil di soal ke-3, bukan soal ke-1 | |
| TC-QUIZ-01-09 | Hint LOGI — kesempatan 1 salah | Klik "Minta Bantuan LOGI" | Hint + pertanyaan refleksi tampil (tidak sebutkan jawaban) | |
| TC-QUIZ-01-10 | Hint LOGI — soal tier 2 | Jawab soal alasan | LOGI muncul untuk membimbing argumen | |
| TC-QUIZ-01-11 | Soal menjodohkan — reset percobaan 2 | Jawab salah percobaan 1 | Pasangan terhapus otomatis, bisa langsung pilih pasangan baru | |
| TC-QUIZ-01-12 | Quiz sudah selesai sebelumnya | Siswa coba mulai lagi | Halaman hasil ditampilkan langsung | |

### TC-QUIZ-02 — Soal Jenis Khusus
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-QUIZ-02-01 | Soal drag & drop | Seret item ke urutan benar | Jawaban terkirim setelah konfirmasi | |
| TC-QUIZ-02-02 | Soal menjodohkan | Pasangkan semua kolom | Konfirmasi aktif setelah semua terpasang | |
| TC-QUIZ-02-03 | Soal isian singkat (typo ringan) | "algoritma" vs "algorirma" | Diterima jika jarak Levenshtein ≤ threshold | |
| TC-QUIZ-02-04 | Copy teks soal | Ctrl+C / klik kanan | Tidak bisa dicopy (select-none + blockCopy) | |
| TC-QUIZ-02-05 | Drag gambar soal | Drag gambar ke desktop | Gambar tidak bisa di-drag (draggable=false) | |

---

## Modul 5 — Kuis Komprehensif

### TC-KOMP-01 — Alur Kuis Komprehensif
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-KOMP-01-01 | Akses sebelum quiz adaptif selesai | Siswa belum selesai quiz | Halaman blocked: "Selesaikan Quiz Adaptif dulu" | |
| TC-KOMP-01-02 | Mulai kuis komprehensif | Quiz adaptif sudah selesai | Semua soal L1+L2+L3 tampil berurutan | |
| TC-KOMP-01-03 | Jawab cepat semua soal | 9 soal dijawab dalam waktu singkat | Counter selalu menunjukkan X/9 yang tepat, tombol "Kumpulkan" muncul saat 9/9 | |
| TC-KOMP-01-04 | Counter tidak mundur | Jawab soal 1 (benar), pindah ke soal 5 | Counter tetap menghitung soal 1 sebagai selesai | |
| TC-KOMP-01-05 | Soal habis percobaan (salah 2x) | 2 kali jawab salah | Soal terkunci, dihitung selesai, counter bertambah | |
| TC-KOMP-01-06 | Kumpulkan hasil | Klik "Kumpulkan" | Skor dihitung, detail soal benar/salah tampil per level | |
| TC-KOMP-01-07 | Nomor soal — warna indicator | Soal selesai vs sedang dikerjakan vs belum | Hijau = selesai, Amber = coba 1 salah, Abu = belum dijawab | |
| TC-KOMP-01-08 | Resume kuis | Keluar dari halaman, kembali | Jawaban yang sudah dijawab dipulihkan | |

---

## Modul 6 — Kuis Penguatan & Remedial

### TC-PENG-01 — Kuis Penguatan
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-PENG-01-01 | Penguatan muncul jika ada sub-materi lemah | Skor sub-materi < 70% | Badge "Kuis Penguatan Diperlukan" muncul | |
| TC-PENG-01-02 | Jawab soal penguatan benar | Jawaban benar | Soal ditandai selesai, counter bertambah benar | |
| TC-PENG-01-03 | Jawab soal penguatan salah 2x | 2x jawab salah | Soal terkunci, counter tetap bertambah (habis kesempatan) | |
| TC-PENG-01-04 | Selesaikan penguatan | Semua soal dijawab | `penguatan_selesai = true`, post-test terbuka | |

### TC-REM-01 — Remedial
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-REM-01-01 | Remedial tersedia setelah post-test buruk | Skor post-test rendah | Link remedial muncul di dashboard | |
| TC-REM-01-02 | Jawab soal remedial | Satu kesempatan per soal | Jawaban langsung tersimpan, tidak ada retry | |
| TC-REM-01-03 | Selesaikan remedial | Semua soal dijawab, klik selesai | Hasil tampil, bisa kembali ke materi | |

---

## Modul 7 — LKPD

### TC-LKPD-01 — Akses & Lock LKPD
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-LKPD-01-01 | LKPD terkunci (pre-test belum) | Siswa belum pre-test | "Kerjakan pre-test terlebih dahulu" | |
| TC-LKPD-01-02 | LKPD ke-2 terkunci (LKPD ke-1 belum dikumpul) | LKPD 1 masih draft | "Kumpulkan LKPD sebelumnya dulu" | |
| TC-LKPD-01-03 | LKPD dikunci manual oleh guru | Guru toggle 🔒 | "LKPD ini dikunci oleh guru" | |
| TC-LKPD-01-04 | LKPD dengan jadwal buka | `tersedia_mulai` = masa depan | "Tersedia mulai [tanggal & jam]" | |
| TC-LKPD-01-05 | LKPD terbuka otomatis saat jadwal tiba | `tersedia_mulai` sudah lewat | LKPD bisa diakses tanpa perlu refresh manual | |

### TC-LKPD-02 — Pengerjaan Siswa
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-LKPD-02-01 | Autosave jawaban | Ketik di kolom isian | Tersimpan ke server tiap 2 detik + localStorage | |
| TC-LKPD-02-02 | Restore jawaban setelah refresh | Refresh halaman saat mengerjakan | Jawaban terpulihkan dari server / localStorage | |
| TC-LKPD-02-03 | Upload flowchart (siswa) | Upload gambar JPG/PNG | Upload ke Cloudinary `/upload/image`, URL tersimpan | |
| TC-LKPD-02-04 | Simpan draf | Klik "Simpan Draf" | Status tetap "draft", bisa diedit lagi | |
| TC-LKPD-02-05 | Kumpulkan LKPD | Klik "Kumpulkan LKPD" | Status → "dikumpulkan", input terkunci, tidak bisa edit | |
| TC-LKPD-02-06 | Kumpulkan setelah tenggat (mode tutup) | `setelah_tenggat = tutup`, waktu lewat | Tombol kumpulkan hilang, pesan "Tenggat sudah lewat" | |
| TC-LKPD-02-07 | Kumpulkan setelah tenggat (mode telat) | `setelah_tenggat = telat`, waktu lewat | LKPD bisa dikumpulkan, badge "⏰ Terlambat" tampil | |
| TC-LKPD-02-08 | Edit setelah dikumpulkan (tanpa izin) | Coba POST `/jawab` manual | HTTP 400: "LKPD sudah dikumpulkan dan tidak bisa diedit" | |
| TC-LKPD-02-09 | Edit setelah dinilai (tanpa izin) | Coba POST `/jawab` pada sesi dinilai | HTTP 400: "LKPD sudah dikumpulkan dan tidak bisa diedit" | |

### TC-LKPD-03 — Penilaian & Buka Kembali
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-LKPD-03-01 | Guru beri nilai rubrik | Isi semua rubrik (1–4), klik simpan | Nilai total dihitung otomatis (skor/maks × 100) | |
| TC-LKPD-03-02 | Rubrik belum lengkap | Ada rubrik yang kosong | Toast error: "Isi semua rubrik: [nama rubrik]" | |
| TC-LKPD-03-03 | Buka kembali LKPD | Guru klik "Buka Kembali" | Status → "draft", nilai direset, siswa bisa edit lagi | |
| TC-LKPD-03-04 | Siswa lihat nilai | LKPD sudah dinilai | Banner nilai tampil dengan breakdown rubrik per kriteria | |
| TC-LKPD-03-05 | Countdown tenggat | LKPD punya `tenggat_at` | Countdown tampil di header (merah jika < 1 jam) | |

---

## Modul 8 — Kelola Soal (Guru)

### TC-SOAL-01 — CRUD Soal
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-SOAL-01-01 | Buat soal PG | Pertanyaan + 4 opsi + 1 kunci benar | Soal tersimpan dengan pilihan yang benar | |
| TC-SOAL-01-02 | Buat soal Benar/Salah | Pertanyaan + jawaban benar/salah | Soal tersimpan sebagai tipe BF | |
| TC-SOAL-01-03 | Buat soal isian | Pertanyaan + kunci jawaban | Tersimpan dengan konfigurasi toleransi typo | |
| TC-SOAL-01-04 | Buat soal drag & drop | Pertanyaan + min 2 langkah dengan urutan | Tersimpan dengan urutan benar | |
| TC-SOAL-01-05 | Buat soal menjodohkan | Pertanyaan + min 2 pasangan | Tersimpan dengan pasangan kolom kiri–kanan | |
| TC-SOAL-01-06 | Upload gambar ke soal | File gambar valid | Upload ke Cloudinary, URL tersimpan di soal | |
| TC-SOAL-01-07 | Tanpa pilihan jawaban (soal PG) | Simpan tanpa opsi | Validasi error: pilihan tidak boleh kosong | |
| TC-SOAL-01-08 | Tidak ada kunci jawaban benar | Semua opsi tidak dicentang | Validasi error: pilih satu jawaban benar | |

---

## Modul 9 — Laporan (Guru)

### TC-LAP-01 — Laporan Siswa
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-LAP-01-01 | Lihat laporan materi | Pilih materi | Daftar siswa + skor pre/post/quiz tampil | |
| TC-LAP-01-02 | Laporan soal sulit (hint banyak) | Soal yang banyak diminta hint | Muncul di bagian "Soal yang Memerlukan Perhatian" | |
| TC-LAP-01-03 | Siswa belum mengerjakan | Siswa yang belum mulai | Status "Belum Dimulai" di laporan | |
| TC-LAP-01-04 | Laporan LKPD | Pilih materi dengan LKPD | Daftar siswa + status + nilai LKPD tampil | |

---

## Modul 10 — Upload Media & Proteksi Konten

### TC-MEDIA-01 — Upload
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-MEDIA-01-01 | Upload gambar valid (guru) | JPG/PNG/WEBP ≤ 10MB | URL Cloudinary dikembalikan | |
| TC-MEDIA-01-02 | Upload gambar oleh siswa (flowchart) | JPG/PNG via `/upload/image` | Upload berhasil (endpoint terbuka untuk semua user login) | |
| TC-MEDIA-01-03 | Upload file bukan gambar | PDF ke endpoint gambar | HTTP 400: "File harus berupa gambar" | |
| TC-MEDIA-01-04 | Upload video | MP4 ≤ 200MB | Upload ke Cloudinary sebagai video | |
| TC-MEDIA-01-05 | Upload PDF | PDF ≤ 50MB | Upload + teks diekstrak otomatis untuk konteks AI | |
| TC-MEDIA-01-06 | Hapus file dari Cloudinary | Hapus blok konten yang ada gambar | File terhapus dari Cloudinary, record DB terhapus | |

### TC-MEDIA-02 — Proteksi Konten Soal
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-MEDIA-02-01 | Copy teks soal via Ctrl+C | Seleksi + Ctrl+C di area soal | Clipboard tidak berisi teks soal | |
| TC-MEDIA-02-02 | Klik kanan pada soal | Klik kanan di area teks soal | Context menu tidak muncul | |
| TC-MEDIA-02-03 | Drag gambar soal | Drag gambar soal ke luar browser | Gambar tidak bisa di-drag | |
| TC-MEDIA-02-04 | Klik kanan pada gambar soal | Klik kanan pada gambar | Menu "Save image as" tidak muncul | |

---

## Modul 11 — RichEditor

### TC-EDITOR-01 — Fitur Editor
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-EDITOR-01-01 | Ganti font family teks biasa | Pilih "Times New Roman" | Teks berubah font | |
| TC-EDITOR-01-02 | Ganti font family di dalam list | Kursor di dalam ol/ul, ganti font | Teks DAN marker list ikut berubah font | |
| TC-EDITOR-01-03 | Ganti ukuran font di dalam list | Kursor di dalam list, ganti size | Teks DAN angka/huruf/bullet ikut berubah ukuran | |
| TC-EDITOR-01-04 | Jenis list angka → huruf kecil | Aktifkan ordered list, pilih "a, b, c" | List berubah ke `list-style-type: lower-alpha` | |
| TC-EDITOR-01-05 | Jenis list → huruf besar | Pilih "A, B, C" dari dropdown | List berubah ke `upper-alpha` | |
| TC-EDITOR-01-06 | Jenis list → romawi | Pilih "i, ii, iii" | List berubah ke `lower-roman` | |
| TC-EDITOR-01-07 | Tab untuk indent paragraf | Kursor di paragraf, tekan Tab | Paragraf bergeser kanan (padding-left bertambah) | |
| TC-EDITOR-01-08 | Shift+Tab untuk outdent | Kursor di paragraf indent, Shift+Tab | Paragraf kembali ke kiri | |
| TC-EDITOR-01-09 | Tab di dalam tabel | Kursor di sel tabel, tekan Tab | Pindah ke sel berikutnya (bukan indent) | |
| TC-EDITOR-01-10 | Tombol ¶→ untuk indent baris pertama | Klik tombol ¶→ di toolbar | Hanya baris pertama paragraf menjorok (text-indent) | |
| TC-EDITOR-01-11 | Resize gambar | Drag handle pojok kanan bawah gambar | Gambar berubah ukuran, tersimpan di HTML output | |
| TC-EDITOR-01-12 | Undo/Redo | Ctrl+Z / Ctrl+Y | Perubahan ter-undo / ter-redo dengan benar | |

---

## Modul 12 — Pseudocode Editor

### TC-PSEUDO-01 — Tab Indent di Kolom Pseudocode
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-PSEUDO-01-01 | Tab indent (siswa, jawaban) | Kursor di textarea pseudocode, tekan Tab | 2 spasi disisipkan, kursor tidak pindah ke elemen lain | |
| TC-PSEUDO-01-02 | Tab indent (guru, contoh di soal) | Kursor di ContohPseudocodeEditor, tekan Tab | 2 spasi disisipkan di posisi kursor | |
| TC-PSEUDO-01-03 | Tab di tengah kalimat | Kursor di tengah teks, tekan Tab | Spasi disisipkan tepat di posisi kursor | |
| TC-PSEUDO-01-04 | Kursor kembali ke posisi benar | Setelah Tab ditekan | Kursor berada persis setelah spasi yang disisipkan | |
| TC-PSEUDO-01-05 | Enter untuk baris baru | Tekan Enter | Baris baru dibuat, indentasi tidak hilang | |

---

## Modul 13 — Role & Akses

### TC-ROLE-01 — Otorisasi
| ID | Skenario | Input | Expected Result | Status |
|----|----------|-------|-----------------|--------|
| TC-ROLE-01-01 | Siswa akses endpoint guru | Siswa hit `PUT /materi/{id}` | HTTP 403: "Akses hanya untuk guru/admin" | |
| TC-ROLE-01-02 | Tanpa token akses endpoint terproteksi | Request tanpa Authorization header | HTTP 401: Unauthorized | |
| TC-ROLE-01-03 | Token kadaluarsa | Token yang sudah expired | HTTP 401: Token tidak valid | |
| TC-ROLE-01-04 | Siswa akses LKPD siswa lain | POST `/lkpd/sesi/{id}/jawab` milik siswa lain | HTTP 404 (sesi tidak ditemukan untuk user ini) | |
| TC-ROLE-01-05 | Guru lock sub-materi | PUT `/materi/sub/{id}/terkunci` | Berhasil, `terkunci = true` | |
| TC-ROLE-01-06 | Siswa coba lock sub-materi | Siswa hit endpoint terkunci | HTTP 403: "Akses hanya untuk guru/admin" | |

---

## Ringkasan Jumlah Test Case

| Modul | Jumlah TC |
|-------|-----------|
| Autentikasi | 11 |
| Kelola Materi | 18 |
| Pre-Test & Post-Test | 11 |
| Quiz Adaptif | 17 |
| Kuis Komprehensif | 8 |
| Kuis Penguatan & Remedial | 7 |
| LKPD | 18 |
| Kelola Soal | 8 |
| Laporan | 4 |
| Upload Media & Proteksi | 10 |
| RichEditor | 12 |
| Pseudocode Editor | 5 |
| Role & Akses | 6 |
| **Total** | **135** |

---

## Kriteria Kelulusan

- **Pass**: Output sesuai Expected Result
- **Fail**: Output berbeda dari Expected Result
- **N/A**: Test case tidak berlaku untuk konfigurasi saat ini

Sistem dinyatakan **lulus** jika seluruh test case dengan prioritas **Critical** dan **High** berstatus Pass. Test case prioritas Medium boleh Fail maksimal 10%.
