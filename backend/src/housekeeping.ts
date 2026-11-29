import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { rows, run, transaction } from './db.js';
import { log } from './log.js';

// Disabled by default. Referenced files, including drafts, are always retained.
export async function housekeeping() {
  const days = Math.floor(Number(process.env.MEDIA_RETENTION_DAYS || 0));
  if (days > 0) {
    const candidates = await rows(
      'SELECT m.id FROM media_files m WHERE m.created_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY) AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.media_id=m.id) LIMIT 100',
      [days],
    );
    for (const item of candidates) {
      const removed = await transaction(async (cx) => {
        const [file] = await rows(
          'SELECT id,path FROM media_files WHERE id=? FOR UPDATE',
          [item.id],
          cx,
        );
        if (!file) return null;
        const [used] = await rows(
          'SELECT COUNT(*) AS n FROM posts WHERE media_id=?',
          [item.id],
          cx,
        );
        if (used.n) return null;
        await run('DELETE FROM media_files WHERE id=?', [item.id], cx);
        return file;
      });
      if (removed) {
        await unlink(path.join(config.media, removed.path)).catch(() => {});
        await log('system', 'info', `Retensi menghapus media tidak terpakai ${removed.id}`);
      }
    }
  }
  // Remove abandoned temporary uploads only after 24 hours; never follow symlinks.
  const known = new Set((await rows('SELECT path FROM media_files')).map((f) => f.path));
  for (const entry of await readdir(config.media, { withFileTypes: true })) {
    if (!entry.isFile() || known.has(entry.name)) continue;
    const file = path.join(config.media, entry.name);
    const info = await stat(file);
    if (info.mtimeMs < Date.now() - 86400000) await unlink(file).catch(() => {});
  }
  await run('DELETE FROM user_sessions WHERE expires_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)');
  await run(
    'DELETE FROM password_resets WHERE expires_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY)',
  );
}
