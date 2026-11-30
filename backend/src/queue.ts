import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import cron from 'node-cron';
import type { PoolConnection } from 'mysql2/promise';
import { pool, rows, run, transaction } from './db.js';
import { publish } from './publish.js';
import { config } from './config.js';
import { AppError, retryDelay, canRetry } from './security.js';
import { log, audit } from './log.js';
import { notifyTelegram } from './telegram.js';
export async function syncPost(postId: string) {
  const ts = await rows('SELECT status FROM post_targets WHERE post_id=?', [postId]);
  const s = ts.map((t) => t.status);
  const status = s.every((v) => v === s[0])
    ? s[0]
    : s.includes('uploading')
      ? 'uploading'
      : s.includes('pending')
        ? 'pending'
        : s.includes('scheduled')
          ? 'scheduled'
          : s.includes('action_required')
            ? 'action_required'
            : s.includes('failed')
              ? 'failed'
              : 'partial';
  await run('UPDATE posts SET status=? WHERE id=?', [status || 'draft', postId]);
}
export async function scheduleDue() {
  await transaction(async (cx) => {
    await run(
      "UPDATE upload_jobs SET status='pending' WHERE status='scheduled' AND available_at<=UTC_TIMESTAMP()",
      [],
      cx,
    );
    await run(
      "UPDATE post_targets t JOIN upload_jobs j ON j.target_id=t.id SET t.status=j.status WHERE t.status='scheduled' AND j.status='pending'",
      [],
      cx,
    );
    await run(
      "UPDATE posts p JOIN scheduled_posts s ON s.post_id=p.id SET p.status='pending' WHERE s.due_at<=UTC_TIMESTAMP() AND p.status='scheduled'",
      [],
      cx,
    );
    await run('DELETE FROM scheduled_posts WHERE due_at<=UTC_TIMESTAMP()', [], cx);
  });
}
export async function claim() {
  return transaction(async (cx) => {
    const [j] = await rows(
      "SELECT id FROM upload_jobs WHERE status='pending' AND available_at<=UTC_TIMESTAMP() ORDER BY available_at LIMIT 1 FOR UPDATE SKIP LOCKED",
      [],
      cx,
    );
    if (!j) return null;
    await run(
      "UPDATE upload_jobs SET status='uploading',attempts=attempts+1,progress=5,lease_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE) WHERE id=?",
      [j.id],
      cx,
    );
    await run(
      "UPDATE post_targets t JOIN upload_jobs j ON j.target_id=t.id SET t.status='uploading' WHERE j.id=?",
      [j.id],
      cx,
    );
    const [full] = await rows(
      'SELECT j.*,t.post_id,t.account_id,t.overrides,a.platform,a.external_id,a.scopes,p.title,p.caption,p.hashtags,p.privacy,p.media_id,m.path,m.size,m.mime FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id JOIN social_accounts a ON a.id=t.account_id JOIN posts p ON p.id=t.post_id JOIN media_files m ON m.id=p.media_id WHERE j.id=?',
      [j.id],
      cx,
    );
    return full;
  });
}
export async function executeJob(j: any) {
  await syncPost(j.post_id);
  try {
    const result = await publish(j);
    const status = j.sandbox
      ? 'simulated'
      : result.actionRequired
        ? 'action_required'
        : 'published';
    await transaction(async (cx) => {
      await run(
        'UPDATE upload_jobs SET status=?,progress=100,lease_until=NULL,error=? WHERE id=?',
        [status, result.message || null, j.id],
        cx,
      );
      await run(
        'UPDATE post_targets SET status=?,external_post_id=?,external_url=? WHERE id=?',
        [status, result.id, result.url || null, j.target_id],
        cx,
      );
      await run(
        'INSERT INTO publish_history(id,target_id,job_id,external_post_id,sandbox) VALUES (?,?,?,?,?)',
        [randomUUID(), j.target_id, j.id, result.id, j.sandbox],
        cx,
      );
    });
    await log('upload', 'info', `${j.platform}: ${status} · ${j.id}`);
    await notifyTelegram(`${j.sandbox ? '[SIMULASI] ' : ''}${j.title}: ${status}`);
  } catch (e) {
    const error = e as Error;
    const [current] = await rows('SELECT external_session FROM upload_jobs WHERE id=?', [j.id]);
    const uncertain = !!current?.external_session;
    const retry =
      !uncertain && e instanceof AppError && [429, 503].includes(e.status) && j.attempts < 5;
    const status = retry
      ? 'pending'
      : uncertain || (e instanceof AppError && e.status === 409)
        ? 'action_required'
        : 'failed';
    await transaction(async (cx) => {
      await run(
        'UPDATE upload_jobs SET status=?,error=?,lease_until=NULL,available_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND) WHERE id=?',
        [
          status,
          error instanceof AppError
            ? error.message
            : 'Koneksi eksternal terputus. Periksa platform sebelum mencoba ulang.',
          retryDelay(j.attempts),
          j.id,
        ],
        cx,
      );
      await run('UPDATE post_targets SET status=? WHERE id=?', [status, j.target_id], cx);
    });
    await log('upload', 'error', `${j.platform}: ${status} · ${j.id}`);
  }
  await syncPost(j.post_id);
}
let stopped = false,
  busy = false;
