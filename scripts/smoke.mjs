import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const env = Object.fromEntries(
  (await readFile(new URL('../.env', import.meta.url), 'utf8'))
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
const base = `http://localhost:${env.PORT || 2314}`,
  cookies = new Map(),
  results = [];
async function request(path, body, options = {}) {
  const headers = {
    'X-Requested-With': 'menerimainfo',
    Origin: base,
    Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    ...options.headers,
  };
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}/api${path}`, {
    method: options.method || (body ? 'POST' : 'GET'),
    headers,
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });
  for (const item of response.headers.getSetCookie()) {
    const pair = item.split(';')[0],
      i = pair.indexOf('=');
    cookies.set(pair.slice(0, i), pair.slice(i + 1));
  }
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data, headers: response.headers };
}
async function check(name, fn) {
  await fn();
  results.push({ name, status: 'pass' });
  console.log(`PASS ${name}`);
}
let media, account, post, scheduled, draft;
await check('health and sandbox guard', async () => {
  const r = await request('/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.mode, 'sandbox', 'Smoke test only allowed in sandbox');
});
await check('unauthenticated requests denied', async () =>
  assert.equal((await request('/posts')).status, 401),
);
await check('CSRF rejects foreign origins', async () =>
  assert.equal(
    (
      await request(
        '/auth/login',
        { username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD },
        { headers: { Origin: 'https://untrusted.example' } },
      )
    ).status,
    403,
  ),
);
await check('login and HttpOnly cookies', async () => {
  const r = await request('/auth/login', {
    username: env.ADMIN_USERNAME,
    password: env.ADMIN_PASSWORD,
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.role, 'super_admin');
  assert.ok(r.headers.getSetCookie().every((c) => c.includes('HttpOnly')));
});
await check('refresh rotation rejects replay', async () => {
  const old = cookies.get('refresh');
  assert.equal((await request('/auth/refresh', {})).status, 200);
  assert.notEqual(cookies.get('refresh'), old);
  assert.equal(
    (await request('/auth/refresh', {}, { headers: { Cookie: `refresh=${old}` } })).status,
    401,
  );
});
await check('OAuth missing config and invalid state rejected', async () => {
  assert.equal((await request('/accounts/oauth/youtube/start')).status, 409);
  assert.equal(
    (await request('/accounts/oauth/youtube/callback?state=invalid&code=invalid')).status,
    400,
  );
});
await check('Telegram webhook secret required', async () =>
  assert.equal((await request('/telegram/webhook', { update_id: 1 })).status, 403),
);
await check('invalid media rejected', async () => {
  const form = new FormData();
  form.set('file', new Blob(['not a video'], { type: 'video/mp4' }), 'bad.mp4');
  assert.equal((await request('/media', form)).status, 400);
});
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
const fixture = new URL('../artifacts/sandbox-test.mp4', import.meta.url);
execFileSync('ffmpeg', [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=0x1c3156:s=540x960:r=24',
  '-t',
  '3',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-y',
  decodeURIComponent(fixture.pathname).replace(/^\/([A-Z]:)/, '$1'),
]);
const video = await readFile(fixture);
await check('stream upload, ffprobe, deduplication, preview', async () => {
  const form = new FormData();
  form.set('file', new Blob([video], { type: 'video/mp4' }), 'SANDBOX-test.mp4');
  let r = await request('/media', form);
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.data));
  media = r.data.id;
  const duplicate = await request('/media', form);
  assert.equal(duplicate.data.id, media);
  assert.equal(duplicate.data.duplicate, true);
  const preview = await fetch(`${base}/api/media/${media}/file`, {
    headers: { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '), Range: 'bytes=0-99' },
  });
  assert.equal(preview.status, 206);
  assert.equal((await preview.arrayBuffer()).byteLength, 100);
  assert.equal(
    (await request(`/media/${media}`, { category: 'Pengujian' }, { method: 'PATCH' })).status,
    200,
  );
});
await check('sandbox account creation', async () => {
  const r = await request('/accounts/sandbox', { platform: 'youtube' });
  assert.equal(r.status, 201);
  account = r.data.id;
});
const body = {
  title: '[UJI SANDBOX] Alur publikasi',
  caption: 'Fixture pengujian lokal, tidak dipublikasikan.',
  hashtags: '#sandbox',
  mediaId: media,
  accounts: [account],
  privacy: 'private',
  action: 'publish',
  idempotencyKey: randomUUID(),
};
await check('create post and idempotent replay', async () => {
  const a = await request('/posts', body),
    b = await request('/posts', body);
  assert.equal(a.status, 201, JSON.stringify(a.data));
  assert.equal(a.data.id, b.data.id);
  post = a.data.id;
});
await check('media referenced by post cannot be deleted', async () =>
  assert.equal((await request(`/media/${media}`, null, { method: 'DELETE' })).status, 409),
);
await check('draft editing and duplicate', async () => {
  let r = await request('/posts', {
    ...body,
    title: '[UJI SANDBOX] Draft',
    action: 'draft',
    idempotencyKey: randomUUID(),
  });
  assert.equal(r.status, 201);
  draft = r.data.id;
  r = await request('/posts', {
    ...body,
    title: '[UJI SANDBOX] Draft diperbarui',
    action: 'draft',
    editId: draft,
    idempotencyKey: randomUUID(),
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.id, draft);
  assert.equal((await request(`/posts/${draft}/duplicate`, {})).status, 201);
});
await check('scheduled job pause, resume, cancel', async () => {
  const r = await request('/posts', {
    ...body,
    title: '[UJI SANDBOX] Jadwal dibatalkan',
    action: 'schedule',
    scheduledAt: new Date(Date.now() + 3600000).toISOString(),
    idempotencyKey: randomUUID(),
  });
  assert.equal(r.status, 201);
  scheduled = r.data.id;
  const jobs = (await request('/queue')).data;
  const job = jobs.find((j) => j.post_id === scheduled);
  assert.equal(
    (
      await request(
        `/posts/${scheduled}/schedule`,
        { scheduledAt: new Date(Date.now() + 7200000).toISOString() },
        { method: 'PATCH' },
      )
    ).status,
    200,
  );
  assert.equal(job.status, 'scheduled');
  assert.equal((await request(`/queue/${job.id}/pause`, {})).status, 200);
  assert.equal((await request(`/queue/${job.id}/resume`, {})).status, 200);
  assert.equal((await request(`/queue/${job.id}/cancel`, {})).status, 200);
  assert.equal((await request(`/posts/${scheduled}/cancel`, {})).status, 200);
  assert.equal((await request(`/queue/${job.id}/retry`, {})).status, 409);
});
await check('worker completes sandbox without real publication', async () => {
  let job;
  for (let n = 0; n < 20; n++) {
    job = (await request('/queue')).data.find((j) => j.post_id === post);
    if (job?.status === 'simulated') break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.equal(job.status, 'simulated', JSON.stringify(job));
  assert.ok(job.external_post_id.startsWith('simulated-'));
  assert.equal((await request(`/queue/${job.id}/retry`, {})).status, 409);
  assert.equal((await request('/posts?status=published')).data.total, 0);
});
await check('dashboard and empty analytics truthful', async () => {
  const d = (await request('/dashboard')).data;
  assert.equal(d.mode, 'sandbox');
  assert.equal(d.activity.length, 0);
  assert.ok(d.stats.some((s) => s.status === 'simulated'));
  assert.equal((await request('/analytics')).data.items.length, 0);
});
await check('editor role denied admin endpoints', async () => {
  const name = `test-editor-${randomUUID().slice(0, 8)}`,
    password = randomUUID();
  const r = await request('/auth/users', { username: name, password, role: 'editor' });
  assert.equal(r.status, 201);
  const reset = await request(`/auth/users/${r.data.id}/reset`, {});
  assert.equal(reset.status, 200);
  assert.equal((await request('/auth/reset', { token: reset.data.token, password })).status, 200);
  assert.equal((await request('/auth/reset', { token: reset.data.token, password })).status, 400);
  await request('/auth/login', { username: name, password });
  assert.equal((await request('/settings')).status, 403);
  assert.equal((await request('/logs')).status, 403);
  assert.equal((await request('/accounts/sandbox', { platform: 'tiktok' })).status, 403);
  assert.equal((await request('/posts')).status, 200);
});
await check('logout revokes access session', async () => {
  assert.equal((await request('/auth/logout', {})).status, 200);
  assert.equal((await request('/auth/me')).status, 401);
});
await writeFile(
  new URL('../artifacts/smoke-results.json', import.meta.url),
  JSON.stringify({ at: new Date().toISOString(), base, mode: 'sandbox', results }, null, 2),
);
console.log(
  `${results.length} integration checks passed. Test records are labelled [UJI SANDBOX].`,
);
