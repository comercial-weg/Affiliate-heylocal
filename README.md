# Leaderboard Locallady Creator · Heylocal

Mock-up dashboard ranking affiliate untuk program Open Plan Heylocal (TikTok Shop & Shopee).

- Buka `index.html` di browser. Tidak perlu build.
- Sumber data: Google Sheet "Tracking Video Open Plan", tab **Rekap Point**, rincian per video (kolom I:U).
  Dashboard mencoba membaca sheet secara langsung. Kalau sheet belum dibagikan "Anyone with the link",
  dashboard memakai snapshot yang tertanam di file.
- Dikelompokkan per username (huruf kecil), dengan tampilan Semua / TikTok / Shopee.
  Tier hadiah selalu dihitung dari total poin semua platform, sama seperti kolom A:G di Rekap Point.
- Tombol "Simulasi akhir campaign" hanya untuk melihat tampilan dengan data penuh; datanya dibuat-buat dan diberi label jelas.

## Halaman peringkat untuk peserta (`peserta/`)

Halaman simpel untuk dibagikan ke peserta: ranking TikTok dan Shopee (berdampingan di desktop, pakai tab di HP),
pencarian "posisi kamu", dan update otomatis setiap 5 menit.

Pasang lewat Google Apps Script supaya sheet tetap privat dan data selalu live:

1. Buka sheet "Tracking Video Open Plan", lalu pilih **Extensions > Apps Script**.
2. Ganti isi `Code.gs` dengan isi file `peserta/Code.gs`.
3. Klik **+ > HTML**, beri nama `Index`, lalu tempel isi `peserta/Index.html`.
4. Pilih **Deploy > New deployment > Web app**. Isi *Execute as*: **Me** dan *Who has access*: **Anyone**. Klik Deploy, lalu izinkan aksesnya.
5. Bagikan link Web app (`https://script.google.com/macros/s/.../exec`) ke peserta.

Yang dikirim ke halaman hanya username, platform, dan poin dari video berstatus Valid di tab Rekap Point.
Link video, data pendaftaran, dan tab lain tidak ikut terbuka.
Kalau `Index.html` dibuka langsung tanpa Apps Script, halaman menampilkan data contoh tanggal 14 Des.
