import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { rows, run, transaction, json } from './db.js';
import { AppError } from './security.js';
import { audit } from './log.js';
const schema = z.object({
  title: z.string().min(1).max(255),
  caption: z.string().max(10000).default(''),
  hashtags: z.string().max(2000).default(''),
  mediaId: z.string().uuid().nullable(),
  accounts: z.array(z.string().uuid()).max(20).default([]),
  privacy: z.enum(['private', 'public', 'unlisted']).default('private'),
  action: z.enum(['draft', 'publish', 'schedule']),
  scheduledAt: z.iso.datetime({ offset: true }).nullable().optional(),
  overrides: z
    .record(
      z.string(),
      z.object({
        title: z.string().max(255).optional(),
        caption: z.string().max(10000).optional(),
        hashtags: z.string().max(2000).optional(),
      }),
    )
    .default({}),
  idempotencyKey: z.string().uuid(),
});
export const postRouter = Router();
postRouter.get('/', async (req, res) => {
  const page = Math.max(1, Math.min(10000, Math.floor(Number(req.query.page) || 1)));
  const status = String(req.query.status || '');
  const q = String(req.query.q || '').slice(0, 100);
  const where = `WHERE p.title LIKE ? ${status ? 'AND p.status=?' : ''}`;
  const values = status ? [`%${q}%`, status] : [`%${q}%`];
  const items = await rows(
    `SELECT p.*,m.name AS media_name,m.mime FROM posts p LEFT JOIN media_files m ON m.id=p.media_id ${where} ORDER BY p.created_at DESC LIMIT 50 OFFSET ${(page - 1) * 50}`,
    values,
  );
  for (const p of items)
    p.targets = await rows(
      'SELECT t.*,a.platform,a.name,a.sandbox FROM post_targets t JOIN social_accounts a ON a.id=t.account_id WHERE t.post_id=?',
      [p.id],
    );
  const [total] = await rows(`SELECT COUNT(*) AS total FROM posts p ${where}`, values);
  res.json({ items, total: total.total, page });
});
postRouter.post('/', async (req, res) => {
  const b = schema.extend({ editId: z.string().uuid().optional() }).parse(req.body);
  const id = b.editId || randomUUID();
  const result = await transaction(async (cx) => {
    const [existing] = await rows(
      'SELECT id FROM posts WHERE idempotency_key=?',
      [b.idempotencyKey],
      cx,
    );
    if (existing) return existing;
    if (b.action !== 'draft' && (!b.mediaId || !b.accounts.length))
      throw new AppError(400, 'Pilih media dan minimal satu akun tujuan.');
    if (
      b.action === 'schedule' &&
      (!b.scheduledAt || Date.parse(b.scheduledAt) < Date.now() + 30000)
    )
      throw new AppError(400, 'Jadwal harus setidaknya 30 detik di masa depan.');
    const scheduled = b.action === 'schedule' ? new Date(b.scheduledAt!) : null;
    const status = b.action === 'draft' ? 'draft' : scheduled ? 'scheduled' : 'pending';
    let media: any = null;
    if (b.mediaId) {
      [media] = await rows('SELECT * FROM media_files WHERE id=? FOR UPDATE', [b.mediaId], cx);
      if (!media) throw new AppError(400, 'Media tidak ditemukan.');
    }
    if (b.editId) {
      const [draft] = await rows('SELECT status FROM posts WHERE id=? FOR UPDATE', [id], cx);
      if (draft?.status !== 'draft') throw new AppError(409, 'Hanya draft yang dapat diedit.');
      await run('DELETE FROM post_targets WHERE post_id=?', [id], cx);
      await run(
        'UPDATE posts SET media_id=?,title=?,caption=?,hashtags=?,privacy=?,status=?,scheduled_at=?,idempotency_key=? WHERE id=?',
        [
          b.mediaId,
          b.title,
          b.caption,
          b.hashtags,
          b.privacy,
          status,
          scheduled,
          b.idempotencyKey,
          id,
        ],
        cx,
      );
    } else
      await run(
        'INSERT INTO posts(id,user_id,media_id,title,caption,hashtags,privacy,status,scheduled_at,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [
          id,
          req.user.id,
          b.mediaId,
          b.title,
          b.caption,
          b.hashtags,
          b.privacy,
          status,
          scheduled,
          b.idempotencyKey,
        ],
        cx,
      );
    for (const accountId of new Set(b.accounts)) {
      const [a] = await rows('SELECT * FROM social_accounts WHERE id=?', [accountId], cx);
      if (!a) throw new AppError(400, 'Akun tidak ditemukan.');
      if (b.action !== 'draft') {
        if (a.status !== 'connected') throw new AppError(400, 'Hubungkan ulang akun tujuan.');
        if (!media.mime.startsWith('video/'))
          throw new AppError(
            400,
            'Publisher versi ini memerlukan video. Gambar dapat disimpan di pustaka.',
          );
        if (media.width / media.height > 0.58 || media.width / media.height < 0.55)
          throw new AppError(400, 'Gunakan video vertikal 9:16.');
        if (media.width < 540 || media.height < 960)
          throw new AppError(400, 'Resolusi minimal 540 × 960.');
        const max = a.platform === 'facebook' ? 90 : a.platform === 'youtube' ? 180 : 600;
        if (!media.duration || media.duration < 3 || media.duration > max)
          throw new AppError(
            400,
            `Durasi ${a.platform} harus 3–${max} detik. Batas konservatif aplikasi.`,
          );
      }
      const target = randomUUID();
      await run(
        'INSERT INTO post_targets(id,post_id,account_id,overrides,status) VALUES (?,?,?,?,?)',
        [target, id, accountId, JSON.stringify(b.overrides[accountId] || {}), status],
        cx,
      );
      if (b.action !== 'draft')
        await run(
          'INSERT INTO upload_jobs(id,target_id,status,available_at,sandbox) VALUES (?,?,?,?,?)',
          [randomUUID(), target, status, scheduled || new Date(), a.sandbox],
          cx,
        );
    }
    if (scheduled)
      await run('INSERT INTO scheduled_posts(post_id,due_at) VALUES (?,?)', [id, scheduled], cx);
    return { id };
  });
  await audit(req.user.id, 'post.create', result.id);
  res.status(201).json(result);
});
postRouter.post('/:id/duplicate', async (req, res) => {
  const id = randomUUID();
  await transaction(async (cx) => {
    const [p] = await rows('SELECT * FROM posts WHERE id=?', [req.params.id], cx);
    if (!p) throw new AppError(404, 'Konten tidak ditemukan.');
    await run(
      "INSERT INTO posts(id,user_id,media_id,title,caption,hashtags,privacy,status,idempotency_key) VALUES (?,?,?,?,?,?,?,'draft',?)",
      [
        id,
        req.user.id,
        p.media_id,
        `${p.title.slice(0, 240)} (salinan)`,
        p.caption,
        p.hashtags,
        p.privacy,
        randomUUID(),
      ],
      cx,
    );
    for (const t of await rows('SELECT * FROM post_targets WHERE post_id=?', [p.id], cx))
      await run(
        "INSERT INTO post_targets(id,post_id,account_id,overrides,status) VALUES (?,?,?,?,'draft')",
        [randomUUID(), id, t.account_id, JSON.stringify(json(t.overrides))],
        cx,
      );
  });
  res.status(201).json({ id });
});
postRouter.post('/:id/cancel', async (req, res) => {
  await transaction(async (cx) => {
    const jobs = await rows(
      'SELECT j.status FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id WHERE t.post_id=? FOR UPDATE',
      [req.params.id],
      cx,
    );
    if (
      !jobs.length ||
      jobs.some(
        (j) => !['scheduled', 'pending', 'paused', 'failed', 'cancelled'].includes(j.status),
      )
    )
      throw new AppError(409, 'Jadwal sedang diproses atau telah selesai.');
    await run(
      "UPDATE upload_jobs j JOIN post_targets t ON t.id=j.target_id SET j.status='cancelled' WHERE t.post_id=?",
      [req.params.id],
      cx,
    );
    await run("UPDATE post_targets SET status='cancelled' WHERE post_id=?", [req.params.id], cx);
    await run("UPDATE posts SET status='cancelled' WHERE id=?", [req.params.id], cx);
    await run('DELETE FROM scheduled_posts WHERE post_id=?', [req.params.id], cx);
  });
  await audit(req.user.id, 'post.cancel', String(req.params.id));
  res.json({ ok: true });
});
postRouter.patch('/:id/schedule', async (req, res) => {
  const b = z.object({ scheduledAt: z.iso.datetime({ offset: true }) }).parse(req.body);
  if (Date.parse(b.scheduledAt) < Date.now() + 30000)
    throw new AppError(400, 'Jadwal harus di masa depan.');
  await transaction(async (cx) => {
    const jobs = await rows(
      'SELECT j.* FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id WHERE t.post_id=? FOR UPDATE',
      [req.params.id],
      cx,
    );
    if (!jobs.length || jobs.some((j) => !['scheduled', 'pending', 'paused'].includes(j.status)))
      throw new AppError(409, 'Konten ini tidak dapat dijadwalkan ulang.');
    const date = new Date(b.scheduledAt);
    await run(
      "UPDATE upload_jobs j JOIN post_targets t ON t.id=j.target_id SET j.status='scheduled',j.available_at=? WHERE t.post_id=?",
      [date, req.params.id],
      cx,
    );
    await run("UPDATE post_targets SET status='scheduled' WHERE post_id=?", [req.params.id], cx);
    await run(
      "UPDATE posts SET status='scheduled',scheduled_at=? WHERE id=?",
      [date, req.params.id],
      cx,
    );
    await run(
      'INSERT INTO scheduled_posts(post_id,due_at) VALUES (?,?) ON DUPLICATE KEY UPDATE due_at=VALUES(due_at)',
      [req.params.id, date],
      cx,
    );
  });
  await audit(req.user.id, 'post.reschedule', String(req.params.id));
  res.json({ ok: true });
});
postRouter.delete('/:id', async (req, res) => {
  await transaction(async (cx) => {
    const jobs = await rows(
      'SELECT j.status FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id WHERE t.post_id=? FOR UPDATE',
      [req.params.id],
      cx,
    );
    if (jobs.some((j) => !['cancelled', 'failed'].includes(j.status)))
      throw new AppError(
        409,
        'Batalkan semua antrean sebelum menghapus konten. Konten terbit dipertahankan.',
      );
    await run('DELETE FROM posts WHERE id=?', [req.params.id], cx);
  });
  await audit(req.user.id, 'post.delete', String(req.params.id));
  res.json({ ok: true });
});
