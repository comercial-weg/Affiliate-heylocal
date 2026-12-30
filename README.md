# Leaderboard Locallady Creator · Heylocal

Halaman ranking untuk peserta program Open Plan Challenge Locallady Creator (TikTok Shop & Shopee, 6–31 Des 2026).
Dibuat terutama untuk HP, dan juga bisa dibuka di browser desktop. Arsitekturnya mengikuti papan "Ranking Jastiper" Imperfect:
backend kecil (Cloudflare Worker; Vercel Function dan server Node juga bisa) membaca Google Sheet, menggabungkan poin per akun, dan halaman mengambil `/api/state` secara berkala.

- **Satu akun = satu ranking.** Poin TikTok + Shopee dijumlah per username. Huruf besar/kecil dan `@` diabaikan, jadi `@Futricafufu` = `futricafufu`.
- **Sumber poin:** tab **Rekap Point**, rincian per konten (kolom I:U). Hanya baris berstatus `Valid` yang dihitung, dan poinnya diambil dari kolom *Total Poin*.
- **Isi halaman:**
  - Banner momen boost (otomatis tampil 10–15 dan 21–30 Des).
  - **Cek posisi kamu**: peringkat, poin, progress ke tier berikutnya, "butuh X poin lagi (≈ N konten)", dan selisih dengan peringkat di atasnya. Username disimpan di HP peserta.
  - Podium Top 3, daftar peringkat 4–10 (Top 10), batas poin dan hadiah Tier 1/2/3, dan cara mendapat poin.
- **`/scarf` — Leaderboard Scarf Bloom Week (25–31 Des):** ranking berdasarkan jumlah video valid, dari tab **Rekap Scarf Bloom Week** (blok ringkasan kolom A:H: Username, Jumlah Video, …, Total Poin). Stage 1 = 10 video valid (scarf plain), Stage 2 = 20 video valid (tambahan scarf printed). Akun tanpa video valid tidak ditampilkan. Datanya lewat `/api/scarf`, dengan akun layanan yang sama; range bisa diganti dengan variabel `SCARF_RANGE` (default `'Rekap Scarf Bloom Week'!A1:H`).
- **Privasi:** browser hanya menerima username, jumlah konten, dan poin. Link video, nomor HP, dan tab pendaftaran tidak pernah dikirim.

```
public/        index.html, app.js, logo.png   halaman peserta
server/        aggregate.js (parsing + ranking), collector.js, api.js, config.js, index.js (server lokal)
server/sources gsheet.js (akun layanan), sheet.js (link CSV)
worker/        Cloudflare Worker untuk /api/state dan /healthz (wrangler.jsonc)
api/state.js   Vercel Function (alternatif, vercel.json)
admin/         mock-up dashboard admin (file statis terpisah)
```

## Deploy ke Cloudflare (Workers)

Halaman (`public/`) disajikan sebagai static assets, dan hanya `/api/state` dan `/healthz` yang menjalankan Worker. Semuanya masuk paket gratis Workers.

1. **Siapkan akun layanan Google** (sekali saja; kalau sudah dibuat untuk Vercel, pakai yang sama):
   1. Di [Google Cloud Console](https://console.cloud.google.com/), buat project dan aktifkan **Google Sheets API**.
   2. Buka **IAM & Admin > Service Accounts**, buat service account (tanpa role), lalu di tab **Keys** pilih **Add key > JSON** dan unduh filenya.
   3. Di Google Sheet "Tracking Video Open Plan", klik **Share**, tambahkan email akun layanan (`...@...iam.gserviceaccount.com`) sebagai **Viewer**.
2. **Hubungkan repo ke Cloudflare.** Di dashboard Cloudflare, buka **Workers & Pages > Create > Import a repository**, lalu pilih repo ini dengan branch `main`.
   - Build command: `npm test`
   - Deploy command: `npx wrangler deploy` (default)
   - Nama Worker harus sama dengan `name` di `wrangler.jsonc`: `leaderboard-locallady-creator`.
3. **Isi variabel rahasia.** Buka Worker itu, lalu **Settings > Variables and Secrets**, dan tambahkan sebagai **Secret**:
   - `SPREADSHEET_ID`: link atau ID sheet tracking.
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: seluruh isi file key JSON, tempel apa adanya.
4. **Deploy ulang** (atau push commit baru), lalu buka `https://leaderboard-locallady-creator.<akun>.workers.dev/healthz`; harus menjawab `"ok":true`.
   Domain sendiri bisa ditambahkan di **Settings > Domains & Routes**.

Variabel lain sudah diisi di `wrangler.jsonc` (`SHEET_RANGE`, `CACHE_SECONDS=30`, `DATA_SOURCES`).
Ranking di-cache di Cloudflare selama `CACHE_SECONDS`, jadi sheet dibaca paling sering sekali per 30 detik per lokasi, berapa pun jumlah pengunjungnya.
Kalau sheet gagal dibaca, Worker menjawab dengan ranking terakhir yang berhasil (disimpan sampai 7 hari).

Lewat terminal, tanpa dashboard:

```bash
npx wrangler login
```

```bash
npx wrangler secret put SPREADSHEET_ID
```

```bash
npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON
```

```bash
npm run cf:deploy
```

Key akun layanan jangan di-commit ke repo dan jangan dikirim lewat chat; simpan hanya sebagai Secret di Cloudflare (atau di `.dev.vars` / `.env` lokal, yang sudah di-ignore).

Alternatif tanpa akun layanan: **File > Share > Publish to web**, pilih tab Rekap Point saja dengan format CSV, lalu isi `SHEET_URL` dengan link tersebut dan ubah `DATA_SOURCES` menjadi `sheet`.

## Deploy ke Vercel (alternatif)

File Vercel (`vercel.json`, `api/state.js`) tetap ada. Import repo di Vercel (build otomatis menjalankan `npm test`), lalu isi Environment Variables `SPREADSHEET_ID` dan `GOOGLE_SERVICE_ACCOUNT_JSON`, sama seperti di atas.
Kalau sudah pindah ke Cloudflare dan Vercel tidak dipakai lagi, putuskan hubungan repo di Vercel (**Settings > Git > Disconnect**) supaya tidak ikut deploy setiap ada push.

## Jalan di komputer sendiri

```bash
cp .env.example .env
```

Isi `.env`, lalu jalankan:

```bash
npm start
```

Buka http://localhost:3000. Tidak ada dependency npm; cukup Node 22.
Untuk mencoba versi Cloudflare di komputer sendiri, isi variabel yang sama di `.dev.vars`, lalu jalankan `npm run cf:dev`.

## Cek dan uji

- `…/#contoh` dan `…/scarf#contoh`: tampilan dengan data contoh, ditandai "Data contoh".
- `…/#cek`: diagnostik sumber data (jumlah baris valid, tidak valid, dilewati, error).
- `/healthz`: status sumber data dalam JSON (200 kalau sheet terbaca, 503 kalau tidak).
- `npm test`: tes parsing Rekap Point, penggabungan per akun, ranking dan tier, akun layanan dengan server Google tiruan (termasuk verifikasi tanda tangan JWT), dan fungsi Vercel.

Kalau sheet sempat gagal dibaca, halaman tetap menampilkan ranking terakhir yang berhasil dimuat.
