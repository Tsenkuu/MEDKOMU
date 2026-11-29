let refreshPending: Promise<boolean> | null = null;
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      'X-Requested-With': 'menerimainfo',
      ...options.headers,
    },
    credentials: 'same-origin',
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (!refreshPending) {
      refreshPending = fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'X-Requested-With': 'menerimainfo' },
      })
        .then((response) => response.ok)
        .finally(() => {
          refreshPending = null;
        });
    }
    if (await refreshPending) return api<T>(path, options, false);
    window.dispatchEvent(new Event('session-ended'));
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Permintaan gagal.');
  return data;
}
export const send = (path: string, body: unknown = {}, method = 'POST') =>
  api(path, { method, body: JSON.stringify(body) });
export const date = (value: string) =>
  new Date(value.includes('T') ? value : value + 'Z').toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
export const bytes = (n: number) =>
  n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${(n / 1048576).toFixed(1)} MB`;
