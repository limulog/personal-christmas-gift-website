// LimuLog data layer for Cloudflare D1. Same business rules as src/database.js (the Node/SQLite version),
// ported to async D1. All kiss amounts are BigInt in JavaScript and TEXT in the database. Never Number.
import config from '../../config.js';
import { hmacHex, safeEqual } from './auth.js';

export class RedeemError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status; }
}

const DIGITS = /^[0-9]{1,40}$/;
export function parseAmount(v) {
  const s = String(v == null ? '' : v).trim();
  return DIGITS.test(s) ? BigInt(s) : null;
}
const now = () => new Date().toISOString();
const sumText = (rows) => rows.reduce((t, r) => t + BigInt(r.amount), 0n);
export const normalizeEntrance = (s) => String(s == null ? '' : s).replace(/\D/g, '');

const BASE_ACTIONS = [
  { id: 'missing_you', title: 'Missing You',      type: 'maze',    description: 'Found the way back (maze)' },
  { id: 'cooking',     title: 'Cooking Together', type: 'cooking', description: 'Cooked pasta together' },
  { id: 'hug',         title: 'Hug Me',           type: 'hug',     description: 'One big hug' },
  { id: 'goodnight',   title: 'Goodnight',        type: 'kiss',    description: 'A goodnight kiss' },
  { id: 'letter',      title: 'Secret Letter',    type: 'letter',  description: 'Opened the secret letter' },
  { id: 'talk',        title: "Let's Talk",       type: 'call',    description: 'Answered the call' }
];

const economySum = (costs, dests) => {
  let t = BigInt(config.realLifeKisses);
  for (const v of Object.values(costs)) t += v;
  for (const d of dests) t += BigInt(d.reward);
  return t;
};
function economyCheck(costs, dests, initial) {
  const total = economySum(costs, dests), diff = total - BigInt(initial);
  return { ok: diff === 0n, total: total.toString(), initial: String(initial), difference: diff.toString() };
}

