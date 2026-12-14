# Leaderboard Locallady Creator · Heylocal

Mock-up dashboard ranking affiliate untuk program Open Plan Heylocal (TikTok Shop & Shopee).

- Buka `index.html` di browser. Tidak perlu build.
- Sumber data: Google Sheet "Tracking Video Open Plan", tab **Rekap Point**, rincian per video (kolom I:U).
  Dashboard mencoba membaca sheet secara langsung. Kalau sheet belum dibagikan "Anyone with the link",
  dashboard memakai snapshot yang tertanam di file.
- Dikelompokkan per username (huruf kecil), dengan tampilan Semua / TikTok / Shopee.
  Tier hadiah selalu dihitung dari total poin semua platform, sama seperti kolom A:G di Rekap Point.
- Tombol "Simulasi akhir campaign" hanya untuk melihat tampilan dengan data penuh; datanya dibuat-buat dan diberi label jelas.
