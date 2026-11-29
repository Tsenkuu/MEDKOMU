import dotenv from 'dotenv';
import path from 'node:path';
dotenv.config({ path: path.resolve(process.cwd(), '../.env'), quiet: true });
dotenv.config({ quiet: true });
const env = process.env;
export const config = {
  port: Number(env.API_PORT || 2315),
  url: env.APP_URL || 'http://localhost:2314',
  production: env.NODE_ENV === 'production',
  jwt: env.JWT_SECRET || '',
  key: env.ENCRYPTION_KEY || '',
  mode: env.PUBLISH_MODE || 'sandbox',
  live: env.ENABLE_LIVE_PUBLISH === 'true',
  media: path.resolve(env.UPLOAD_DIR || '../data/media'),
  maxUpload: Number(env.MAX_UPLOAD_MB || 500) * 1024 * 1024,
  storageLimit: Number(env.STORAGE_LIMIT_MB || 10000) * 1024 * 1024,
  concurrency: Math.min(2, Math.max(1, Number(env.UPLOAD_CONCURRENCY || 1))),
};
export function validateConfig() {
  if (config.jwt.length < 32 || !/^[a-f0-9]{64}$/i.test(config.key))
    throw new Error('JWT_SECRET dan ENCRYPTION_KEY harus dibuat dengan scripts/setup.mjs.');
  if (!['sandbox', 'live'].includes(config.mode)) throw new Error('PUBLISH_MODE tidak valid');
  if (config.production && !config.url.startsWith('https://'))
    throw new Error('APP_URL production harus HTTPS');
}
