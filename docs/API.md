# REST API

Endpoint tambahan: `PATCH /api/media/:id` menerima `{category}`. `POST /api/posts/:id/cancel` membatalkan seluruh job yang belum berjalan dalam satu transaksi, serta menghapus entri jadwal.

Base path `/api`. JSON untuk request biasa; multipart field `file` untuk upload. Semua mutasi browser memerlukan cookie login, `Origin` sama dengan `APP_URL`, dan `X-Requested-With: menerimainfo`. Webhook Telegram menggunakan secret header terpisah. Error mengembalikan `{ "error": "pesan" }`.

| Method dan path                                         | Fungsi                                                  |
| ------------------------------------------------------- | ------------------------------------------------------- |
| GET `/health`                                           | Health check database dan mode                          |
| POST `/auth/login`                                      | `{username,password}`; set access/refresh cookies       |
| POST `/auth/refresh`                                    | Rotasi refresh token sekali pakai                       |
| POST `/auth/logout`                                     | Cabut sesi dan hapus cookies                            |
| GET `/auth/me`, `/auth/sessions`                        | Identitas dan sesi sendiri                              |
| DELETE `/auth/sessions/:id`                             | Cabut sesi sendiri                                      |
| PATCH `/auth/profile`                                   | `{username,currentPassword,password}`; cabut semua sesi |
| GET/POST `/auth/users`                                  | Daftar/tambah pengguna; Super Admin                     |
| POST `/auth/users/:id/reset`                            | Terbitkan token reset 15 menit; Super Admin             |
| POST `/auth/reset`                                      | `{token,password}`; token sekali pakai                  |
| GET/POST `/media`                                       | Cari `?q=...`; unggah media                             |
| GET `/media/:id/file`                                   | Media terlindungi login; mendukung byte range           |
| DELETE `/media/:id`                                     | Hapus media tanpa referensi konten                      |
| GET `/posts`                                            | `?status=draft&q=...&page=1`; 50 item/halaman           |
| POST `/posts`                                           | Buat atau edit draft, jadwalkan, kirim                  |
| POST `/posts/:id/duplicate`                             | Salin konten sebagai draft                              |
| PATCH `/posts/:id/schedule`                             | `{scheduledAt: ISO8601}`                                |
| DELETE `/posts/:id`                                     | Hapus draft atau konten dengan job cancelled/failed     |
| GET `/accounts`, `/accounts/capabilities`               | Akun, scope, status konfigurasi                         |
| POST `/accounts/sandbox`                                | `{platform}`; Super Admin, sandbox saja                 |
| GET `/accounts/oauth/:platform/start`                   | URL OAuth; Super Admin                                  |
| GET `/accounts/oauth/:platform/callback`                | State + cookie binding; tidak memerlukan access cookie  |
| DELETE `/accounts/:id`                                  | Putus koneksi yang tidak digunakan konten; Super Admin  |
| GET `/queue`                                            | 100 job terbaru                                         |
| POST `/queue/:id/pause`, `/resume`, `/cancel`, `/retry` | Transisi tervalidasi server                             |
| GET `/dashboard`, `/analytics`                          | Ringkasan database; analytics tersedia jika tersimpan   |
| GET `/events`                                           | SSE `refresh` setiap 5 detik; sesi diperiksa ulang      |
| GET `/logs`                                             | `q`, `category`, `export=true`; Super Admin             |
| GET `/settings`                                         | Konfigurasi tanpa secret; Super Admin                   |
| GET `/ai/providers`                                     | Provider tanpa key                                      |
| PUT `/ai/providers/:id`                                 | `{model,baseUrl,key}`; Super Admin                      |
| POST `/ai/generate`                                     | `{provider,kind,topic,sources,consent:true}`            |
| POST `/ai/:id/approve`                                  | Persetujuan editorial; Super Admin                      |
| POST `/telegram/webhook`                                | Webhook bot dengan secret header                        |

Contoh payload konten:

```json
{
  "title": "Sejarah pendidikan",
  "caption": "Bahan yang telah diperiksa editor.",
  "hashtags": "#sejarah #edukasi",
  "mediaId": "UUID_MEDIA",
  "accounts": ["UUID_AKUN"],
  "privacy": "private",
  "action": "schedule",
  "scheduledAt": "2026-12-01T09:00:00+07:00",
  "overrides": {},
  "idempotencyKey": "UUID_REQUEST"
}
```

`action` adalah `draft`, `publish`, atau `schedule`. Untuk mengedit draft tambahkan `editId` dan gunakan idempotency key baru untuk operasi tersebut. Ulangi key yang sama ketika mencoba ulang request yang hasilnya belum diterima. Constraint unique mencegah konten ganda; request serentak dapat menghasilkan 409, lalu klien dapat meminta ulang.

`simulated` merupakan status tambahan khusus hasil sandbox. `action_required` tidak dapat dicoba ulang dari UI karena hasil platform mungkin sudah terbentuk. `published` dan riwayat sandbox tidak boleh digabung untuk analytics.
