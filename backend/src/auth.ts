import { Router, type Request, type Response, type NextFunction } from 'express';
import { randomUUID, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { rows, run, transaction } from './db.js';
import { config } from './config.js';
import { hash, AppError } from './security.js';
import { audit } from './log.js';
declare global {
  namespace Express {
    interface Request {
      user: { id: string; username: string; role: string; session: string };
    }
  }
}
const cookie = {
  httpOnly: true,
  secure: config.production,
  sameSite: 'strict' as const,
  path: '/api',
};
function access(res: Response, user: any, session: string) {
  res.cookie(
    'access',
    jwt.sign({ sub: user.id, session }, config.jwt, {
      expiresIn: '15m',
      issuer: 'menerimainfo',
      audience: 'dashboard',
    }),
    { ...cookie, maxAge: 900000 },
  );
}
export async function auth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = jwt.verify(req.cookies.access || '', config.jwt, {
      issuer: 'menerimainfo',
      audience: 'dashboard',
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    const [user] = await rows(
      'SELECT u.id,u.username,u.role,s.id AS session FROM users u JOIN user_sessions s ON s.user_id=u.id WHERE u.id=? AND s.id=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP()',
      [token.sub, token.session],
    );
    if (!user) throw new Error();
    req.user = user as Request['user'];
    next();
  } catch {
    next(new AppError(401, 'Silakan masuk kembali.'));
  }
}
export function admin(req: Request, _res: Response, next: NextFunction) {
  next(
    req.user.role === 'super_admin'
      ? undefined
      : new AppError(403, 'Hanya Super Admin yang dapat melakukan tindakan ini.'),
  );
}
export const authRouter = Router();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
authRouter.post('/login', limiter, async (req, res) => {
  const b = z
    .object({ username: z.string().min(1).max(80), password: z.string().min(1).max(128) })
    .parse(req.body);
  const [u] = await rows('SELECT * FROM users WHERE username=?', [b.username]);
  if (!u || !(await bcrypt.compare(b.password, u.password_hash)))
    throw new AppError(401, 'Username atau password salah.');
  const id = randomUUID(),
    token = randomBytes(48).toString('base64url');
  await run(
    'INSERT INTO user_sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))',
    [id, u.id, hash(token)],
  );
  access(res, u, id);
  res.cookie('refresh', token, { ...cookie, maxAge: 604800000 });
  await audit(u.id, 'auth.login');
  res.json({ id: u.id, username: u.username, role: u.role });
});
authRouter.post('/refresh', limiter, async (req, res) => {
  const token = randomBytes(48).toString('base64url');
  const u = await transaction(async (cx) => {
    const [u] = await rows(
      'SELECT u.id,u.username,u.role,s.id AS session FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [hash(req.cookies.refresh || '')],
      cx,
    );
    if (!u) throw new AppError(401, 'Sesi berakhir.');
    await run('UPDATE user_sessions SET token_hash=? WHERE id=?', [hash(token), u.session], cx);
    return u;
  });
  access(res, u, u.session);
  res.cookie('refresh', token, { ...cookie, maxAge: 604800000 });
  res.json(u);
});
authRouter.post('/logout', async (req, res) => {
  await run('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP() WHERE token_hash=?', [
    hash(req.cookies.refresh || ''),
  ]);
  res.clearCookie('access', cookie).clearCookie('refresh', cookie).json({ ok: true });
});
authRouter.get('/me', auth, (req, res) => res.json(req.user));
authRouter.get('/sessions', auth, async (req, res) =>
  res.json(
    await rows(
      'SELECT id,created_at,expires_at,revoked_at FROM user_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 100',
      [req.user.id],
    ),
  ),
);
authRouter.delete('/sessions/:id', auth, async (req, res) => {
  await run('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND user_id=?', [
    req.params.id,
    req.user.id,
  ]);
  res.json({ ok: true });
});
authRouter.patch('/profile', auth, async (req, res) => {
  const b = z
    .object({
      username: z.string().min(3).max(80),
      currentPassword: z.string(),
      password: z.string().min(12).max(128),
    })
    .parse(req.body);
  const [u] = await rows('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  if (!(await bcrypt.compare(b.currentPassword, u.password_hash)))
    throw new AppError(403, 'Password saat ini salah.');
  await transaction(async (cx) => {
    await run(
      'UPDATE users SET username=?,password_hash=? WHERE id=?',
      [b.username, await bcrypt.hash(b.password, 12), req.user.id],
      cx,
    );
    await run(
      'UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=?',
      [req.user.id],
      cx,
    );
  });
  await audit(req.user.id, 'auth.profile_changed');
  res.json({ ok: true });
});
authRouter.get('/users', auth, admin, async (_req, res) =>
  res.json(
    await rows('SELECT id,username,role,created_at FROM users ORDER BY created_at LIMIT 100'),
  ),
);
authRouter.post('/users', auth, admin, async (req, res) => {
  const b = z
    .object({
      username: z.string().min(3).max(80),
      password: z.string().min(12).max(128),
      role: z.enum(['super_admin', 'editor']),
    })
    .parse(req.body);
  const id = randomUUID();
  await run('INSERT INTO users(id,username,password_hash,role) VALUES (?,?,?,?)', [
    id,
    b.username,
    await bcrypt.hash(b.password, 12),
    b.role,
  ]);
  await audit(req.user.id, 'users.create', id);
  res.status(201).json({ id });
});
authRouter.post('/users/:id/reset', auth, admin, async (req, res) => {
  const token = randomBytes(32).toString('base64url');
  await run(
    'INSERT INTO password_resets(id,user_id,token_hash,expires_at) VALUES (?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE))',
    [randomUUID(), req.params.id, hash(token)],
  );
  await audit(req.user.id, 'auth.reset_issued', String(req.params.id));
  res.json({ token, expiresMinutes: 15 });
});
authRouter.post('/reset', limiter, async (req, res) => {
  const b = z
    .object({ token: z.string().min(20), password: z.string().min(12).max(128) })
    .parse(req.body);
  await transaction(async (cx) => {
    const [r] = await rows(
      'SELECT * FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [hash(b.token)],
      cx,
    );
    if (!r) throw new AppError(400, 'Token reset tidak valid atau kedaluwarsa.');
    await run(
      'UPDATE users SET password_hash=? WHERE id=?',
      [await bcrypt.hash(b.password, 12), r.user_id],
      cx,
    );
    await run(
      'UPDATE password_resets SET used_at=UTC_TIMESTAMP() WHERE user_id=?',
      [r.user_id],
      cx,
    );
    await run(
      'UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=?',
      [r.user_id],
      cx,
    );
  });
  res.json({ ok: true });
});
export async function bootstrapAdmin() {
  const [count] = await rows('SELECT COUNT(*) AS n FROM users');
  if (count.n) return;
  const password = process.env.ADMIN_PASSWORD || '';
  if (password.length < 12 || password === 'SET_A_STRONG_PASSWORD')
    throw new Error('ADMIN_PASSWORD minimal 12 karakter');
  await run('INSERT INTO users(id,username,password_hash,role) VALUES (?,?,?,?)', [
    randomUUID(),
    process.env.ADMIN_USERNAME || 'admin',
    await bcrypt.hash(password, 12),
    'super_admin',
  ]);
}
