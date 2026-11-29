# Pengujian dan keterbatasan verifikasi

Pengujian dilakukan pada 29 November 2026 di Windows dengan Docker Desktop Linux containers. Semua uji publikasi memakai sandbox atau respons API mock. Tidak ada publikasi nyata maupun panggilan AI berbayar.

## Pemeriksaan yang sudah lulus

- `npm run check`: TypeScript frontend dan backend.
- `npm run build`: backend TypeScript dan frontend Vite; Tailwind menghasilkan bundle CSS.
- `npm test`: 9 tes otomatis untuk AES-GCM/tampering, redaksi secret, backoff, larangan retry hasil ambigu, handling API eksternal mock, penguncian mode live, signed media URL, SSRF guard, dan refresh cookie paralel.
- `node scripts/smoke.mjs`: 18 kelompok pemeriksaan HTTP terhadap Nginx, Express, dan MySQL.
- `node database-check.mjs` di container backend: 4 pemeriksaan database dan integrasi dengan respons OAuth mock.

Smoke test mencakup health/sandbox, akses tanpa autentikasi, CSRF, login/cookie HttpOnly, refresh rotation dan replay, OAuth state tidak valid, webhook tanpa secret, file palsu, upload video/FFprobe/dedup/preview byte-range, akun sandbox, idempotensi, perlindungan media yang dirujuk, edit/duplikasi draft, pause/resume/cancel, penyelesaian sandbox, statistik tanpa data palsu, pembatasan Editor, dan logout.

Pemeriksaan database membuktikan migrasi berulang mempertahankan konten, refresh OAuth mock menyimpan token baru terenkripsi, dua klaim worker tidak mengambil job yang sama, serta lease upload kedaluwarsa berubah menjadi `action_required` tanpa riwayat publikasi baru. Ini menguji jalur pemulihan lease, bukan simulasi kerusakan host secara menyeluruh.

## Menjalankan ulang

```sh
npm ci
npm run check
npm run build
npm test
docker compose up -d --build
node scripts/smoke.mjs
docker compose cp backend/database-check.mjs backend:/app/backend/database-check.mjs
docker compose exec -T backend node database-check.mjs
```

Smoke test memerlukan FFmpeg pada host, mode sandbox, kredensial bootstrap yang masih berlaku, dan konfigurasi OAuth kosong. Ia membuat data `[UJI SANDBOX]`, akun simulasi, serta akun Editor pengujian; jangan jalankan di deployment produksi. Video fixture dibuat lokal, tidak memakai media pengguna. Hasil JSON berada di `artifacts/smoke-results.json` (diabaikan Git).

## Belum terverifikasi

- QA visual desktop/tablet/mobile: tool browser gagal inisialisasi dengan `failed to write kernel assets`; tidak ada screenshot atau klaim lulus visual. Breakpoint responsif tersedia dalam CSS tetapi perlu pemeriksaan manual.
- OAuth login/refresh dan publikasi dengan layanan asli: tidak ada client credentials, token, akun pengujian, atau App Review.
- Delivery Telegram nyata, AI berbayar, analytics platform.
- Backup/restore produksi, konfigurasi TLS/domain nyata, serta load test server RAM 2 GB.
- Matriks lengkap codec video, cover/thumbnail, Direct Post TikTok, dan command Telegram lanjutan belum diimplementasikan.

## Pemeriksaan manual sebelum produksi

Uji login, seluruh halaman, fokus keyboard, modal, preview video, serta formulir pada lebar 390, 768, dan 1440 piksel. Periksa tema gelap dan sidebar ponsel. Uji OAuth dengan akun tester masing-masing platform, putus koneksi saat upload, verifikasi hasil di platform sebelum retry, dan lakukan restore ke database terisolasi. Pertahankan mode sandbox sampai operator menyetujui pengaktifan live.
