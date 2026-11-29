# Repository Guidelines

## Project Structure & Module Organization

Repositori ini berisi Menerimainfo Social Media Manager Pro. `frontend/src/` memuat dashboard React, klien API, dan CSS berbasis Tailwind. `backend/src/` memuat Express API, autentikasi, OAuth, media, scheduler, serta worker MySQL. Skema berada di `backend/migrations/`; pengujian otomatis di `backend/test/`. `scripts/` berisi utilitas konfigurasi dan verifikasi. Dockerfile masing-masing aplikasi, `docker-compose.yml`, dan `nginx.conf` mengatur deployment. Media runtime disimpan dalam volume Docker, bukan source control.

## Build, Test, and Development Commands

- `npm ci`: instal dependensi workspace dari lockfile.
- `node scripts/setup.mjs`: buat `.env` dengan secret acak; menolak menimpa konfigurasi lama.
- `npm run check`: periksa tipe TypeScript kedua workspace.
- `npm run build`: kompilasi backend dan bundel frontend dengan Tailwind.
- `npm test`: jalankan tes Node melalui `tsx`.
- `docker compose up -d --build`: jalankan MySQL, API, dan Nginx di port default 2314.
- `npm run dev -w frontend`: jalankan Vite; proxy API menuju port 2315.

## Coding Style & Naming Conventions

Gunakan TypeScript strict, indentasi dua spasi, serta nama fungsi `camelCase`. Komponen React menggunakan `PascalCase`; tabel dan kolom SQL menggunakan `snake_case`. Pisahkan modul berdasarkan domain, seperti `oauth.ts` dan `queue.ts`. Ikuti pola import ESM backend dengan ekstensi `.js`. Jalankan `npm run format` untuk Prettier; ESLint belum dikonfigurasi. Gunakan bahasa Indonesia untuk UI dan dokumentasi.

## Testing Guidelines

Gunakan `node:test` dan `node:assert/strict`; namai berkas `*.test.ts`. Tambahkan tes untuk otorisasi, transisi antrean, idempotensi, dan penanganan kegagalan. Belum ada ambang cakupan numerik. Jalankan pemeriksaan tipe, build, dan tes sebelum mengajukan perubahan. Uji integrasi menggunakan akun sandbox; jangan mempublikasikan konten nyata tanpa persetujuan eksplisit.

## Commit & Pull Request Guidelines

Workspace awal tidak memiliki riwayat Git, sehingga belum ada konvensi commit historis. Gunakan pesan ringkas seperti `feat(queue): add lease recovery` atau `fix(auth): revoke rotated sessions`. PR harus menjelaskan masalah, perubahan perilaku, hasil pengujian, kebutuhan migrasi, serta isu terkait bila ada. Sertakan screenshot desktop dan mobile untuk perubahan UI.

## Security & Configuration

Jangan commit `.env`, token, media pengguna, atau backup. Pertahankan query terparameterisasi, validasi input, pemeriksaan role di server, dan enkripsi token. Migrasi baru harus mempertahankan data. Jangan mengubah container di luar proyek Compose ini. Dokumentasikan fitur yang belum teruji dengan kredensial eksternal.