export function startWorker() {
  const task = cron.schedule(
    '*/5 * * * * *',
    async () => {
      if (stopped || busy) return;
      busy = true;
      let cx: PoolConnection | null = null;
      try {
        cx = await pool.getConnection();
        const [locks]: any = await cx.query("SELECT GET_LOCK('menerimainfo_worker',0) AS acquired");
        if (!locks[0].acquired) return;
        await scheduleDue();
        await run(
          "UPDATE upload_jobs SET status='action_required',error='Lease habis setelah restart. Periksa platform sebelum rekonsiliasi.',lease_until=NULL WHERE status='uploading' AND lease_until<UTC_TIMESTAMP()",
        );
        await run(
          "UPDATE post_targets t JOIN upload_jobs j ON j.target_id=t.id SET t.status=j.status WHERE t.status='uploading' AND j.status='action_required'",
        );
        for (const p of await rows(
          "SELECT DISTINCT post_id FROM post_targets WHERE status='action_required'",
        ))
          await syncPost(p.post_id);
        await Promise.all(
          Array.from({ length: config.concurrency }, async () => {
            const j = await claim();
            if (j) await executeJob(j);
          }),
        );
      } catch {
        await log('scheduler', 'error', 'Worker gagal; periksa koneksi database.').catch(() => {});
      } finally {
        if (cx) {
          await cx.query("SELECT RELEASE_LOCK('menerimainfo_worker')").catch(() => {});
          cx.release();
        }
        busy = false;
      }
    },
    { timezone: 'Asia/Jakarta' },
  );
  return async () => {
    stopped = true;
    task.stop();
    while (busy) await new Promise((r) => setTimeout(r, 100));
  };
}
export const queueRouter = Router();
queueRouter.get('/', async (_req, res) =>
  res.json(
    await rows(
      'SELECT j.id,j.status,j.attempts,j.progress,j.available_at,j.error,j.sandbox,t.post_id,t.external_post_id,t.external_url,p.title,a.platform,a.name FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id JOIN posts p ON p.id=t.post_id JOIN social_accounts a ON a.id=t.account_id ORDER BY j.created_at DESC LIMIT 100',
    ),
  ),
);
queueRouter.post('/:id/:action', async (req, res) => {
  const action = String(req.params.action);
  const postId = await transaction(async (cx) => {
    const [j] = await rows(
      'SELECT j.*,t.post_id FROM upload_jobs j JOIN post_targets t ON t.id=j.target_id WHERE j.id=? FOR UPDATE',
      [req.params.id],
      cx,
    );
    if (!j) throw new AppError(404, 'Antrean tidak ditemukan.');
    let status = '';
    if (action === 'pause' && ['scheduled', 'pending'].includes(j.status)) status = 'paused';
    if (action === 'resume' && j.status === 'paused') status = 'pending';
    if (action === 'cancel' && ['scheduled', 'pending', 'paused', 'failed'].includes(j.status))
      status = 'cancelled';
    if (action === 'retry' && canRetry(j.status) && !j.external_session) status = 'pending';
    if (!status)
      throw new AppError(
        409,
        'Transisi tidak diizinkan. Unggahan berjalan atau hasil ambigu tidak dapat diulang otomatis.',
      );
    await run('UPDATE upload_jobs SET status=?,error=NULL WHERE id=?', [status, j.id], cx);
    await run('UPDATE post_targets SET status=? WHERE id=?', [status, j.target_id], cx);
    return j.post_id;
  });
  await syncPost(postId);
  await audit(req.user.id, `queue.${action}`, String(req.params.id));
  res.json({ ok: true });
});
