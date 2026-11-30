import { Router } from 'express';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { rows, run, transaction } from './db.js';
import { config } from './config.js';
import { AppError, encrypt, decrypt } from './security.js';
import { audit } from './log.js';
import { admin } from './auth.js';
const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}`;
const igGraph = () =>
  `https://graph.instagram.com/${process.env.INSTAGRAM_GRAPH_VERSION || 'v21.0'}`;
const isUnifiedInstagram = () =>
  (process.env.INSTAGRAM_LOGIN_MODE || (process.env.META_CONFIG_ID ? 'unified' : 'instagram_login')) ===
  'unified';
export async function remote(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  });
  const body: any = await response.json().catch(() => ({}));
  if (!response.ok || (body.error?.code && body.error.code !== 'ok'))
    throw new AppError(
      response.status === 429 ? 429 : 502,
      `API eksternal menolak permintaan (${response.status}); periksa izin dan masa berlaku akun.`,
    );
  return body;
}
const platformNames = ['youtube', 'facebook', 'instagram', 'tiktok'];
export function oauthSettings(platform: string) {
  const redirect = `${config.url}/api/accounts/oauth/${platform}/callback`;
  if (platform === 'youtube')
    return {
      client: process.env.GOOGLE_CLIENT_ID,
      secret: process.env.GOOGLE_CLIENT_SECRET,
      authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      redirect,
    };
  if (platform === 'tiktok')
    return {
      client: process.env.TIKTOK_CLIENT_KEY,
      secret: process.env.TIKTOK_CLIENT_SECRET,
      authorize: 'https://www.tiktok.com/v2/auth/authorize/',
      token: 'https://open.tiktokapis.com/v2/oauth/token/',
      scope: 'user.info.basic,video.upload',
      redirect,
    };
  if (platform === 'facebook')
    return {
      client: process.env.META_APP_ID,
      secret: process.env.META_APP_SECRET,
      authorize: `https://www.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}/dialog/oauth`,
      token: `${graph()}/oauth/access_token`,
      scope: 'pages_show_list,pages_read_engagement,pages_manage_posts',
      redirect,
    };
  if (platform === 'instagram') {
    if (isUnifiedInstagram()) {
      return {
        mode: 'unified' as const,
        client: process.env.META_APP_ID,
        secret: process.env.META_APP_SECRET,
        configId: process.env.META_CONFIG_ID,
        authorize: 'https://www.facebook.com/dialog/oauth',
        token: `${graph()}/oauth/access_token`,
        scope: '',
        redirect,
      };
    }
    return {
      mode: 'instagram_login' as const,
      client: process.env.INSTAGRAM_APP_ID,
      secret: process.env.INSTAGRAM_APP_SECRET,
      configId: undefined,
      authorize: 'https://www.instagram.com/oauth/authorize',
      token: 'https://api.instagram.com/oauth/access_token',
      scope: 'instagram_business_basic,instagram_business_content_publishing',
      redirect,
    };
  }
  throw new AppError(400, 'Platform tidak dikenal.');
}
const settings = oauthSettings;
export const accountRouter = Router();
accountRouter.get('/', async (_req, res) =>
  res.json(await rows('SELECT * FROM social_accounts ORDER BY created_at')),
);
accountRouter.get('/capabilities', (_req, res) =>
  res.json(
    platformNames.map((platform) => {
      const s = settings(platform);
      return {
        platform,
        configured: Boolean(s.client && s.secret && (s.mode !== 'unified' || s.configId)),
        mode: config.mode,
        liveEnabled: config.live,
        notes:
          platform === 'tiktok'
            ? 'Unggah ke inbox draft. Selesaikan publikasi melalui aplikasi TikTok.'
            : 'OAuth dan izin aplikasi diperlukan.',
      };
    }),
  ),
);
accountRouter.post('/sandbox', admin, async (req, res) => {
  if (config.mode !== 'sandbox')
    throw new AppError(403, 'Akun simulasi hanya tersedia dalam mode sandbox.');
  const platform = String(req.body.platform);
  if (!platformNames.includes(platform)) throw new AppError(400, 'Platform tidak dikenal.');
  const id = randomUUID();
  await run(
    "INSERT INTO social_accounts(id,platform,external_id,name,sandbox,scopes) VALUES (?,?,?,?,TRUE,'sandbox:simulate')",
    [id, platform, `sandbox-${id}`, `${platform} · Simulasi`],
  );
  await audit(req.user.id, 'account.sandbox', id);
  res.status(201).json({ id });
});
accountRouter.delete('/:id', admin, async (req, res) => {
  const [used] = await rows('SELECT COUNT(*) AS n FROM post_targets WHERE account_id=?', [
    req.params.id,
  ]);
  if (used.n) throw new AppError(409, 'Akun digunakan konten. Pertahankan akun untuk riwayat.');
  await run('DELETE FROM social_accounts WHERE id=?', [req.params.id]);
  await audit(req.user.id, 'account.disconnect', String(req.params.id));
  res.json({ ok: true });
});
accountRouter.get('/oauth/:platform/start', admin, async (req, res) => {
  const platform = String(req.params.platform);
  const s = settings(platform);
  if (!s.client || !s.secret)
    throw new AppError(409, 'Client ID dan secret belum dikonfigurasi di environment.');
  if (platform === 'instagram' && s.mode === 'unified' && !s.configId)
    throw new AppError(409, 'META_CONFIG_ID belum dikonfigurasi untuk Instagram Unified Login.');
  const state = randomUUID(),
    verifier = randomBytes(48).toString('base64url');
  await run(
    'INSERT INTO oauth_states(id,user_id,platform,verifier,expires_at) VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))',
    [state, req.user.id, platform, verifier],
  );
  res.cookie('oauth_binding', state, {
    httpOnly: true,
    secure: config.production,
    sameSite: 'lax',
    path: '/api/accounts/oauth',
    maxAge: 600000,
  });
  const q = new URLSearchParams({
    [platform === 'tiktok' ? 'client_key' : 'client_id']: s.client,
    redirect_uri: s.redirect,
    response_type: 'code',
    state,
  });
  if (platform === 'instagram' && s.mode === 'unified') {
    q.set('config_id', s.configId!);
    q.set('display', 'popup');
    q.set('override_default_response_type', 'true');
    q.set('prompt', 'login');
  } else {
    q.set('scope', s.scope);
  }
  if (platform === 'youtube') {
    q.set('access_type', 'offline');
    q.set('prompt', 'consent');
    q.set('code_challenge_method', 'S256');
    q.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
  }
  if (platform === 'instagram' && s.mode === 'instagram_login') {
    q.set('enable_fb_login', '0');
  }
  res.json({ url: `${s.authorize}?${q}` });
});
export async function oauthCallback(req: any, res: any) {
  const platform = String(req.params.platform),
    state = String(req.query.state || '');
  if (!state || req.cookies.oauth_binding !== state)
    throw new AppError(400, 'OAuth state tidak cocok.');
  const stored = await transaction(async (cx) => {
    const [s] = await rows(
      'SELECT * FROM oauth_states WHERE id=? AND platform=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [state, platform],
      cx,
    );
    if (!s) throw new AppError(400, 'OAuth kedaluwarsa atau telah digunakan.');
    await run('DELETE FROM oauth_states WHERE id=?', [state], cx);
    return s;
  });
  const s = settings(platform);
  const params = new URLSearchParams({
    [platform === 'tiktok' ? 'client_key' : 'client_id']: s.client!,
    client_secret: s.secret!,
    redirect_uri: s.redirect,
    code: String(req.query.code || ''),
    grant_type: 'authorization_code',
  });
  if (platform === 'youtube') params.set('code_verifier', stored.verifier);
  const token = await remote(s.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  let accounts: any[] = [];
  let tokenExpiresIn = token.expires_in;
  let grantedScopes = token.scope || s.scope;
  if (platform === 'youtube') {
    const data = await remote(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      { headers: { Authorization: `Bearer ${token.access_token}` } },
    );
    accounts = (data.items || []).map((a: any) => ({
      id: a.id,
      name: a.snippet.title,
      avatar: a.snippet.thumbnails?.default?.url,
      token: token.access_token,
    }));
  }
  if (platform === 'tiktok') {
    const data = await remote(
      'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
      { headers: { Authorization: `Bearer ${token.access_token}` } },
    );
    const a = data.data.user;
    accounts = [
      { id: a.open_id, name: a.display_name, avatar: a.avatar_url, token: token.access_token },
    ];
  }
  if (platform === 'facebook') {
    const data = await remote(`${graph()}/me/accounts?fields=id,name,access_token`, {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    accounts = (data.data || []).map((a: any) => ({
      id: a.id,
      name: a.name,
      token: a.access_token,
    }));
  }
  if (platform === 'instagram' && s.mode === 'unified') {
    let userToken = String(token.access_token || '');
    if (!userToken) throw new AppError(502, 'Meta tidak mengembalikan access token.');
    const exchanged = await remote(
      `${graph()}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(s.client!)}&client_secret=${encodeURIComponent(s.secret!)}&fb_exchange_token=${encodeURIComponent(userToken)}`,
    ).catch(() => null);
    if (exchanged?.access_token) {
      userToken = exchanged.access_token;
      tokenExpiresIn = exchanged.expires_in || tokenExpiresIn;
    }
    const found = new Map<string, { id: string; name: string; avatar?: string | null; token: string }>();
    const pages = await remote(
      `${graph()}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}`,
      { headers: { Authorization: `Bearer ${userToken}` } },
    ).catch(() => ({ data: [] }));
    for (const page of pages.data || []) {
      const ig = page.instagram_business_account;
      if (ig?.id) {
        found.set(String(ig.id), {
          id: String(ig.id),
          name: ig.username || page.name || `instagram-${ig.id}`,
          avatar: ig.profile_picture_url || null,
          token: page.access_token || userToken,
        });
      }
    }
    const debug = await remote(
      `${graph()}/debug_token?input_token=${encodeURIComponent(userToken)}&access_token=${encodeURIComponent(`${s.client}|${s.secret}`)}`,
    ).catch(() => null);
    const debugScopes: string[] = debug?.data?.scopes || [];
    if (debugScopes.length) grantedScopes = debugScopes.join(',');
    else grantedScopes = `unified:config_${s.configId}`;
    const targetIds = new Set<string>();
    for (const gs of debug?.data?.granular_scopes || []) {
      for (const tid of gs.target_ids || []) targetIds.add(String(tid));
    }
    for (const tid of targetIds) {
      if (found.has(tid)) continue;
      const igNode = await remote(
        `${graph()}/${encodeURIComponent(tid)}?fields=id,username,name,profile_picture_url`,
        { headers: { Authorization: `Bearer ${userToken}` } },
      ).catch(() => null);
      if (igNode?.id && (igNode.username || !igNode.name?.includes('Page'))) {
        found.set(String(igNode.id), {
          id: String(igNode.id),
          name: igNode.username || igNode.name || `instagram-${igNode.id}`,
          avatar: igNode.profile_picture_url || null,
          token: userToken,
        });
      } else if (igNode?.id) {
        const pageIg = await remote(
          `${graph()}/${encodeURIComponent(tid)}?fields=access_token,instagram_business_account{id,username,profile_picture_url}`,
          { headers: { Authorization: `Bearer ${userToken}` } },
        ).catch(() => null);
        const ig = pageIg?.instagram_business_account;
        if (ig?.id) {
          found.set(String(ig.id), {
            id: String(ig.id),
            name: ig.username || `instagram-${ig.id}`,
            avatar: ig.profile_picture_url || null,
            token: pageIg.access_token || userToken,
          });
        }
      }
    }
    if (!found.size) {
      const businesses = await remote(
        `${graph()}/me/businesses?fields=id,name,owned_instagram_accounts{id,username,profile_picture_url}`,
        { headers: { Authorization: `Bearer ${userToken}` } },
      ).catch(() => ({ data: [] }));
      for (const biz of businesses.data || []) {
        for (const ig of biz.owned_instagram_accounts?.data || []) {
          if (ig?.id && !found.has(String(ig.id))) {
            found.set(String(ig.id), {
              id: String(ig.id),
              name: ig.username || `instagram-${ig.id}`,
              avatar: ig.profile_picture_url || null,
              token: userToken,
            });
          }
        }
      }
    }
    accounts = Array.from(found.values());
  }
  if (platform === 'instagram' && s.mode === 'instagram_login') {
    const shortToken = token.access_token || token.data?.[0]?.access_token;
    const shortUserId = token.user_id || token.data?.[0]?.user_id;
    if (!shortToken) throw new AppError(502, 'Instagram tidak mengembalikan access token.');
    const longTokenData = await remote(
      `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(s.secret!)}&access_token=${encodeURIComponent(shortToken)}`,
    );
    const longToken = longTokenData.access_token || shortToken;
    tokenExpiresIn = longTokenData.expires_in || tokenExpiresIn || 5184000;
    const me = await remote(
      `${igGraph()}/me?fields=user_id,username,name,profile_picture_url&access_token=${encodeURIComponent(longToken)}`,
    );
    const igId = String(me.user_id || me.id || shortUserId || '');
    if (igId) {
      accounts = [
        {
          id: igId,
          name: me.username || me.name || `instagram-${igId}`,
          avatar: me.profile_picture_url || null,
          token: longToken,
        },
      ];
    }
  }
  if (!accounts.length) throw new AppError(400, 'Tidak ada akun yang memenuhi izin API.');
  await transaction(async (cx) => {
    for (const a of accounts) {
      const [existing] = await rows(
        'SELECT id FROM social_accounts WHERE platform=? AND external_id=?',
        [platform, a.id],
        cx,
      );
      const id = existing?.id || randomUUID();
      const expires = tokenExpiresIn ? new Date(Date.now() + Number(tokenExpiresIn) * 1000) : null;
      await run(
        "INSERT INTO social_accounts(id,platform,external_id,name,avatar_url,scopes,expires_at) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),avatar_url=VALUES(avatar_url),scopes=VALUES(scopes),expires_at=VALUES(expires_at),status='connected'",
        [id, platform, a.id, a.name, a.avatar || null, grantedScopes, expires],
        cx,
      );
      await run(
        'INSERT INTO oauth_tokens(account_id,access_token,refresh_token) VALUES (?,?,?) ON DUPLICATE KEY UPDATE access_token=VALUES(access_token),refresh_token=COALESCE(VALUES(refresh_token),refresh_token)',
        [id, encrypt(a.token), token.refresh_token ? encrypt(token.refresh_token) : null],
        cx,
      );
    }
  });
  await audit(stored.user_id, 'oauth.connected', platform);
  res.clearCookie('oauth_binding', { path: '/api/accounts/oauth' });
  res.redirect(`${config.url}/?connected=${platform}`);
}
export async function accessToken(accountId: string) {
  return transaction(async (cx) => {
    const [a] = await rows(
      'SELECT a.*,t.access_token,t.refresh_token FROM social_accounts a JOIN oauth_tokens t ON t.account_id=a.id WHERE a.id=? FOR UPDATE',
      [accountId],
      cx,
    );
    if (!a) throw new AppError(409, 'Hubungkan ulang akun.');
    if (a.expires_at && Date.parse(a.expires_at + 'Z') < Date.now() + 120000) {
      if (a.platform === 'instagram') {
        const isIgLoginToken = String(a.scopes || '').includes('instagram_business_');
        if (isIgLoginToken) {
          const refreshed = await remote(
            `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(decrypt(a.access_token))}`,
          );
          await run(
            'UPDATE oauth_tokens SET access_token=? WHERE account_id=?',
            [encrypt(refreshed.access_token), accountId],
            cx,
          );
          await run(
            'UPDATE social_accounts SET expires_at=? WHERE id=?',
            [new Date(Date.now() + Number(refreshed.expires_in || 5184000) * 1000), accountId],
            cx,
          );
          return refreshed.access_token as string;
        }
        const s = settings('instagram');
        const currentToken = decrypt(a.access_token);
        const exchanged = await remote(
          `${graph()}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(s.client!)}&client_secret=${encodeURIComponent(s.secret!)}&fb_exchange_token=${encodeURIComponent(currentToken)}`,
        ).catch(() => null);
        if (exchanged?.access_token) {
          await run(
            'UPDATE oauth_tokens SET access_token=? WHERE account_id=?',
            [encrypt(exchanged.access_token), accountId],
            cx,
          );
          await run(
            'UPDATE social_accounts SET expires_at=? WHERE id=?',
            [new Date(Date.now() + Number(exchanged.expires_in || 5184000) * 1000), accountId],
            cx,
          );
          return exchanged.access_token as string;
        }
        throw new AppError(409, 'Token kedaluwarsa. Hubungkan ulang akun melalui OAuth.');
      }
      if (!a.refresh_token) {
        throw new AppError(409, 'Token kedaluwarsa. Hubungkan ulang akun melalui OAuth.');
      }
      const s = settings(a.platform);
      const body = new URLSearchParams({
        [a.platform === 'tiktok' ? 'client_key' : 'client_id']: s.client!,
        client_secret: s.secret!,
        grant_type: 'refresh_token',
        refresh_token: decrypt(a.refresh_token),
      });
      const token = await remote(s.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      await run(
        'UPDATE oauth_tokens SET access_token=?,refresh_token=? WHERE account_id=?',
        [
          encrypt(token.access_token),
          token.refresh_token ? encrypt(token.refresh_token) : a.refresh_token,
          accountId,
        ],
        cx,
      );
      await run(
        'UPDATE social_accounts SET expires_at=? WHERE id=?',
        [new Date(Date.now() + Number(token.expires_in) * 1000), accountId],
        cx,
      );
      return token.access_token as string;
    }
    return decrypt(a.access_token);
  });
}
