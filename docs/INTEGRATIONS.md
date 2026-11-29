# Integrasi resmi

Dokumentasi diperiksa pada 29 November 2026. Tidak ada kredensial eksternal yang disertakan dan tidak ada publikasi nyata yang dilakukan selama pembangunan.

## YouTube

Aktifkan YouTube Data API v3, buat OAuth Web Application, isi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`. Daftarkan callback `APP_URL/api/accounts/oauth/youtube/callback`. Scope: `youtube.upload` dan `youtube.readonly`. Flow memakai state sekali pakai dan PKCE S256. Refresh token disimpan terenkripsi dan digunakan sebelum access token kedaluwarsa. Proyek API yang belum diaudit dapat dibatasi ke video privat.

- [OAuth web server](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Resumable upload](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol)
- [Videos insert dan batas audit](https://developers.google.com/youtube/data/docs/videos/insert)

## Facebook dan Instagram

Isi `META_APP_ID`, `META_APP_SECRET`, dan `META_GRAPH_VERSION` yang masih didukung aplikasi Anda. Versi dikonfigurasi, tidak otomatis mengikuti perubahan API. Daftarkan kedua callback `/api/accounts/oauth/facebook/callback` dan `/api/accounts/oauth/instagram/callback`.

Facebook memerlukan Page dan izin `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Instagram versi ini menggunakan Facebook Login, akun professional yang terhubung ke Page, serta `instagram_basic` dan `instagram_content_publish`. Review/advanced access dan Page Publishing Authorization dapat diperlukan.

Facebook memulai upload, mengirim berkas, lalu menyelesaikan Reels. Status hasil perlu diperiksa di Page. Instagram membutuhkan URL media HTTPS yang dapat diakses Meta; aplikasi menyediakan tautan HMAC berumur dua jam, membuat container, menunggu `FINISHED`, lalu memanggil `media_publish`.

- [Facebook Reels publishing](https://developers.facebook.com/documentation/video-api/guides/reels-publishing)
- [Instagram content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
- [Facebook OAuth manual flow](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow)

## TikTok

Isi `TIKTOK_CLIENT_KEY` dan `TIKTOK_CLIENT_SECRET`; daftarkan callback `/api/accounts/oauth/tiktok/callback`. Scope versi ini: `user.info.basic,video.upload`. Adapter memakai `inbox/video/init` dan upload berkas. Pengguna harus membuka notifikasi inbox TikTok untuk menyelesaikan publikasi. Refresh token baru menggantikan token lama jika TikTok melakukan rotasi.

Direct Post belum tersedia. Implementasi lanjutan memerlukan scope `video.publish`, creator-info query, pemilihan privasi berdasarkan akun, consent, UX compliance, dan audit TikTok. Jangan menyebut inbox upload sebagai publikasi selesai.

- [Upload to inbox](https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video)
- [Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post)
- [Token lifecycle](https://developers.tiktok.com/docs/en/oauth-user-access-token-management)

## AI

Konfigurasi provider melalui Pengaturan. ID model harus tersedia pada akun provider; aplikasi tidak memilih model berbayar otomatis. Panggilan hanya dilakukan setelah pengguna menyetujui checkbox biaya dan pengiriman bahan.

| Provider          | Base URL                                                  |
| ----------------- | --------------------------------------------------------- |
| OpenAI            | `https://api.openai.com/v1`                               |
| OpenRouter        | `https://openrouter.ai/api/v1`                            |
| Gemini compatible | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Anthropic         | `https://api.anthropic.com/v1`                            |
| Custom            | Host HTTPS dalam `AI_ALLOWED_HOSTS`                       |

Anthropic menggunakan Messages API; provider lainnya menggunakan Chat Completions-compatible API. Beberapa model memiliki parameter khusus dan mungkin memerlukan penyesuaian adapter. Semua hasil adalah draft; prompt sumber bukan verifikasi otomatis terhadap fakta sejarah.

- [OpenAI Chat API](https://developers.openai.com/api/reference/python/resources/chat)
- [Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)
- [Anthropic Messages](https://platform.claude.com/docs/en/build-with-claude/working-with-messages)
- [OpenRouter API](https://openrouter.ai/docs/api/reference/overview)

## Telegram

Buat bot lewat BotFather. Isi token dan whitelist User ID di `.env`. Buat `TELEGRAM_WEBHOOK_SECRET` minimal 32 karakter acak. Daftarkan webhook HTTPS ke `/api/telegram/webhook` dengan `secret_token` yang sama menggunakan Bot API. Jangan tempel URL yang mengandung token ke log atau tiket publik.

Webhook hanya memproses pesan privat dari whitelist; `update_id` dideduplikasi. Jika pengiriman balasan gagal setelah update dicatat, bot tidak mengulang balasan otomatis. Notifikasi tidak boleh dianggap antrean delivery yang dijamin.

- [Telegram Bot API](https://core.telegram.org/bots/api)
