// Web-standard crypto (no Node APIs) for Cloudflare Workers.
const enc = new TextEncoder();

export const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

// constant-time string compare (compares SHA-256 digests so lengths never leak)
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
  const A = new Uint8Array(x), B = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < A.length; i++) diff |= A[i] ^ B[i];
  return diff === 0;
}

export function parseCookies(request) {
  const out = {};
  (request.headers.get('Cookie') || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (_) {} }
  });
  return out;
}

export const cookieHeader = (name, value, seconds, secure) =>
  `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${secure ? '; Secure' : ''}`;

// Signed, expiring tokens: "<expiryMs>.<hmac>"  (Workers keep no memory between requests, so sessions must be stateless)
export async function makeToken(secret, scope, ttlMs) {
  const exp = Date.now() + ttlMs;
  return `${exp}.${await hmacHex(secret, scope + ':' + exp)}`;
}
export async function checkToken(secret, scope, token) {
  if (!token) return false;
  const [exp, mac] = String(token).split('.');
  if (!exp || !mac || !(Number(exp) > Date.now())) return false;
  return safeEqual(mac, await hmacHex(secret, scope + ':' + exp));
}

// ---- rate limiting, stored in D1 so it works across all Worker instances ----
export async function throttled(db, bucket, ip) {
  const r = await db.prepare('SELECT until_ms FROM rate_limits WHERE bucket = ? AND ip = ?').bind(bucket, ip).first();
  return !!(r && r.until_ms > Date.now());
}
export async function failed(db, bucket, ip) {
  const r = await db.prepare('SELECT n FROM rate_limits WHERE bucket = ? AND ip = ?').bind(bucket, ip).first();
  const n = (r ? r.n : 0) + 1;
  const lock = n >= 5;
  await db.prepare('INSERT INTO rate_limits (bucket, ip, n, until_ms) VALUES (?, ?, ?, ?) ON CONFLICT(bucket, ip) DO UPDATE SET n = excluded.n, until_ms = excluded.until_ms')
    .bind(bucket, ip, lock ? 0 : n, lock ? Date.now() + 60000 : 0).run();
}
export const succeeded = (db, bucket, ip) => db.prepare('DELETE FROM rate_limits WHERE bucket = ? AND ip = ?').bind(bucket, ip).run();
