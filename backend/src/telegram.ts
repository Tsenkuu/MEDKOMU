import { Router } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import os from 'node:os';
import { rows, run } from './db.js';
import { config } from './config.js';
import { AppError } from './security.js';
const whitelist = () =>
  new Set(
    (process.env.TELEGRAM_USER_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
export async function sendTelegram(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Telegram mengembalikan error.');
}
export async function notifyTelegram(text: string) {
  for (const id of whitelist()) {
    try {
      await sendTelegram(id, text);
      await run('INSERT INTO notification_logs(id,channel,status,message) VALUES (?,?,?,?)', [
        randomUUID(),
        'telegram',
        'sent',
        text,
      ]);
    } catch {
      await run('INSERT INTO notification_logs(id,channel,status,message) VALUES (?,?,?,?)', [
        randomUUID(),
        'telegram',
        'failed',
        'Notifikasi tidak terkirim.',
      ]);
    }
  }
}
export const telegramRouter = Router();
telegramRouter.post('/webhook', async (req, res) => {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET || '',
    provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  if (
    expected.length < 32 ||
    expected.length !== provided.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
  )
    throw new AppError(403, 'Webhook ditolak.');
  const message = req.body.message;
  if (!message || message.chat?.type !== 'private' || !whitelist().has(String(message.from?.id))) {
    res.json({ ok: true });
    return;
  }
  const inserted = await run('INSERT IGNORE INTO app_settings(setting_key,value) VALUES (?,?)', [
    `telegram_update_${Number(req.body.update_id)}`,
    JSON.stringify(Date.now()),
  ]);
  if (!inserted.affectedRows) {
    res.json({ ok: true });
    return;
  }
  const [cmd] = String(message.text || '').split(' ');
  let text =
    'Gunakan /start, /queue, /status, /server. Publikasi dan persetujuan tersedia di dashboard.';
  if (cmd === '/start')
    text = `Menerimainfo terhubung. Mode: ${config.mode}. Dashboard: ${config.url}`;
  if (cmd === '/queue' || cmd === '/status') {
    const counts = await rows('SELECT status,COUNT(*) AS total FROM upload_jobs GROUP BY status');
    text = counts.map((r) => `${r.status}: ${r.total}`).join('\n') || 'Antrean kosong.';
  }
  if (cmd === '/server')
    text = `RAM proses: ${Math.round(process.memoryUsage().rss / 1048576)} MB\nUptime: ${Math.round(process.uptime() / 60)} menit\nCPU host: ${os.cpus().length} inti`;
  await sendTelegram(String(message.chat.id), text);
  res.json({ ok: true });
});
