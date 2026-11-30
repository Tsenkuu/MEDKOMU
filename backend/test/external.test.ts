import test from 'node:test';
import assert from 'node:assert/strict';
import { remote, oauthSettings } from '../src/oauth.js';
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

test('Instagram OAuth supports Unified Login (Facebook Login for Business) and Instagram Login', () => {
  const prevUrl = config.url;
  const prevMode = process.env.INSTAGRAM_LOGIN_MODE;
  const prevConfigId = process.env.META_CONFIG_ID;
  const prevIgId = process.env.INSTAGRAM_APP_ID;
  const prevIgSecret = process.env.INSTAGRAM_APP_SECRET;
  const prevMetaId = process.env.META_APP_ID;
  const prevMetaSecret = process.env.META_APP_SECRET;
  try {
    config.url = 'https://mf.kabarmu.online';
    process.env.META_APP_ID = '1617039862970997';
    process.env.META_APP_SECRET = 'fb-secret-012';
    process.env.META_CONFIG_ID = '1142298658403265';
    process.env.INSTAGRAM_LOGIN_MODE = 'unified';

    const unified = oauthSettings('instagram');
    assert.equal(unified.mode, 'unified');
    assert.equal(unified.client, '1617039862970997');
    assert.equal(unified.configId, '1142298658403265');
    assert.equal(unified.authorize, 'https://www.facebook.com/dialog/oauth');
    assert.equal(unified.scope, '');
    assert.equal(
      unified.redirect,
      'https://mf.kabarmu.online/api/accounts/oauth/instagram/callback',
    );

    process.env.INSTAGRAM_LOGIN_MODE = 'instagram_login';
    process.env.INSTAGRAM_APP_ID = 'ig-app-123';
    process.env.INSTAGRAM_APP_SECRET = 'ig-secret-456';
    const ig = oauthSettings('instagram');
    assert.equal(ig.mode, 'instagram_login');
    assert.equal(ig.client, 'ig-app-123');
    assert.equal(ig.secret, 'ig-secret-456');
    assert.equal(ig.authorize, 'https://www.instagram.com/oauth/authorize');
    assert.equal(ig.token, 'https://api.instagram.com/oauth/access_token');
    assert.equal(ig.scope, 'instagram_business_basic,instagram_business_content_publishing');
    assert.equal(ig.redirect, 'https://mf.kabarmu.online/api/accounts/oauth/instagram/callback');

    const fb = oauthSettings('facebook');
    assert.equal(fb.client, '1617039862970997');
    assert.equal(fb.secret, 'fb-secret-012');
    assert.match(fb.authorize, /^https:\/\/www\.facebook\.com\/v[\d.]+\/dialog\/oauth$/);
    assert.equal(fb.scope, 'pages_show_list,pages_read_engagement,pages_manage_posts');

    const yt = oauthSettings('youtube');
    assert.equal(yt.redirect, 'https://mf.kabarmu.online/api/accounts/oauth/youtube/callback');
  } finally {
    config.url = prevUrl;
    if (prevMode === undefined) delete process.env.INSTAGRAM_LOGIN_MODE;
    else process.env.INSTAGRAM_LOGIN_MODE = prevMode;
    if (prevConfigId === undefined) delete process.env.META_CONFIG_ID;
    else process.env.META_CONFIG_ID = prevConfigId;
    if (prevIgId === undefined) delete process.env.INSTAGRAM_APP_ID;
    else process.env.INSTAGRAM_APP_ID = prevIgId;
    if (prevIgSecret === undefined) delete process.env.INSTAGRAM_APP_SECRET;
    else process.env.INSTAGRAM_APP_SECRET = prevIgSecret;
    if (prevMetaId === undefined) delete process.env.META_APP_ID;
    else process.env.META_APP_ID = prevMetaId;
    if (prevMetaSecret === undefined) delete process.env.META_APP_SECRET;
    else process.env.META_APP_SECRET = prevMetaSecret;
  }
});
