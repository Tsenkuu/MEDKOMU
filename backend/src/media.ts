import { Router } from 'express';
import multer from 'multer';
import { randomUUID, createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileTypeFromFile } from 'file-type';
import path from 'node:path';
import { rows, run, transaction } from './db.js';
import { config } from './config.js';
import { AppError } from './security.js';
import { audit } from './log.js';
import { z } from 'zod';
await mkdir(config.media, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.media,
    filename: (_req, _file, cb) => cb(null, randomUUID()),
  }),
  limits: { fileSize: config.maxUpload, files: 1, fields: 2 },
  fileFilter: (_req, file, cb) => {
    const valid =
      /\.(mp4|mov|jpg|jpeg|png)$/i.test(file.originalname) &&
      ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png'].includes(file.mimetype);
    cb(valid ? null : (new AppError(400, 'Gunakan MP4, MOV, JPG, atau PNG.') as any), valid);
  },
});
const exec = promisify(execFile);
export async function inspectMedia(file: string) {
  const { stdout } = await exec(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,width,height',
      '-of',
      'json',
      file,
    ],
    { timeout: 30000, maxBuffer: 1024 * 1024 },
  );
  const p = JSON.parse(stdout);
  const video = p.streams?.find((s: any) => s.codec_type === 'video');
  if (!video) throw new AppError(400, 'Media tidak memiliki stream visual.');
  return {
    duration: Number(p.format?.duration) || null,
    width: video.width || null,
    height: video.height || null,
  };
}
export const mediaRouter = Router();
let receiving = 0;
mediaRouter.post('/', (_req, res, next) => {
  if (receiving >= 2)
    return next(new AppError(429, 'Dua unggahan sedang berlangsung. Coba lagi setelah selesai.'));
  receiving++;
  let released = false;
  const release = () => {
    if (!released) {
      receiving--;
      released = true;
    }
  };
  res.once('finish', release);
  res.once('close', release);
  next();
});
mediaRouter.patch('/:id', async (req, res) => {
  const { category } = z.object({ category: z.string().trim().min(1).max(80) }).parse(req.body);
  const result = await run('UPDATE media_files SET category=? WHERE id=?', [
    category,
    req.params.id,
  ]);
  if (!result.affectedRows) throw new AppError(404, 'Media tidak ditemukan.');
  await audit(req.user.id, 'media.category', String(req.params.id));
  res.json({ ok: true });
});
mediaRouter.get('/', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 100);
  res.json(
    await rows(
      'SELECT id,name,mime,size,duration,width,height,category,created_at FROM media_files WHERE name LIKE ? ORDER BY created_at DESC LIMIT 100',
      [`%${q}%`],
    ),
  );
});
mediaRouter.post('/', upload.single('file'), async (req, res) => {
  const f = req.file;
  if (!f) throw new AppError(400, 'File wajib diunggah.');
  let persisted = false;
  try {
    const type = await fileTypeFromFile(f.path);
    if (
      !type ||
      !['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png'].includes(type.mime) ||
      type.mime !== f.mimetype
    )
      throw new AppError(400, 'Isi file tidak sesuai tipe media.');
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(f.path)) digest.update(chunk);
    const sha = digest.digest('hex');
    const [existing] = await rows('SELECT id,name FROM media_files WHERE sha256=?', [sha]);
    if (existing) {
      await unlink(f.path);
      res.json({ ...existing, duplicate: true });
      return;
    }
    const meta = await inspectMedia(f.path);
    const id = randomUUID();
    await transaction(async (cx) => {
      await cx.query(
        "INSERT IGNORE INTO app_settings(setting_key,value) VALUES ('storage_lock','true')",
      );
      await rows(
        "SELECT setting_key FROM app_settings WHERE setting_key='storage_lock' FOR UPDATE",
        [],
        cx,
      );
      const [usage] = await rows('SELECT COALESCE(SUM(size),0) AS used FROM media_files', [], cx);
      if (Number(usage.used) + f.size > config.storageLimit)
        throw new AppError(413, 'Batas penyimpanan tercapai.');
      await run(
        'INSERT INTO media_files(id,user_id,name,path,mime,size,sha256,duration,width,height) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [
          id,
          req.user.id,
          f.originalname.slice(0, 255),
          path.basename(f.path),
          type.mime,
          f.size,
          sha,
          meta.duration,
          meta.width,
          meta.height,
        ],
        cx,
      );
    });
    persisted = true;
    await audit(req.user.id, 'media.upload', id);
    res.status(201).json({ id, name: f.originalname, ...meta });
  } catch (e) {
    if (!persisted) await unlink(f.path).catch(() => {});
    throw e;
  }
});
mediaRouter.get('/:id/file', async (req, res) => {
  const [f] = await rows('SELECT path,mime FROM media_files WHERE id=?', [req.params.id]);
  if (!f) throw new AppError(404, 'Media tidak ditemukan.');
  res.setHeader('Content-Type', f.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(path.join(config.media, f.path));
});
mediaRouter.delete('/:id', async (req, res) => {
  const file = await transaction(async (cx) => {
    const [f] = await rows('SELECT * FROM media_files WHERE id=? FOR UPDATE', [req.params.id], cx);
    if (!f) throw new AppError(404, 'Media tidak ditemukan.');
    const [used] = await rows('SELECT COUNT(*) AS n FROM posts WHERE media_id=?', [f.id], cx);
    if (used.n)
      throw new AppError(
        409,
        'Media masih digunakan konten. Hapus konten terkait terlebih dahulu.',
      );
    await run('DELETE FROM media_files WHERE id=?', [f.id], cx);
    return f;
  });
  await unlink(path.join(config.media, file.path)).catch(() => {});
  await audit(req.user.id, 'media.delete', file.id);
  res.json({ ok: true });
});