export function cleanDestinations(arr) {
  if (!Array.isArray(arr) || arr.length < 1 || arr.length > 40) throw new RedeemError('BAD_INPUT', 'Provide between 1 and 40 destinations.', 400);
  const seen = new Set();
  return arr.map((d, i) => {
    const bad = (m) => new RedeemError('BAD_INPUT', `Destination #${i + 1}: ${m}`, 400);
    if (!d || typeof d !== 'object') throw bad('invalid.');
    const id = String(d.id || '').trim();
    if (!/^[a-z0-9-]{2,30}$/.test(id)) throw bad('id must be 2-30 lowercase letters, numbers or dashes.');
    if (seen.has(id)) throw bad('duplicate id "' + id + '".'); seen.add(id);
    const name = String(d.name || '').trim(), description = String(d.description || '').trim();
    if (!name || name.length > 60) throw bad('name must be 1-60 characters.');
    if (description.length > 240) throw bad('description is too long (240 max).');
    const lat = Number(d.lat), lng = Number(d.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw bad('lat must be between -90 and 90.');
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw bad('lng must be between -180 and 180.');
    const reward = parseAmount(d.reward);
    if (reward === null || reward < 1n) throw bad('reward must be a whole number above 0.');
    return { id, name, lat, lng, reward: reward.toString(), description };
  });
}

const UNIQUE_ACTION = 'redeemed_actions.action_id';
const UNIQUE_BEFORE = 'kiss_transactions.balance_before';

export class Store {
  constructor(env) { this.env = env; this.db = env.DB; this._s = null; }

  // ---------- settings (cached for the duration of one request) ----------
  async settings() {
    if (!this._s) {
      const { results } = await this.db.prepare('SELECT key, value FROM settings').all();
      this._s = {}; for (const r of results) this._s[r.key] = r.value;
    }
    return this._s;
  }
  forget() { this._s = null; }
  async setting(k) { return (await this.settings())[k] ?? null; }

  // ---------- first-run seeding (idempotent, safe to run on every cold start) ----------
  async init() {
    const db = this.db, t = now();
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const hex = [...secret].map((b) => b.toString(16).padStart(2, '0')).join('');
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO kiss_balance (id, balance, updated_at) VALUES (1, ?, ?)').bind(BigInt(config.initialBalance).toString(), t),
      db.prepare('INSERT OR IGNORE INTO letters (id, title, content, created_at, updated_at) VALUES (1, ?, ?, ?, ?)').bind(config.defaultLetter.title, config.defaultLetter.content, t, t),
      db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('entry_secret', ?)").bind(hex),
      db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('migration:economy_v2', ?)").bind(t)
    ]);
    this.forget();
    const s = await this.settings();
    // an untouched balance follows config.js (only before the first kiss, and only without an admin override)
    if (!s.initial_balance) {
      const hasTx = await db.prepare('SELECT 1 AS x FROM kiss_transactions LIMIT 1').first();
      if (!hasTx) await db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1 AND balance != ?').bind(BigInt(config.initialBalance).toString(), t, BigInt(config.initialBalance).toString()).run();
    }
    if (!s.entrance_hash) {
      const start = normalizeEntrance(this.env.ENTRANCE_PASSWORD) || normalizeEntrance(config.entranceDate);
      await db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('entrance_hash', ?)").bind(await this.hashEntrance(start)).run();
      this.forget();
    }
    return this.economy();
  }

  // ---------- entrance password (keyed HMAC: fast enough for the free plan's CPU limit) ----------
  async hashEntrance(digits) { return 'hmac:' + await hmacHex(this.env.APP_SECRET, 'entrance:' + digits); }
  async verifyEntrance(input) {
    const d = normalizeEntrance(input);
    if (d.length < 4) return false;
    const stored = await this.setting('entrance_hash');
    if (!stored || !stored.startsWith('hmac:')) return false;
    return safeEqual(stored, await this.hashEntrance(d));
  }
  async entrySecret() { return this.setting('entry_secret'); }
  async isWelcomeSeen() { return (await this.setting('welcome_seen')) === '1'; }
  async markWelcomeSeen() { await this.db.prepare("INSERT INTO settings (key, value) VALUES ('welcome_seen', '1') ON CONFLICT(key) DO UPDATE SET value = '1'").run(); this.forget(); }

  // ---------- configuration (settings override config.js) ----------
  async initialBalance() { const s = await this.setting('initial_balance'); return s && DIGITS.test(s) ? s : BigInt(config.initialBalance).toString(); }
  async destinations() {
    const raw = await this.setting('destinations');
    if (raw) { try { const a = JSON.parse(raw); if (Array.isArray(a)) return a; } catch (_) {} }
    return config.destinations;
  }
  async baseCost(id) { const raw = await this.setting('cost:' + id); return raw && DIGITS.test(raw) ? BigInt(raw) : BigInt(config.costs[id]); }
  async catalog() {
    const list = [];
    for (const a of BASE_ACTIONS) list.push({ ...a, group: a.id, cost: await this.baseCost(a.id) });
    list.push({ id: 'real_life', title: 'Real-Life Kisses', type: 'reserve', description: 'Saved kisses for real life', group: 'real_life', cost: BigInt(config.realLifeKisses) });
    for (const d of await this.destinations()) list.push({ id: 'adventure:' + d.id, title: d.name, type: 'destination', description: 'Adventure to ' + d.name, group: 'adventure', cost: BigInt(d.reward), dest: d });
    return list;
  }
  async economy() {
    const costs = {}; for (const a of BASE_ACTIONS) costs[a.id] = await this.baseCost(a.id);
    return economyCheck(costs, await this.destinations(), await this.initialBalance());
  }
  async cost(id) { const a = (await this.catalog()).find((x) => x.id === id); return a ? a.cost : null; }
  async allCosts() { const o = {}; for (const a of BASE_ACTIONS) o[a.id] = (await this.baseCost(a.id)).toString(); o.real_life = config.realLifeKisses; return o; }

  // ---------- reads ----------
  async balance() { return BigInt((await this.db.prepare('SELECT balance FROM kiss_balance WHERE id = 1').first()).balance); }
  async realLife() {
    const [r, g] = await this.db.batch([this.db.prepare('SELECT amount FROM reserved_kisses'), this.db.prepare('SELECT amount FROM real_life_given')]);
    const reserved = sumText(r.results), given = sumText(g.results);
    return { reserved: reserved.toString(), given: given.toString(), owed: (reserved - given).toString() };
  }
  async redeemedIds() { const { results } = await this.db.prepare('SELECT action_id FROM redeemed_actions').all(); return new Set(results.map((r) => r.action_id)); }

  async summary() {
    const [bal, tx, res, giv, red] = await this.db.batch([
      this.db.prepare('SELECT balance FROM kiss_balance WHERE id = 1'),
      this.db.prepare("SELECT amount FROM kiss_transactions WHERE action_type != 'reserve'"),
      this.db.prepare('SELECT amount FROM reserved_kisses'),
      this.db.prepare('SELECT amount FROM real_life_given'),
      this.db.prepare('SELECT action_id FROM redeemed_actions')
    ]);
    const reserved = sumText(res.results), given = sumText(giv.results);
    const done = new Set(red.results.map((r) => r.action_id));
    const dests = await this.destinations();
    const destDone = dests.filter((d) => done.has('adventure:' + d.id)).length;
    const flags = ['missing_you', 'cooking', 'hug', 'goodnight', 'letter', 'talk', 'real_life'].filter((id) => done.has(id)).length + (dests.length > 0 && destDone === dests.length ? 1 : 0);
    return {
      balance: BigInt(bal.results[0].balance).toString(),
      reserved: reserved.toString(), realLifeGiven: given.toString(), realLifeOwed: (reserved - given).toString(),
      redeemedTotal: sumText(tx.results).toString(),
      initialBalance: await this.initialBalance(),
      activitiesDone: flags, activitiesTotal: 8, adventureDone: destDone, adventureTotal: dests.length
    };
  }

  async actionsList() {
    const { results } = await this.db.prepare('SELECT action_id, redeemed_at FROM redeemed_actions').all();
    const map = new Map(results.map((r) => [r.action_id, r.redeemed_at]));
    return (await this.catalog()).map((a) => {
      const o = { id: a.id, title: a.title, group: a.group, cost: a.cost.toString(), redeemed: map.has(a.id), redeemedAt: map.get(a.id) || null };
      if (a.dest) o.dest = { id: a.dest.id, name: a.dest.name, lat: a.dest.lat, lng: a.dest.lng, description: a.dest.description };
      return o;
    });
  }

  // ---------- the one and only place kisses move ----------
  // D1 has no interactive transactions, so the write is ONE atomic batch. Two database rules protect it:
  //   UNIQUE(redeemed_actions.action_id)        -> an action can never be redeemed twice
  //   UNIQUE(kiss_transactions.balance_before)  -> two requests can never both spend from the same balance
  // If either is violated the whole batch is rolled back, so nothing is half-written.
  async redeem(actionId) {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 5 + Math.random() * 25 * Math.min(attempt, 6)));   // tiny random backoff when another request spent first
      this.forget();
      const action = (await this.catalog()).find((a) => a.id === actionId);
      if (!action) throw new RedeemError('UNKNOWN_ACTION', 'Unknown action.', 400);
      if (await this.db.prepare('SELECT 1 AS x FROM redeemed_actions WHERE action_id = ?').bind(actionId).first()) {
        throw new RedeemError('ALREADY_REDEEMED', 'This kiss was already given.', 409);
      }
      let charge = action.cost, note = action.description, dropCredit = false;
      if (actionId === 'missing_you') {
        const credit = BigInt((await this.setting('prepaid_credit')) || '0');
        if (credit > 0n && credit < charge) { charge -= credit; note += ` (includes ${credit} kiss(es) already paid earlier)`; }
        dropCredit = (await this.setting('prepaid_credit')) !== null;
      }
      const before = await this.balance();
      if (charge > before) throw new RedeemError('INSUFFICIENT', 'Not enough kisses left for that.', 400);
      const after = before - charge;
      if (after < 0n) throw new RedeemError('INSUFFICIENT', 'Not enough kisses left for that.', 400);
      const t = now(), db = this.db;
      const stmts = [
        db.prepare('INSERT INTO kiss_transactions (action_id, action_type, amount, balance_before, balance_after, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(actionId, action.type, charge.toString(), before.toString(), after.toString(), note, t),
        db.prepare('INSERT INTO redeemed_actions (action_id, redeemed_at, transaction_id) VALUES (?, ?, last_insert_rowid())').bind(actionId, t),
        db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1 AND balance = ?').bind(after.toString(), t, before.toString())
      ];
      if (action.type === 'reserve') stmts.push(db.prepare('INSERT INTO reserved_kisses (amount, purpose, created_at) VALUES (?, ?, ?)').bind(charge.toString(), 'Real-life kisses, to be given in person', t));
      if (dropCredit) stmts.push(db.prepare("DELETE FROM settings WHERE key = 'prepaid_credit'"));
      try {
        const res = await db.batch(stmts);
        this.forget();
        return { transactionId: Number(res[0].meta.last_row_id), amount: charge.toString(), before: before.toString(), after: after.toString(), redeemedAt: t };
      } catch (e) {
        const m = String(e && e.message || e);
        if (m.includes(UNIQUE_ACTION)) throw new RedeemError('ALREADY_REDEEMED', 'This kiss was already given.', 409);
        if (m.includes(UNIQUE_BEFORE)) continue;     // another request spent first: re-read and try again
        throw e;
      }
    }
    throw new RedeemError('BUSY', 'That took too long. Please try again.', 409);
  }

  // ---------- real-life kisses given in person ----------
  async giveRealLife(n) {
    const v = parseAmount(n == null ? '1' : n);
    if (v === null || v >= 10n ** 15n) throw new RedeemError('BAD_INPUT', 'Amount must be a whole number.', 400);
    if (v < 1n) throw new RedeemError('NONE_OWED', 'No more real-life kisses are owed.', 409);
    // one atomic statement: only inserts if the total given would not go above the total reserved
    const res = await this.db.prepare(
      `INSERT INTO real_life_given (amount, created_at)
       SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM reserved_kisses) > 0
         AND (SELECT COALESCE(SUM(CAST(amount AS INTEGER)), 0) FROM real_life_given) + CAST(?1 AS INTEGER)
             <= (SELECT COALESCE(SUM(CAST(amount AS INTEGER)), 0) FROM reserved_kisses)`
    ).bind(v.toString(), now()).run();
    if (res.meta.changes === 0) {
      const rl = await this.realLife();
      if (BigInt(rl.reserved) === 0n) throw new RedeemError('NOT_RESERVED', 'The real-life kisses have not been saved yet.', 409);
      throw new RedeemError('NONE_OWED', 'No more real-life kisses are owed.', 409);
    }
    return this.realLife();
  }

  async reserved() {
    const { results } = await this.db.prepare('SELECT * FROM reserved_kisses ORDER BY id DESC').all();
    const rl = await this.realLife();
    return { ...rl, total: rl.reserved, entries: results };
  }

  // ---------- admin ----------
  async hasAnyTransaction() { return !!(await this.db.prepare('SELECT 1 AS x FROM kiss_transactions LIMIT 1').first()); }
  async transactions(limit) { const { results } = await this.db.prepare('SELECT * FROM kiss_transactions ORDER BY id DESC LIMIT ?').bind(limit).all(); return results; }
  async letter() { return this.db.prepare('SELECT title, content, updated_at FROM letters WHERE id = 1').first(); }
  async saveLetter(title, content) { await this.db.prepare('UPDATE letters SET title = ?, content = ?, updated_at = ? WHERE id = 1').bind(title, content, now()).run(); }

  async saveSettings(p) {
    this.forget();
    const locked = await this.hasAnyTransaction(), done = await this.redeemedIds();
    const costs = {};
    for (const a of BASE_ACTIONS) {
      let v = await this.baseCost(a.id);
      if (p.costs && p.costs[a.id] !== undefined) {
        const amt = parseAmount(p.costs[a.id]);
        if (amt === null || amt < 1n) throw new RedeemError('BAD_INPUT', `Cost for "${a.title}" must be a whole number above 0.`, 400);
        if (done.has(a.id) && amt !== v) throw new RedeemError('LOCKED', `"${a.title}" was already redeemed, so its cost is locked.`, 409);
        v = amt;
      }
      costs[a.id] = v;
    }
    let dests = await this.destinations();
    if (p.destinations !== undefined) {
      dests = cleanDestinations(p.destinations);
      for (const old of await this.destinations()) {
        if (!done.has('adventure:' + old.id)) continue;
        const nu = dests.find((d) => d.id === old.id);
        if (!nu || nu.reward !== String(old.reward)) throw new RedeemError('LOCKED', `"${old.name}" was already visited, so it and its reward are locked.`, 409);
      }
    }
    const currentInitial = await this.initialBalance();
    let initial = currentInitial;
    if (p.initialBalance !== undefined && p.initialBalance !== null && String(p.initialBalance) !== '') {
      const amt = parseAmount(p.initialBalance);
      if (amt === null || amt === 0n) throw new RedeemError('BAD_INPUT', 'Initial balance must be a whole number above 0.', 400);
      if (locked && amt.toString() !== initial) throw new RedeemError('LOCKED', 'The initial balance can only be changed before the first kiss is spent.', 409);
      initial = amt.toString();
    }
    const e = economyCheck(costs, dests, initial);
    if (!e.ok) {
      const d = BigInt(e.difference);
      throw new RedeemError('ECONOMY', `The costs add up to ${e.total}, but the initial balance is ${e.initial}. ${d > 0n ? 'Lower the costs by ' + d : 'Add ' + (-d) + ' more to the costs'} so they match exactly.`, 400);
    }
    const db = this.db, up = "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";
    const stmts = [];
    for (const a of BASE_ACTIONS) stmts.push(db.prepare(up).bind('cost:' + a.id, costs[a.id].toString()));
    if (p.destinations !== undefined) stmts.push(db.prepare(up).bind('destinations', JSON.stringify(dests)));
    if (initial !== currentInitial || (!locked && p.initialBalance)) {
      stmts.push(db.prepare(up).bind('initial_balance', initial));
      if (!locked) stmts.push(db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').bind(initial, now()));
    }
    if (p.entrancePassword !== undefined && String(p.entrancePassword) !== '') {
      const d = normalizeEntrance(p.entrancePassword);
      if (d.length < 4 || d.length > 20 || d !== String(p.entrancePassword).trim()) throw new RedeemError('BAD_INPUT', 'The entrance password must be 4-20 digits (for example 10022026).', 400);
      stmts.push(db.prepare(up).bind('entrance_hash', await this.hashEntrance(d)));
    }
    await db.batch(stmts);
    this.forget();
  }

  async reset() {
    const db = this.db;
    await db.batch([
      db.prepare('DELETE FROM redeemed_actions'), db.prepare('DELETE FROM kiss_transactions'),
      db.prepare('DELETE FROM reserved_kisses'), db.prepare('DELETE FROM real_life_given'),
      db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('kiss_transactions','redeemed_actions','reserved_kisses','real_life_given')"),
      db.prepare("DELETE FROM settings WHERE key IN ('prepaid_credit','welcome_seen')"),
      db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').bind(BigInt(await this.initialBalance()).toString(), now())
    ]);
    this.forget();
  }
}
