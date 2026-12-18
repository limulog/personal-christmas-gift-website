'use strict';
const crypto = require('crypto');
const store = require('./database');

const sessions = new Map(); // token -> expiry (ms)
const SESSION_MS = 1000 * 60 * 60 * 2; // 2 hours
const attempts = new Map(); // bucket:ip -> { n, until }
function throttled(bucket, ip) { const a = attempts.get(bucket + ip); return !!(a && a.until > Date.now()); }
function failed(bucket, ip) {
  const k = bucket + ip; const a = attempts.get(k) || { n: 0, until: 0 };
  a.n += 1; if (a.n >= 5) { a.until = Date.now() + 60000; a.n = 0; }
  attempts.set(k, a);
}
function succeeded(bucket, ip) { attempts.delete(bucket + ip); }

function adminPassword() { return process.env.ADMIN_PASSWORD || ''; }

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function login(req, res) {
  const pw = adminPassword();
  if (!pw) return res.status(503).json({ ok: false, message: 'Admin is disabled. Set ADMIN_PASSWORD in your .env file.' });
  const ip = req.ip || 'x';
  if (throttled('admin', ip)) return res.status(429).json({ ok: false, message: 'Too many tries. Wait a minute and try again.' });
  const given = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  if (!safeEqual(given, pw)) { failed('admin', ip); return res.status(401).json({ ok: false, message: 'Wrong password.' }); }
  succeeded('admin', ip);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_MS);
  res.setHeader('Set-Cookie', `limulog_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
  res.json({ ok: true });
}

function logout(req, res) {
  const t = parseCookies(req).limulog_admin;
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', 'limulog_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
}

function isAdmin(req) {
  const t = parseCookies(req).limulog_admin;
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

function requireAdmin(req, res, next) {
  if (!adminPassword()) return res.status(503).json({ ok: false, message: 'Admin is disabled. Set ADMIN_PASSWORD in your .env file.' });
  if (!isAdmin(req)) return res.status(401).json({ ok: false, message: 'Please log in.' });
  next();
}

// ---------- Entrance (the secret date) ----------
const ENTRY_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const sign = (exp) => crypto.createHmac('sha256', store.getEntrySecret()).update(String(exp)).digest('hex');
function isEntry(req) {
  const t = parseCookies(req).limulog_entry;
  if (!t) return false;
  const [exp, mac] = t.split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good));
}
function entrance(req, res) {
  const ip = req.ip || 'x';
  if (throttled('entry', ip)) return res.status(429).json({ ok: false, message: 'Too many tries. Wait a minute and try again.' });
  const given = req.body && typeof req.body.password === 'string' ? req.body.password.slice(0, 40) : '';
  if (!store.verifyEntrance(given)) { failed('entry', ip); return res.status(401).json({ ok: false, message: "Hmm, that's not our date. Try again." }); }
  succeeded('entry', ip);
  const exp = Date.now() + ENTRY_MS;
  res.setHeader('Set-Cookie', `limulog_entry=${exp}.${sign(exp)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ENTRY_MS / 1000}${req.secure ? '; Secure' : ''}`);
  res.json({ ok: true, welcomeSeen: store.isWelcomeSeen() });
}
function entranceLogout(req, res) {
  res.setHeader('Set-Cookie', 'limulog_entry=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
}
// Everything under /api needs the entrance cookie, except the routes listed here.
function requireEntry(req, res, next) {
  const open = req.path.startsWith('/entrance') || req.path.startsWith('/admin') || (req.path === '/letter' && req.method === 'POST');
  if (open || isEntry(req)) return next();
  res.status(401).json({ ok: false, error: 'LOCKED', message: 'Please enter our secret date first.' });
}
// Re-check the OWNER password (not the entrance date) for one specific action
function checkOwnerPassword(req) {
  const ip = req.ip || 'x';
  if (!adminPassword()) return { ok: false, status: 503, message: 'Owner actions are disabled. Set ADMIN_PASSWORD in .env.' };
  if (throttled('owner', ip)) return { ok: false, status: 429, message: 'Too many tries. Wait a minute.' };
  const given = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  if (!safeEqual(given, adminPassword())) { failed('owner', ip); return { ok: false, status: 401, message: 'Wrong owner password.' }; }
  succeeded('owner', ip);
  return { ok: true };
}

module.exports = { login, logout, isAdmin, requireAdmin, safeEqual, adminPassword, entrance, entranceLogout, isEntry, requireEntry, checkOwnerPassword };
