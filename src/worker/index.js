// LimuLog on Cloudflare Workers.
// Static website files are served by Workers Assets (see wrangler.toml). This file only handles /api/*.
// Routes, status codes and JSON shapes match the original Express server (src/routes/*.js).
import config from '../../config.js';
import { Store, RedeemError, normalizeEntrance } from './db.js';
import { parseCookies, cookieHeader, makeToken, checkToken, safeEqual, throttled, failed, succeeded } from './auth.js';

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store'
};
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY, ...extra } });

class BadRequest extends Error {}

async function readBody(request) {
  if (request.method !== 'POST') return {};
  const text = await request.text();
  if (text.length > 32 * 1024) throw new BadRequest();
  if (!text.trim()) return {};
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : {}; } catch (_) { throw new BadRequest(); }
}

// one-time cold-start work per Worker instance
let readyPromise = null, economyProblem = null;
function ready(env) {
  if (!readyPromise) {
    readyPromise = (async () => {
      const e = await new Store(env).init();
      economyProblem = e.ok ? null : `The activity costs add up to ${e.total} but the initial balance is ${e.initial} (difference ${e.difference}). Fix config.js.`;
    })().catch((err) => { readyPromise = null; throw err; });
  }
  return readyPromise;
}

const ENTRY_MS = 1000 * 60 * 60 * 24 * 30, ADMIN_MS = 1000 * 60 * 60 * 2;

