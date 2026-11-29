// Run inside the backend container after scripts/smoke.mjs. No external network.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rows, run, pool, transaction } from './dist/db.js';
import { migrate } from './dist/migrate.js';
import { encrypt, decrypt } from './dist/security.js';
import { accessToken } from './dist/oauth.js';
import { scheduleDue, claim } from './dist/queue.js';
import { config } from './dist/config.js';

assert.equal(config.mode, 'sandbox');
assert.equal(
  Boolean(process.env.TELEGRAM_BOT_TOKEN),
  false,
  'Disable external notifications for test',
);
const passed = [];
const accountId = randomUUID();
const postId = randomUUID(),
  targetId = randomUUID(),
  jobId = randomUUID();
let lock;
try {
  const [before] = await rows('SELECT COUNT(*) AS n FROM posts');
  await migrate();
  await migrate();
  const [after] = await rows('SELECT COUNT(*) AS n FROM posts');
  assert.equal(before.n, after.n);
  passed.push('Migration replay preserves existing posts');

  await run(
    "INSERT INTO social_accounts(id,platform,external_id,name,expires_at) VALUES (?,'youtube',?,'MOCK token refresh',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))",
    [accountId, `mock-${accountId}`],
  );
  await run('INSERT INTO oauth_tokens(account_id,access_token,refresh_token) VALUES (?,?,?)', [
    accountId,
    encrypt('expired-mock'),
    encrypt('refresh-mock'),
  ]);
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    assert.equal(String(url), 'https://oauth2.googleapis.com/token');
    return new Response(
      JSON.stringify({ access_token: 'new-mock', refresh_token: 'rotated-mock', expires_in: 3600 }),
      { status: 200 },
    );
  };
  try {
    assert.equal(await accessToken(accountId), 'new-mock');
    assert.equal(await accessToken(accountId), 'new-mock');
    assert.equal(calls, 1);
    const [saved] = await rows('SELECT * FROM oauth_tokens WHERE account_id=?', [accountId]);
    assert.equal(decrypt(saved.refresh_token), 'rotated-mock');
    assert.ok(!saved.access_token.includes('new-mock'));
    passed.push('Mocked OAuth refresh rotates encrypted tokens exactly once');
  } finally {
    globalThis.fetch = originalFetch;
  }

  lock = await pool.getConnection();
  const [locked] = await lock.query("SELECT GET_LOCK('menerimainfo_worker',30) AS ok");
  assert.equal(locked[0].ok, 1);
  const [user] = await rows("SELECT id FROM users WHERE role='super_admin' LIMIT 1");
  const [media] = await rows('SELECT id FROM media_files LIMIT 1');
  assert.ok(media, 'Run smoke script first');
  await transaction(async (cx) => {
    await run(
      "INSERT INTO posts(id,user_id,media_id,title,caption,hashtags,status,idempotency_key) VALUES (?,?,?,'[UJI SANDBOX] Pemulihan lease','','','scheduled',?)",
      [postId, user.id, media.id, randomUUID()],
      cx,
    );
    await run(
      "INSERT INTO post_targets(id,post_id,account_id,overrides,status) VALUES (?,?,?,'{}','scheduled')",
      [targetId, postId, accountId],
      cx,
    );
    await run(
      "INSERT INTO upload_jobs(id,target_id,status,available_at,sandbox) VALUES (?,?,'scheduled',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND),TRUE)",
      [jobId, targetId],
      cx,
    );
    await run(
      'INSERT INTO scheduled_posts(post_id,due_at) VALUES (?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND))',
      [postId],
      cx,
    );
  });
  await scheduleDue();
  const [scheduled] = await rows('SELECT status FROM upload_jobs WHERE id=?', [jobId]);
  assert.equal(scheduled.status, 'pending');
  const claimed = await Promise.all([claim(), claim()]);
  assert.equal(claimed.filter((j) => j?.id === jobId).length, 1);
  passed.push('Due scheduler and concurrent claims never claim a job twice');
  await run(
    'UPDATE upload_jobs SET lease_until=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE id=?',
    [jobId],
  );
  await lock.query("SELECT RELEASE_LOCK('menerimainfo_worker')");
  lock.release();
  lock = null;
  let recovered;
  for (let i = 0; i < 15; i++) {
    [recovered] = await rows('SELECT status FROM upload_jobs WHERE id=?', [jobId]);
    if (recovered.status === 'action_required') break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.equal(recovered.status, 'action_required');
  const [history] = await rows('SELECT COUNT(*) AS n FROM publish_history WHERE job_id=?', [jobId]);
  assert.equal(history.n, 0);
  passed.push('Expired in-flight lease requires reconciliation, never duplicate publish');
  console.log(JSON.stringify({ mode: 'sandbox', network: 'mocked', passed }, null, 2));
} finally {
  if (lock) {
    await lock.query("SELECT RELEASE_LOCK('menerimainfo_worker')");
    lock.release();
  }
  await run('DELETE FROM posts WHERE id=?', [postId]);
  await run('DELETE FROM social_accounts WHERE id=?', [accountId]);
  await pool.end();
}
