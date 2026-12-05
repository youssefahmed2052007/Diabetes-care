const call = async (url, method = 'GET', body) => {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'حصل خطأ');
  return j;
};
export const api = {
  get: (u) => call(u),
  post: (u, b) => call(u, 'POST', b),
  put: (u, b) => call(u, 'PUT', b),
  del: (u) => call(u, 'DELETE')
};