async function handleApi(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/', method = request.method;
  if (!env.APP_SECRET) return json({ ok: false, message: 'Server is not configured: the APP_SECRET secret is missing.' }, 500);
  await ready(env);
  if (economyProblem) return json({ ok: false, message: economyProblem }, 500);

  const store = new Store(env), db = env.DB;
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  const secure = url.protocol === 'https:';
  const body = await readBody(request);
  const adminPw = () => env.ADMIN_PASSWORD || '';
  const isEntry = async () => checkToken(await store.entrySecret(), 'entry', parseCookies(request).limulog_entry);
  const isAdmin = async () => checkToken(env.APP_SECRET, 'admin', parseCookies(request).limulog_admin);
  const need503 = () => json({ ok: false, message: 'Admin is disabled. Set the ADMIN_PASSWORD secret.' }, 503);
  const requireAdmin = async () => {
    if (!adminPw()) return need503();
    if (!(await isAdmin())) return json({ ok: false, message: 'Please log in.' }, 401);
    return null;
  };
  const fail = async (e) => {
    if (e instanceof RedeemError) {
      return json({ ok: false, error: e.code, message: e.message, alreadyRedeemed: e.code === 'ALREADY_REDEEMED', ...(await store.summary()) }, e.status);
    }
    console.error(e);
    return json({ ok: false, error: 'SERVER', message: 'Something went wrong. Please try again.' }, 500);
  };
  const adminFail = (e) => {
    if (e instanceof RedeemError) return json({ ok: false, message: e.message }, e.status);
    console.error(e);
    return json({ ok: false, message: 'Something went wrong.' }, 500);
  };

  // ---- the whole API is behind the secret-date entrance, except these ----
  const open = path.startsWith('/api/entrance') || path.startsWith('/api/admin') || (path === '/api/letter' && method === 'POST');
  if (!open && !(await isEntry())) return json({ ok: false, error: 'LOCKED', message: 'Please enter our secret date first.' }, 401);

  const route = `${method} ${path}`;
  switch (route) {
    // ----- entrance -----
    case 'GET /api/entrance/status': {
      const unlocked = await isEntry();
      return json({ unlocked, welcomeSeen: unlocked ? await store.isWelcomeSeen() : null });
    }
    case 'POST /api/entrance': {
      if (await throttled(db, 'entry', ip)) return json({ ok: false, message: 'Too many tries. Wait a minute and try again.' }, 429);
      const given = typeof body.password === 'string' ? body.password.slice(0, 40) : '';
      if (!(await store.verifyEntrance(given))) { await failed(db, 'entry', ip); return json({ ok: false, message: "Hmm, that's not our date. Try again." }, 401); }
      await succeeded(db, 'entry', ip);
      const token = await makeToken(await store.entrySecret(), 'entry', ENTRY_MS);
      return json({ ok: true, welcomeSeen: await store.isWelcomeSeen() }, 200, { 'Set-Cookie': cookieHeader('limulog_entry', token, ENTRY_MS / 1000, secure) });
    }
    case 'POST /api/entrance/logout':
      return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('limulog_entry', '', 0, secure) });
    case 'GET /api/welcome': return json(config.welcome);
    case 'POST /api/welcome/seen': await store.markWelcomeSeen(); return json({ ok: true });

    // ----- balance & actions -----
    case 'GET /api/balance': return json({ ...(await store.summary()), costs: await store.allCosts() });
    case 'GET /api/transactions': {
      const rows = (await store.transactions(50)).map((t) => ({ id: t.id, actionId: t.action_id, type: t.action_type, amount: t.amount, balanceBefore: t.balance_before, balanceAfter: t.balance_after, description: t.description, createdAt: t.created_at }));
      return json({ transactions: rows });
    }
    case 'GET /api/actions': return json({ actions: await store.actionsList(), ...(await store.summary()) });
    case 'POST /api/actions/redeem': {
      try { const tx = await store.redeem(typeof body.actionId === 'string' ? body.actionId : ''); return json({ ok: true, alreadyRedeemed: false, transaction: tx, ...(await store.summary()) }); }
      catch (e) { return fail(e); }
    }
    case 'GET /api/reserved-kisses': return json({ ...(await store.reserved()), configured: (await store.cost('real_life')).toString() });
    case 'POST /api/reserved-kisses': {
      try { const tx = await store.redeem('real_life'); return json({ ok: true, alreadyRedeemed: false, transaction: tx, ...(await store.summary()) }); }
      catch (e) { return fail(e); }
    }
    case 'POST /api/real-life/give': {
      if (!adminPw()) return json({ ok: false, message: 'Owner actions are disabled. Set the ADMIN_PASSWORD secret.' }, 503);
      if (await throttled(db, 'owner', ip)) return json({ ok: false, message: 'Too many tries. Wait a minute.' }, 429);
      if (!(await safeEqual(typeof body.password === 'string' ? body.password : '', adminPw()))) { await failed(db, 'owner', ip); return json({ ok: false, message: 'Wrong owner password.' }, 401); }
      await succeeded(db, 'owner', ip);
      try { const rl = await store.giveRealLife(1); return json({ ok: true, ...(await store.summary()), realLife: rl }); }
      catch (e) { return fail(e); }
    }

    // ----- letter -----
    case 'GET /api/letter': { const l = await store.letter(); return json({ title: l.title, content: l.content, updatedAt: l.updated_at }); }
    case 'POST /api/letter': {
      const denied = await requireAdmin(); if (denied) return denied;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.content === 'string' ? body.content.replace(/\r\n/g, '\n') : '';
      if (!title || title.length > 120) return json({ ok: false, message: 'Title must be 1-120 characters.' }, 400);
      if (!content.trim() || content.length > 8000) return json({ ok: false, message: 'Letter must be 1-8000 characters.' }, 400);
      await store.saveLetter(title, content); return json({ ok: true });
    }

    // ----- admin -----
    case 'POST /api/admin/login': {
      if (!adminPw()) return need503();
      if (await throttled(db, 'admin', ip)) return json({ ok: false, message: 'Too many tries. Wait a minute and try again.' }, 429);
      if (!(await safeEqual(typeof body.password === 'string' ? body.password : '', adminPw()))) { await failed(db, 'admin', ip); return json({ ok: false, message: 'Wrong password.' }, 401); }
      await succeeded(db, 'admin', ip);
      const token = await makeToken(env.APP_SECRET, 'admin', ADMIN_MS);
      return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('limulog_admin', token, ADMIN_MS / 1000, secure) });
    }
    case 'POST /api/admin/logout': return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('limulog_admin', '', 0, secure) });
    case 'GET /api/admin/session': return json({ loggedIn: await isAdmin(), enabled: !!adminPw() });
    case 'GET /api/admin/overview': {
      const denied = await requireAdmin(); if (denied) return denied;
      return json({
        summary: await store.summary(), costs: await store.allCosts(), actions: await store.actionsList(), reserved: await store.reserved(),
        realLife: await store.realLife(), destinations: await store.destinations(), economy: await store.economy(),
        transactions: (await store.transactions(500)).map((t) => ({ id: t.id, actionId: t.action_id, type: t.action_type, amount: t.amount, balanceBefore: t.balance_before, balanceAfter: t.balance_after, description: t.description, createdAt: t.created_at })),
        hasTransactions: await store.hasAnyTransaction(), letter: await store.letter()
      });
    }
    case 'POST /api/admin/settings': {
      const denied = await requireAdmin(); if (denied) return denied;
      try { await store.saveSettings(body); return json({ ok: true, summary: await store.summary(), costs: await store.allCosts(), economy: await store.economy() }); }
      catch (e) { return adminFail(e); }
    }
    case 'POST /api/admin/real-life-give': {
      const denied = await requireAdmin(); if (denied) return denied;
      try { return json({ ok: true, realLife: await store.giveRealLife(body.amount) }); } catch (e) { return adminFail(e); }
    }
    case 'POST /api/admin/reset': {
      const denied = await requireAdmin(); if (denied) return denied;
      if (!(await safeEqual(typeof body.password === 'string' ? body.password : '', adminPw())) || body.confirm !== 'RESET') return json({ ok: false, message: 'Password or confirmation word is wrong.' }, 403);
      await store.reset(); return json({ ok: true, summary: await store.summary() });
    }
    default:
      return json({ ok: false, message: 'Not found.' }, 404);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api')) return env.ASSETS.fetch(request);   // the website itself
    try { return await handleApi(request, env, url); }
    catch (e) {
      if (e instanceof BadRequest) return json({ ok: false, message: 'Bad request.' }, 400);
      console.error(e);
      return json({ ok: false, message: 'Something went wrong.' }, 500);
    }
  }
};
