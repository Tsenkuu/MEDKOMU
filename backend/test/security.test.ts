import test from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, decrypt, redact, retryDelay, canRetry } from '../src/security.js';
import { config } from '../src/config.js';
config.key = 'ab'.repeat(32);
test('AES-GCM roundtrip, random IV, tamper rejection', () => {
  const a = encrypt('secret-token'),
    b = encrypt('secret-token');
  assert.notEqual(a, b);
  assert.equal(decrypt(a), 'secret-token');
  const changed = Buffer.from(a, 'base64');
  changed[30] ^= 1;
  assert.throws(() => decrypt(changed.toString('base64')));
});
test('redaction removes secrets from log messages', () => {
  const r = redact(
    'Authorization: Bearer topsecret access_token=abcd password=hunter2 refresh_token=xyz',
  );
  assert.ok(!r.includes('topsecret'));
  assert.ok(!r.includes('abcd'));
  assert.ok(!r.includes('hunter2'));
  assert.ok(!r.includes('xyz'));
});
test('backoff grows and remains bounded', () => {
  assert.equal(retryDelay(1), 30);
  assert.equal(retryDelay(2), 60);
  assert.equal(retryDelay(20), 3600);
});
test('uncertain, in-flight, and completed jobs cannot be retried', () => {
  assert.equal(canRetry('failed'), true);
  for (const s of ['uploading', 'published', 'action_required', 'simulated', 'cancelled'])
    assert.equal(canRetry(s), false);
});
