import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { config } from './config.js';
import { accessToken, remote } from './oauth.js';
import { AppError } from './security.js';
import { json, run } from './db.js';
export function mediaSignature(id: string, expires: string) {
  return createHmac('sha256', config.jwt).update(`${id}:${expires}`).digest('hex');
}
function mediaUrl(id: string) {
  const expires = String(Date.now() + 7200000);
  return `${config.url}/api/public-media/${id}?expires=${expires}&signature=${mediaSignature(id, expires)}`;
}
async function upload(
  url: string,
  token: string,
  file: string,
  size: number,
  headers: Record<string, string> = {},
) {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    !['www.googleapis.com', 'rupload.facebook.com', 'open-upload.tiktokapis.com'].some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    )
  )
    throw new AppError(409, 'Host unggahan API tidak berada dalam allowlist.');
  const response = await fetch(url, {
    method: parsed.hostname.includes('facebook') ? 'POST' : 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(size),
      ...headers,
    },
    body: createReadStream(file) as any,
    duplex: 'half',
    redirect: 'error',
    signal: AbortSignal.timeout(600000),
  } as any);
  if (!response.ok)
    throw new AppError(
      response.status,
      `Unggahan eksternal gagal (${response.status}). Periksa platform sebelum mencoba ulang.`,
    );
  return response.json().catch(() => ({})) as Promise<any>;
}
export async function publish(
  job: any,
): Promise<{ id: string; url?: string; actionRequired?: boolean; message?: string }> {
  if (job.sandbox) {
    if (config.mode !== 'sandbox') throw new AppError(409, 'Mode sandbox dinonaktifkan.');
    return { id: `simulated-${job.id}`, message: 'Simulasi lokal; tidak dikirim ke platform.' };
  }
  if (config.mode !== 'live' || !config.live)
    throw new AppError(
      409,
      'Publikasi nyata dinonaktifkan. Konfigurasi dan persetujuan diperlukan.',
    );
  const token = await accessToken(job.account_id),
    o = json(job.overrides) || {};
  const title = o.title || job.title,
    caption = `${o.caption ?? job.caption}\n${o.hashtags ?? job.hashtags}`.trim();
  const file = path.join(config.media, job.path);
  const checkpoint = async (data: object) => {
    await run('UPDATE upload_jobs SET external_session=? WHERE id=?', [
      JSON.stringify(data),
      job.id,
    ]);
  };
  if (job.platform === 'youtube') {
    const response = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Upload-Content-Length': String(job.size),
          'X-Upload-Content-Type': 'video/mp4',
        },
        body: JSON.stringify({
          snippet: { title: title.slice(0, 100), description: caption },
          status: { privacyStatus: job.privacy, selfDeclaredMadeForKids: false },
        }),
        signal: AbortSignal.timeout(60000),
      },
    );
    if (!response.ok) throw new AppError(response.status, 'YouTube menolak sesi unggahan.');
    const location = response.headers.get('location');
    if (!location) throw new AppError(502, 'YouTube tidak mengembalikan sesi unggahan.');
    await checkpoint({ platform: 'youtube', uploadUrl: location });
    const result = await upload(location, token, file, Number(job.size));
    if (!result.id) throw new AppError(502, 'ID YouTube belum tersedia; rekonsiliasi diperlukan.');
    return {
      id: result.id,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(result.id)}`,
    };
  }
  const graph = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}`;
  if (job.platform === 'facebook') {
    if (job.privacy !== 'public')
      throw new AppError(409, 'Facebook Page Reels hanya mendukung audiens publik.');
    const session = await remote(`${graph}/${job.external_id}/video_reels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ upload_phase: 'start' }),
    });
    await checkpoint({ platform: 'facebook', videoId: session.video_id });
    await upload(session.upload_url, token, file, Number(job.size), {
      Authorization: `OAuth ${token}`,
      offset: '0',
      file_size: String(job.size),
    });
    await remote(`${graph}/${job.external_id}/video_reels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        upload_phase: 'finish',
        video_id: session.video_id,
        video_state: 'PUBLISHED',
        title,
        description: caption,
      }),
    });
    return {
      id: session.video_id,
      actionRequired: true,
      message: 'Video diterima Facebook. Verifikasi pemrosesan di Page sebelum menandai terbit.',
    };
  }
  if (job.platform === 'instagram') {
    if (job.privacy !== 'public')
      throw new AppError(409, 'Instagram professional memerlukan pilihan publik.');
    if (!config.url.startsWith('https://'))
      throw new AppError(409, 'Instagram membutuhkan URL media HTTPS publik.');
    const useInstagramHost =
      String(job.scopes || '').includes('instagram_business_') ||
      process.env.INSTAGRAM_LOGIN_MODE === 'instagram_login';
    const igGraph = useInstagramHost
      ? `https://graph.instagram.com/${process.env.INSTAGRAM_GRAPH_VERSION || 'v21.0'}`
      : graph;
    const isImage = String(job.mime || '').startsWith('image/');
    const payload = isImage
      ? { image_url: mediaUrl(job.media_id), caption }
      : {
          media_type: 'REELS',
          video_url: mediaUrl(job.media_id),
          caption,
          share_to_feed: o.shareToFeed !== false,
        };
    const container = await remote(`${igGraph}/${job.external_id}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await checkpoint({
      platform: 'instagram',
      containerId: container.id,
      mediaType: isImage ? 'IMAGE' : 'REELS',
    });
    for (let attempt = 0; attempt < 12; attempt++) {
      const status = await remote(`${igGraph}/${container.id}?fields=status_code`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (status.status_code === 'FINISHED') {
        const result = await remote(`${igGraph}/${job.external_id}/media_publish`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ creation_id: container.id }),
        });
        return { id: result.id };
      }
      if (['ERROR', 'EXPIRED'].includes(status.status_code))
        throw new AppError(409, 'Pemrosesan Instagram gagal.');
      await new Promise((r) => setTimeout(r, 10000));
    }
    throw new AppError(
      409,
      'Instagram masih memproses; container disimpan untuk rekonsiliasi manual.',
    );
  }
  if (job.platform === 'tiktok') {
    const size = Number(job.size);
    if (size > 64 * 1024 * 1024)
      throw new AppError(
        409,
        'Adapter inbox TikTok saat ini dibatasi 64 MB; unggah manual untuk file lebih besar.',
      );
    const session = await remote('https://open.tiktokapis.com/v2/post/publish/inbox/video/init/', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: size,
          chunk_size: size,
          total_chunk_count: 1,
        },
      }),
    });
    await checkpoint({ platform: 'tiktok', publishId: session.data.publish_id });
    await upload(session.data.upload_url, token, file, size, {
      'Content-Range': `bytes 0-${size - 1}/${size}`,
    });
    return {
      id: session.data.publish_id,
      actionRequired: true,
      message:
        'Video dikirim ke inbox TikTok. Buka notifikasi TikTok untuk menyelesaikan editing dan publikasi.',
    };
  }
  throw new AppError(409, 'Platform tidak didukung.');
}
