# Leaderboard Locallady Creator · Heylocal

Halaman ranking untuk peserta program Open Plan Challenge Locallady Creator (TikTok Shop & Shopee, 6–31 Des 2026).
Dibuat terutama untuk HP, dan juga bisa dibuka di browser desktop. Arsitekturnya mengikuti papan "Ranking Jastiper" Imperfect:
backend kecil (Vercel Function, atau server Node untuk di komputer sendiri) membaca Google Sheet, menggabungkan poin per akun, dan halaman mengambil `/api/state` secara berkala.

- **Satu akun = satu ranking.** Poin TikTok + Shopee dijumlah per username. Huruf besar/kecil dan `@` diabaikan, jadi `@Futricafufu` = `futricafufu`.
- **Sumber poin:** tab **Rekap Point**, rincian per konten (kolom I:U). Hanya baris berstatus `Valid` yang dihitung, dan poinnya diambil dari kolom *Total Poin*.
- **Isi halaman:**
  - Waktu update terakhir dan banner momen boost (otomatis tampil 10–15 dan 25–31 Des).
  - Ringkasan: jumlah kreator, konten valid, dan kreator yang sudah mencapai tier.
  - **Cek posisi kamu**: peringkat, poin, progress ke tier berikutnya, "butuh X poin lagi (≈ N konten)", dan selisih dengan peringkat di atasnya. Username disimpan di HP peserta.
  - Podium Top 3, daftar ranking lengkap, batas poin Tier 1/2/3, dan cara mendapat poin.
  - Hadiah tier **belum ditampilkan**.
- **Privasi:** browser hanya menerima username, jumlah konten, dan poin. Link video, nomor HP, dan tab pendaftaran tidak pernah dikirim.

```
public/        index.html, app.js, logo.png   halaman peserta
server/        aggregate.js (parsing + ranking), collector.js, api.js, config.js, index.js (server lokal)
server/sources gsheet.js (akun layanan), sheet.js (link CSV)
api/state.js   Vercel Function untuk /api/state dan /healthz (vercel.json)
admin/         mock-up dashboard admin (file statis terpisah)
```

## Deploy ke Vercel

1. **Siapkan akun layanan Google** (sekali saja):
   1. Di [Google Cloud Console](https://console.cloud.google.com/), buat project dan aktifkan **Google Sheets API**.
   2. Buka **IAM & Admin > Service Accounts**, buat service account (tanpa role), lalu di tab **Keys** pilih **Add key > JSON** dan unduh filenya.
   3. Di Google Sheet "Tracking Video Open Plan", klik **Share**, tambahkan email akun layanan (`...@...iam.gserviceaccount.com`) sebagai **Viewer**.
2. **Import repo ke Vercel.** Buka **Add New > Project**, lalu pilih repo ini. Pengaturan build sudah ada di `vercel.json`, jadi tidak perlu diubah:
   - Framework: Other. Build: `npm test`. Output: `public`. Region: Singapura (`sin1`).
3. **Isi Environment Variables** (Production), sebelum menekan Deploy:
   - `SPREADSHEET_ID`: link atau ID sheet tracking.
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: seluruh isi file key JSON, tempel apa adanya.
   - Opsional: `SHEET_RANGE` (default `'Rekap Point'!I3:U`) dan `CACHE_SECONDS` (default 30).
4. **Deploy.** Buka `https://<project>.vercel.app/healthz`; kalau jawabannya `"ok":true`, bagikan `https://<project>.vercel.app` ke peserta.
   Domain sendiri bisa ditambahkan di **Settings > Domains**.

Kalau Environment Variables diubah setelah deploy, jalankan **Redeploy** supaya nilainya terpakai.

Ranking di-cache di CDN Vercel selama `CACHE_SECONDS`, jadi sheet dibaca paling sering sekali per 30 detik, berapa pun jumlah pengunjungnya.
Kalau sheet sedang gagal dibaca, CDN tetap menyajikan ranking terakhir.

Key akun layanan jangan di-commit ke repo dan jangan dikirim lewat chat; simpan hanya di Environment Variables Vercel (atau `.env` lokal, yang sudah di-ignore).

Alternatif tanpa akun layanan: **File > Share > Publish to web**, pilih tab Rekap Point saja dengan format CSV, lalu isi `SHEET_URL` dengan link tersebut dan `DATA_SOURCES=sheet`.

## Jalan di komputer sendiri

```bash
cp .env.example .env
```

Isi `.env`, lalu jalankan:

```bash
npm start
```

Buka http://localhost:3000. Tidak ada dependency npm; cukup Node 22.

## Cek dan uji

- `…/#contoh`: tampilan dengan data contoh, ditandai "Data contoh".
- `…/#cek`: diagnostik sumber data (jumlah baris valid, tidak valid, dilewati, error).
- `/healthz`: status sumber data dalam JSON (200 kalau sheet terbaca, 503 kalau tidak).
- `npm test`: tes parsing Rekap Point, penggabungan per akun, ranking dan tier, akun layanan dengan server Google tiruan (termasuk verifikasi tanda tangan JWT), dan fungsi Vercel.

Kalau sheet sempat gagal dibaca, halaman tetap menampilkan ranking terakhir yang berhasil dimuat.
