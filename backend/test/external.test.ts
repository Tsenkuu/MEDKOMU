import test from 'node:test';
import assert from 'node:assert/strict';
import { remote } from '../src/oauth.js';
import { publish, mediaSignature } from '../src/publish.js';
import { config } from '../src/config.js';
import { AppError } from '../src/security.js';
import { validateAiUrl } from '../src/ai.js';

test('external API success, rate limits and provider errors (mocked)', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ id: 'mock' }), { status: 200 });
    assert.equal((await remote('https://example.invalid')).id, 'mock');
    globalThis.fetch = async () => new Response('{}', { status: 429 });
    await assert.rejects(
      remote('https://example.invalid'),
      (e: unknown) => e instanceof AppError && e.status === 429,
    );
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: { code: 'access_token_invalid' } }), { status: 200 });
    await assert.rejects(remote('https://example.invalid'), AppError);
  } finally {
    globalThis.fetch = original;
  }
});

test('sandbox and live gate never contact the network', async () => {
  const original = globalThis.fetch;
  const mode = config.mode,
    live = config.live;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('Network prohibited');
  };
  try {
    config.mode = 'sandbox';
    config.live = false;
    const result = await publish({ id: 'unit-test', sandbox: true });
    assert.equal(result.id, 'simulated-unit-test');
    await assert.rejects(publish({ id: 'unit-test', sandbox: false }), AppError);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
    config.mode = mode;
    config.live = live;
  }
});

test('public media signatures bind both media and expiry', () => {
  assert.notEqual(mediaSignature('a', '100'), mediaSignature('b', '100'));
  assert.notEqual(mediaSignature('a', '100'), mediaSignature('a', '101'));
});

test('AI SSRF guard rejects HTTP, IP literals, credentials and unlisted hosts', async () => {
  for (const url of [
    'http://api.openai.com/v1',
    'https://127.0.0.1/v1',
    'https://user:pass@api.openai.com/v1',
    'https://untrusted.example/v1',
  ]) {
    await assert.rejects(validateAiUrl(url), AppError);
  }
});
