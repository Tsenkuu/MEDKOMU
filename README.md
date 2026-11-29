# MENERIMAINFO SOCIAL MEDIA MANAGER PRO

Dibuat oleh **[@px.yoga](https://instagram.com/px.yoga)**.

Pemeriksaan format tersedia melalui `npm run format:check`; perapihan otomatis melalui `npm run format`. Ketuk kartu kalender untuk preview, edit waktu, atau membatalkan jadwal dari ponsel. Arsip source tanpa secret dapat dibuat dengan `scripts/package.ps1` pada Windows.

Ruang kerja berbahasa Indonesia untuk mengelola konten menerimainfo.mu. React 19, Vite, Tailwind CSS 4, Express 5, TypeScript, MySQL 8.4, Node Cron, SSE, dan Nginx. Target server Ubuntu 2–8 GB RAM; tidak menggunakan Redis atau scheduler berbayar.

## Status implementasi

Versi awal ini memiliki backend dan database nyata. **Default adalah sandbox**: akun simulasi menghasilkan status `simulated`, bukan `published`, dan tidak menghubungi API publikasi.

| Area        | Tersedia                                                                                                                 | Batas saat ini                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Autentikasi | JWT cookie HttpOnly, refresh rotation, logout, role, pengguna, sesi, ubah profil, token reset sekali pakai               | Reset diterbitkan Super Admin; tidak ada email reset otomatis                                                                                   |
| Dashboard   | Hitungan database, aktivitas, RAM proses, penyimpanan media, akun                                                        | Grafik memuat publikasi nyata saja; CPU adalah load host di API, bukan persentase container                                                     |
| Publisher   | Streaming upload, FFprobe, dedup SHA-256, preview, draft/edit, duplikasi, teks per akun, jadwal                          | Publikasi video; gambar hanya disimpan dan dipratinjau. Thumbnail/cover per platform belum tersedia                                             |
| Kalender    | Bulan/minggu/hari, filter, drag-and-drop jadwal WIB                                                                      | Memuat 50 konten terbaru; pindah tanggal menetapkan 09.00 WIB                                                                                   |
| Antrean     | Persisten MySQL, locking, 1–2 worker, pause/resume/cancel sebelum upload, retry, lease, ID eksternal                     | Progres berupa tahapan, bukan byte eksternal. Upload yang sedang berjalan tidak dapat dijeda/dibatalkan. Hasil ambigu perlu rekonsiliasi manual |
| OAuth       | Google, Facebook Login untuk Facebook/Instagram, TikTok; multiakun; token terenkripsi                                    | Belum diuji dengan kredensial nyata. Meta menggunakan satu halaman respons akun; pagination akun belum tersedia                                 |
| YouTube     | Inisialisasi resumable upload dan streaming video                                                                        | Resume dari offset belum otomatis; Shorts ditentukan YouTube. Status terbit berarti upload diterima, bukan verifikasi processing selesai        |
| Facebook    | Start, streaming upload, finish Reels                                                                                    | Setelah diterima, status `action_required` sampai diverifikasi di Page; polling status belum tersedia                                           |
| Instagram   | Container Reels melalui URL HTTPS bertanda tangan, polling, media_publish                                                | Memerlukan akun professional dan izin Meta; timeout processing memerlukan rekonsiliasi                                                          |
| TikTok      | Upload ke inbox draft resmi                                                                                              | Maksimal 64 MB dalam adapter satu chunk; Direct Post belum diimplementasikan. Editing/caption/publikasi akhir dilakukan di aplikasi TikTok      |
| AI          | OpenAI-compatible, OpenRouter, Gemini-compatible, Anthropic, custom host allowlist; kunci terenkripsi; persetujuan draft | Memerlukan provider/model/key; tidak memverifikasi sumber otomatis; tidak pernah dipanggil selama pengujian                                     |
| Telegram    | Webhook secret, whitelist privat, notifikasi, `/start`, `/queue`, `/status`, `/server`                                   | Upload, caption AI, pemilihan platform, jadwal, pembatalan, dan persetujuan dari Telegram belum tersedia                                        |
| Pustaka     | Pencarian, preview, ukuran/durasi, dedup, hapus dengan perlindungan referensi                                            | Kategori dapat diedit dari preview. Retensi opsional: MEDIA_RETENTION_DAYS, default 0 (mati); media yang dirujuk selalu dipertahankan           |
| Analytics   | Skema penyimpanan dan empty state yang jujur                                                                             | Pengambilan statistik platform serta filter/grafik performa belum diimplementasikan                                                             |
| Monitoring  | System log, filter, ekspor, SSE, rotasi log 30 hari                                                                      | Audit log tersimpan terpisah; belum ada halaman audit khusus                                                                                    |

Jangan menganggap adapter eksternal telah lulus uji produksi. Lihat [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) dan [docs/TESTING.md](docs/TESTING.md).

## Instalasi lokal

Prasyarat: Node.js 24+, Docker Engine/Desktop dan Docker Compose. Windows: aktifkan Docker Desktop dengan Linux containers. Ubuntu: gunakan instalasi Docker resmi yang sudah disiapkan administrator.

```sh
npm ci
node scripts/setup.mjs
docker compose up -d --build
docker compose ps
```

Buka **http://localhost:2314**. Username awal `admin`; password acak berada pada `ADMIN_PASSWORD` di `.env`. Setup menolak menimpa `.env` yang sudah ada. Akun bootstrap hanya dibuat jika tabel pengguna kosong; mengubah environment tidak mereset password akun yang sudah dibuat.

Database tidak mempublikasikan port ke host. Frontend hanya bind ke `127.0.0.1`. Ubah `PORT` di `.env` dan samakan `APP_URL` jika port berubah. Semua jadwal disimpan UTC dan ditampilkan Asia/Jakarta. Jangan masukkan kredensial ke Git, chat publik, atau log.

## Struktur

```text
backend/
  src/         # auth, media, posts, oauth, queue, publish, ai, telegram
  migrations/  # migrasi berurutan, ledger schema_migrations
  test/        # unit/security tests
frontend/
  src/         # React dashboard, API client, Tailwind/CSS
scripts/       # setup secret, smoke integration test
docs/          # API, integrasi, pengujian
docker-compose.yml
nginx.conf
install.sh / update.sh / backup.sh / restore.sh
AGENTS.md
```

Database mencakup seluruh 19 tabel minimum brief, ditambah `schema_migrations`, `oauth_states`, dan `password_resets`. Foreign key menjaga referensi; indeks mendukung klaim antrean dan penelusuran waktu. Migrasi menggunakan advisory lock. DDL MySQL tidak transaksional: setiap perintah awal memakai `IF NOT EXISTS`, dan ledger dicatat setelah seluruh berkas berhasil. Jangan mengedit migrasi yang sudah diterapkan; tambahkan berkas bernomor baru.

## Alur sandbox

1. Login dan buka **Akun Sosial**; tambahkan akun **Sandbox** pada platform pilihan.
2. Unggah video vertikal 9:16 melalui **Buat Konten**.
3. Pilih akun simulasi, simpan draft atau kirim ke antrean.
4. Pantau status **Simulasi selesai**; tidak ada konten yang dikirim ke internet.
5. Untuk pengujian otomatis, jalankan `node scripts/smoke.mjs`. Skrip memerlukan FFmpeg pada host dan membuat data berlabel `[UJI SANDBOX]`.

## Development

```sh
npm run check
npm test
npm run build
npm run dev -w frontend
```

Vite menggunakan port 5173 dan proxy API 2315. Untuk menjalankan backend langsung (`npm run dev -w backend`), sediakan MySQL yang dapat dijangkau melalui variabel DB di `.env`; Compose default sengaja tidak membuka MySQL. Alternatif paling sederhana adalah rebuild Compose setelah perubahan. FFprobe wajib tersedia di host backend; image Docker sudah menyediakannya. Aplikasi hanya memeriksa media, tidak melakukan transcoding otomatis.

## Deployment Ubuntu, domain, dan SSL

1. Salin source dan lockfile ke direktori proyek khusus. Jalankan setup dan isi konfigurasi produksi.
2. Set `NODE_ENV=production`, `APP_URL=https://domain-anda`, secret kuat, dan kredensial database unik.
3. Jalankan `bash install.sh`; tunggu seluruh health check sehat.
4. Reverse proxy HTTPS yang sudah dikelola server meneruskan domain ke `127.0.0.1:2314`. Sertifikat TLS dapat dikelola oleh Certbot pada proxy host. Konfigurasi proxy harus mengizinkan upload sesuai `MAX_UPLOAD_MB`, menonaktifkan buffering untuk SSE, dan memberikan timeout upload yang memadai.
5. Samakan `client_max_body_size` pada `nginx.conf` dengan batas upload aplikasi bila diubah. Sesuaikan limit RAM melalui `DB_MEMORY_LIMIT`, `BACKEND_MEMORY_LIMIT`, `FRONTEND_MEMORY_LIMIT`.
6. Pastikan callback OAuth persis sama dengan `APP_URL`; daftarkan app review dan scopes sesuai platform.

Jangan mengubah container proyek lain. Skrip hanya menjalankan proyek Compose `menerimainfo`; jika nama tersebut telah dipakai oleh instalasi lain, tentukan nama proyek unik sebelum instalasi. Tidak ada akses shell dari dashboard.

Publikasi nyata memerlukan **dua** nilai: `PUBLISH_MODE=live` dan `ENABLE_LIVE_PUBLISH=true`, ditambah akun OAuth nyata. Aktifkan hanya setelah pengujian platform dan persetujuan admin. Tindakan kirim/jadwal juga meminta konfirmasi di UI.

## Update, backup, restore

`bash backup.sh` menghasilkan dump SQL dan arsip media di `backups/`. Jalankan ketika tidak ada upload/penghapusan aktif untuk snapshot media yang konsisten. Simpan backup terenkripsi di lokasi lain. Simpan `.env` secara terpisah; kehilangan `ENCRYPTION_KEY` membuat token lama tidak dapat dibaca.

`bash update.sh` (atau `update` di Windows / `npm run update`) memeriksa versi/tag terbaru dari GitHub (`Tsenkuu/MEDKOMU`), membuat backup otomatis (saat Docker aktif di Linux), menarik pembaruan, membangun ulang image/aplikasi, lalu memperbarui container tanpa menghapus volume. Jalankan saat tidak ada upload aktif; lease yang terputus masuk `action_required` untuk menghindari duplikasi.

Restore bersifat destruktif dan harus disetujui operator:

```sh
bash restore.sh backups/database-TIMESTAMP.sql backups/media-TIMESTAMP.tar.gz --confirm-overwrite
```

Restore memakai arsip tepercaya yang dibuat skrip proyek. Uji pemulihan pada deployment terisolasi terlebih dahulu. Jangan menjalankan `docker compose down -v` untuk update biasa.

## Troubleshooting

- **Login gagal:** periksa bootstrap pertama dan cookie; production memerlukan HTTPS. Akun yang sudah ada memakai password database, bukan nilai `.env` yang baru.
- **Container backend tidak sehat:** `docker compose logs --tail=100 backend`; periksa secret, koneksi DB, dan migrasi.
- **Video ditolak:** periksa rasio, resolusi, durasi, format file sebenarnya, dan ukuran. Batas aplikasi sengaja konservatif; bukan jaminan validasi lengkap seluruh codec platform.
- **OAuth gagal:** periksa redirect URI, scope, app review, dan masa berlaku. Facebook Page token tanpa refresh token memerlukan OAuth ulang saat kedaluwarsa.
- **Action Required:** jangan membuat salinan untuk mencoba ulang sebelum memeriksa hasil di platform. Sesi upload/ID container tersimpan di database untuk rekonsiliasi administrator; UI rekonsiliasi belum tersedia.
- **AI custom ditolak:** hostname HTTPS harus termasuk `AI_ALLOWED_HOSTS`; alamat privat dan IP literal ditolak. Untuk produksi, gunakan egress firewall untuk mencegah DNS rebinding.
- **CSS tidak tampil:** jalankan build frontend, pastikan `dist/assets/*.css` disalin ke Nginx, lalu refresh cache browser.

## Tutorial Cepat Menjalankan di Server (Docker)

```sh
git clone https://github.com/Tsenkuu/MEDKOMU.git
cd MEDKOMU
node scripts/setup.mjs
bash install.sh
```

Akses melalui `http://localhost:2314` (atau domain reverse proxy HTTPS Anda). Login awal memakai username `admin` dan password pada `ADMIN_PASSWORD` di `.env`. Untuk memperbarui aplikasi ke versi terbaru dari GitHub di kemudian hari, cukup jalankan `bash update.sh` (Linux/Ubuntu) atau `update` (Windows).

---

Creator: **[@px.yoga](https://instagram.com/px.yoga)**
