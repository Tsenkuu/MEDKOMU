import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import os from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { config, validateConfig } from './config.js';
import { rows, run, pool } from './db.js';
import { migrate } from './migrate.js';
import { auth, authRouter, admin, bootstrapAdmin } from './auth.js';
import { mediaRouter } from './media.js';
import { postRouter } from './posts.js';
import { accountRouter, oauthCallback } from './oauth.js';
import { queueRouter, startWorker } from './queue.js';
import { aiRouter } from './ai.js';
import { telegramRouter } from './telegram.js';
import { AppError } from './security.js';
import { log } from './log.js';
import { mediaSignature } from './publish.js';
import { housekeeping } from './housekeeping.js';
validateConfig();
await migrate();
await bootstrapAdmin();
const appVersion = (() => {
  try {
    const pkg = JSON.parse(readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    return String(pkg.version || '0.1.0').replace(/^v/, '');
  } catch {
    return '0.1.0';
  }
})();
const githubRepo = 'Tsenkuu/MEDKOMU';
function compareSemver(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'blob:', 'data:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
      },
    },
  }),
);
app.use(express.json({ limit: '128kb' }));
app.use(cookieParser());
app.get('/api/health', async (_req, res) => {
  await rows('SELECT 1 AS ok');
  res.json({ ok: true, mode: config.mode, version: appVersion });
});
app.use('/api/telegram', telegramRouter);
app.use(
  '/api',
  rateLimit({ windowMs: 60000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }),
);
app.use('/api', (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (
    !origin ||
    ![
      config.url,
      ...(config.production
        ? []
        : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://127.0.0.1:2314']),
    ].includes(origin) ||
    req.headers['x-requested-with'] !== 'menerimainfo'
  )
    return next(new AppError(403, 'Permintaan lintas situs ditolak.'));
  next();
});
app.get('/api/public-media/:id', async (req, res) => {
  const expires = String(req.query.expires || ''),
    sig = String(req.query.signature || '');
  const expected = mediaSignature(String(req.params.id), expires);
  if (
    Number(expires) < Date.now() ||
    Number(expires) > Date.now() + 7200000 ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    throw new AppError(403, 'Tautan media tidak valid.');
  const [f] = await rows('SELECT path,mime FROM media_files WHERE id=?', [req.params.id]);
  if (!f) throw new AppError(404, 'Media tidak ditemukan.');
  res.type(f.mime).sendFile(path.join(config.media, f.path));
});
app.get('/api/accounts/oauth/:platform/callback', oauthCallback);
app.use('/api/auth', authRouter);
app.use('/api', auth);
app.use('/api/media', mediaRouter);
app.use('/api/posts', postRouter);
app.use('/api/accounts', accountRouter);
app.use('/api/queue', queueRouter);
app.use('/api/ai', aiRouter);
app.get('/api/dashboard', async (_req, res) => {
  const stats = await rows('SELECT status,COUNT(*) AS total FROM posts GROUP BY status');
  const activity = await rows(
    'SELECT DATE(created_at) AS day,COUNT(*) AS total FROM publish_history WHERE sandbox=FALSE AND created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 14 DAY) GROUP BY DATE(created_at)',
  );
  const [storage] = await rows(
    'SELECT COALESCE(SUM(size),0) AS used,COUNT(*) AS total FROM media_files',
  );
  res.json({
    stats,
    activity,
    storage: { ...storage, limit: config.storageLimit },
    system: {
      processMemory: process.memoryUsage().rss,
      hostMemory: os.totalmem(),
      hostFreeMemory: os.freemem(),
      load: os.loadavg()[0],
      uptime: process.uptime(),
    },
    accounts: await rows('SELECT id,platform,name,status,sandbox FROM social_accounts'),
    logs: await rows('SELECT * FROM system_logs ORDER BY created_at DESC LIMIT 6'),
    mode: config.mode,
    liveEnabled: config.live,
  });
});
app.get('/api/analytics', async (_req, res) =>
  res.json({
    items: await rows('SELECT * FROM analytics ORDER BY measured_at DESC LIMIT 100'),
    message:
      'Statistik hanya ditampilkan jika telah diterima dari API resmi. Sinkronisasi analytics belum diaktifkan.',
  }),
);
app.get('/api/logs', admin, async (req, res) => {
  const q = String(req.query.q || '').slice(0, 100),
    category = String(req.query.category || '');
  const data = await rows(
    `SELECT * FROM system_logs WHERE message LIKE ? ${category ? 'AND category=?' : ''} ORDER BY created_at DESC LIMIT 200`,
    category ? [`%${q}%`, category] : [`%${q}%`],
  );
  if (req.query.export === 'true')
    res.setHeader('Content-Disposition', 'attachment; filename="system-logs.json"');
  res.json(data);
});
app.get('/api/settings', admin, async (_req, res) =>
  res.json({
    version: appVersion,
    githubRepo,
    mode: config.mode,
    liveEnabled: config.live,
    maxUpload: config.maxUpload,
    storageLimit: config.storageLimit,
    concurrency: config.concurrency,
    timezone: 'Asia/Jakarta',
    telegramConfigured: !!process.env.TELEGRAM_BOT_TOKEN,
    telegramUsers: (process.env.TELEGRAM_USER_IDS || '').split(',').filter(Boolean),
    appUrl: config.url,
  }),
);
app.get('/api/system/update-check', admin, async (_req, res) => {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'MEDKOMU-Updater' };
  let latestTag = '';
  let releaseUrl = `https://github.com/${githubRepo}/releases`;
  let releaseName = '';
  let publishedAt = '';
  let notes = '';
  const relRes = await fetch(`https://api.github.com/repos/${githubRepo}/releases/latest`, {
    headers,
    signal: AbortSignal.timeout(5000),
  });
  if (relRes.ok) {
    const rel = (await relRes.json()) as {
      tag_name?: string;
      html_url?: string;
      name?: string;
      published_at?: string;
      body?: string;
    };
    latestTag = String(rel.tag_name || '');
    releaseUrl = rel.html_url || releaseUrl;
    releaseName = rel.name || latestTag;
    publishedAt = rel.published_at || '';
    notes = String(rel.body || '').slice(0, 600);
  } else if (relRes.status === 404) {
    const tagRes = await fetch(`https://api.github.com/repos/${githubRepo}/tags?per_page=1`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (tagRes.ok) {
      const tags = (await tagRes.json()) as Array<{ name?: string }>;
      latestTag = String(tags[0]?.name || '');
      releaseName = latestTag;
    }
  } else {
    throw new AppError(502, 'Gagal menghubungi GitHub untuk memeriksa versi terbaru.');
  }
  const latestVersion = latestTag.replace(/^v/, '');
  const updateAvailable = Boolean(latestVersion && compareSemver(latestVersion, appVersion) > 0);
  res.json({
    currentVersion: `v${appVersion}`,
    latestVersion: latestVersion ? `v${latestVersion}` : null,
    updateAvailable,
    releaseUrl,
    releaseName,
    publishedAt,
    notes,
  });
});
const events = new Set<express.Response>();
app.get('/api/events', async (req, res) => {
  if (events.size >= 50) throw new AppError(429, 'Terlalu banyak koneksi event.');
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  events.add(res);
  const timer = setInterval(async () => {
    try {
      const [session] = await rows(
        'SELECT id FROM user_sessions WHERE id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()',
        [req.user.session],
      );
      if (!session) return res.end();
      res.write(`event: refresh\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);
    } catch {
      res.end();
    }
  }, 5000);
  req.on('close', () => {
    clearInterval(timer);
    events.delete(res);
  });
});
app.use('/api', (_req, _res, next) => next(new AppError(404, 'Endpoint tidak ditemukan.')));
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (res.headersSent) return res.end();
  const status =
    err instanceof AppError
      ? err.status
      : err instanceof ZodError
        ? 400
        : err.code === 'LIMIT_FILE_SIZE'
          ? 413
          : err.code === 'ER_DUP_ENTRY' || err.code === 'ER_ROW_IS_REFERENCED_2'
            ? 409
            : 500;
  res.status(status).json({
    error:
      err instanceof AppError
        ? err.message
        : err instanceof ZodError
          ? 'Input tidak valid. Periksa kolom formulir.'
          : status === 413
            ? 'Ukuran file melewati batas.'
            : status === 409
              ? 'Data sudah ada atau masih digunakan.'
              : 'Operasi gagal. Periksa konfigurasi dan log server.',
  });
  if (status === 500)
    void log('system', 'error', `Operasi gagal: ${err.code || err.name || 'unknown'}`).catch(
      () => {},
    );
});
const stopWorker = startWorker();
const server = app.listen(config.port, '0.0.0.0', () =>
  console.log(`API siap pada port ${config.port}; mode ${config.mode}`),
);
const retention = setInterval(() => {
  void housekeeping().catch(() =>
    log('system', 'error', 'Pembersihan media gagal.').catch(() => {}),
  );
  void run(
    'DELETE FROM system_logs WHERE created_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)',
  ).catch(() => {});
  void run('DELETE FROM oauth_states WHERE expires_at<UTC_TIMESTAMP()').catch(() => {});
}, 3600000);
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(retention);
  for (const res of events) res.end();
  const httpClosed = new Promise<void>((resolve) => server.close(() => resolve()));
  await stopWorker();
  await httpClosed;
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
