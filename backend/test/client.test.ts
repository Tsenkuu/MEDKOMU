import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../frontend/src/api.ts';
test('parallel API failures share one refresh rotation', async () => {
  const original = globalThis.fetch;
  let refreshes = 0;
  let refreshed = false;
  globalThis.fetch = async (url) => {
    if (String(url) === '/api/auth/refresh') {
      refreshes++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      refreshed = true;
      return new Response('{}', { status: 200 });
    }
    return new Response(JSON.stringify(refreshed ? { ok: true } : { error: 'expired' }), {
      status: refreshed ? 200 : 401,
    });
  };
  try {
    const result = await Promise.all([api('/posts'), api('/accounts'), api('/dashboard')]);
    assert.equal(refreshes, 1);
    assert.ok(result.every((r) => r.ok));
  } finally {
    globalThis.fetch = original;
  }
});
