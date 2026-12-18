'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const config = require('../config');

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'database', 'limulog.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---------------------------------------------------------------------------
// Schema (CREATE IF NOT EXISTS: existing databases are kept, never reset)
// ---------------------------------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS kiss_balance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  balance TEXT NOT NULL,                 -- BigInt stored as TEXT
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kiss_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  amount TEXT NOT NULL,
  balance_before TEXT NOT NULL,
  balance_after TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS redeemed_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_id TEXT NOT NULL UNIQUE,        -- one redemption per action, ever
  redeemed_at TEXT NOT NULL,
  transaction_id INTEGER NOT NULL REFERENCES kiss_transactions(id)
);
CREATE TABLE IF NOT EXISTS reserved_kisses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  amount TEXT NOT NULL,
  purpose TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS real_life_given (   -- real-life kisses that have been delivered in person
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  amount TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

const now = () => new Date().toISOString();
const DIGITS = /^[0-9]{1,40}$/;
function parseAmount(v) {
  const s = String(v == null ? '' : v).trim();
  return DIGITS.test(s) ? BigInt(s) : null;
}
const getSetting = (k) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : null; };
const setSetting = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
const delSetting = (k) => db.prepare('DELETE FROM settings WHERE key = ?').run(k);

class RedeemError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status; }
}

// ---------------------------------------------------------------------------
// Settings-aware configuration
// ---------------------------------------------------------------------------
function getInitialBalanceSetting() {
  const s = getSetting('initial_balance');
  return s && DIGITS.test(s) ? s : BigInt(config.initialBalance).toString();
}
function getDestinations() {
  const raw = getSetting('destinations');
  if (raw) { try { const a = JSON.parse(raw); if (Array.isArray(a)) return a; } catch (_) {} }
  return config.destinations;
}
function getBaseCost(id) {
  const raw = getSetting('cost:' + id);
  return raw && DIGITS.test(raw) ? BigInt(raw) : BigInt(config.costs[id]);
}
const BASE_ACTIONS = [
  { id: 'missing_you', title: 'Missing You',      type: 'maze',    description: 'Found the way back (maze)' },
  { id: 'cooking',     title: 'Cooking Together', type: 'cooking', description: 'Cooked pasta together' },
  { id: 'hug',         title: 'Hug Me',           type: 'hug',     description: 'One big hug' },
  { id: 'goodnight',   title: 'Goodnight',        type: 'kiss',    description: 'A goodnight kiss' },
  { id: 'letter',      title: 'Secret Letter',    type: 'letter',  description: 'Opened the secret letter' },
  { id: 'talk',        title: "Let's Talk",       type: 'call',    description: 'Answered the call' }
];

// The full list of things that can spend kisses, with their cost.
function buildCatalog() {
  const list = BASE_ACTIONS.map((a) => ({ ...a, group: a.id, cost: getBaseCost(a.id) }));
  list.push({ id: 'real_life', title: 'Real-Life Kisses', type: 'reserve', description: 'Saved kisses for real life', group: 'real_life', cost: BigInt(config.realLifeKisses) });
  for (const d of getDestinations()) {
    list.push({ id: 'adventure:' + d.id, title: d.name, type: 'destination', description: 'Adventure to ' + d.name, group: 'adventure', cost: BigInt(d.reward), dest: d });
  }
  return list;
}
const catalogMap = () => new Map(buildCatalog().map((a) => [a.id, a]));
const getCost = (id) => { const a = catalogMap().get(id); return a ? a.cost : null; };

// ---------------------------------------------------------------------------
// ECONOMY CHECK: the eight activities must add up to the initial balance, exactly.
// ---------------------------------------------------------------------------
function economySum(costs, dests) {
  let total = BigInt(config.realLifeKisses);
  for (const v of Object.values(costs)) total += v;
  for (const d of dests) total += BigInt(d.reward);
  return total;
}
function economyCheck(costs, dests, initial) {
  const total = economySum(costs, dests);
  const diff = total - BigInt(initial);
  return { ok: diff === 0n, total: total.toString(), initial: String(initial), difference: diff.toString() };
}
function currentEconomy() {
  const costs = {}; for (const a of BASE_ACTIONS) costs[a.id] = getBaseCost(a.id);
  return economyCheck(costs, getDestinations(), getInitialBalanceSetting());
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
(function seed() {
  if (!db.prepare('SELECT 1 FROM kiss_balance WHERE id = 1').get()) {
    db.prepare('INSERT INTO kiss_balance (id, balance, updated_at) VALUES (1, ?, ?)').run(BigInt(config.initialBalance).toString(), now());
  }
  if (!db.prepare('SELECT 1 FROM letters WHERE id = 1').get()) {
    const t = now();
    db.prepare('INSERT INTO letters (id, title, content, created_at, updated_at) VALUES (1, ?, ?, ?, ?)').run(config.defaultLetter.title, config.defaultLetter.content, t, t);
  }
  // keep an untouched balance in sync with config.js (only before the first kiss, and only without an admin override)
  if (!db.prepare('SELECT 1 FROM kiss_transactions LIMIT 1').get() && !getSetting('initial_balance')) {
    db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').run(BigInt(config.initialBalance).toString(), now());
  }
  if (!getSetting('entry_secret')) setSetting('entry_secret', crypto.randomBytes(32).toString('hex'));
})();

// ---------------------------------------------------------------------------
// Entrance password (the secret date), stored hashed
// ---------------------------------------------------------------------------
const normalizeEntrance = (s) => String(s == null ? '' : s).replace(/\D/g, '');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}
function checkHash(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 32), b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
(function seedEntrance() {
  if (!getSetting('entrance_hash')) {
    const start = normalizeEntrance(process.env.ENTRANCE_PASSWORD) || normalizeEntrance(config.entranceDate);
    setSetting('entrance_hash', hashPassword(start));
  }
})();
const verifyEntrance = (input) => { const d = normalizeEntrance(input); return d.length >= 4 && checkHash(d, getSetting('entrance_hash')); };
const getEntrySecret = () => getSetting('entry_secret');
const isWelcomeSeen = () => getSetting('welcome_seen') === '1';
const markWelcomeSeen = () => setSetting('welcome_seen', '1');

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
const getBalance = () => BigInt(db.prepare('SELECT balance FROM kiss_balance WHERE id = 1').get().balance);
const sumColumn = (rows) => rows.reduce((t, r) => t + BigInt(r.amount), 0n);
const redeemedIds = () => new Set(db.prepare('SELECT action_id FROM redeemed_actions').all().map((r) => r.action_id));

function getRealLife() {
  const reserved = sumColumn(db.prepare('SELECT amount FROM reserved_kisses').all());
  const given = sumColumn(db.prepare('SELECT amount FROM real_life_given').all());
  return { reserved: reserved.toString(), given: given.toString(), owed: (reserved - given).toString() };
}

function getSummary() {
  const rl = getRealLife();
  const redeemed = sumColumn(db.prepare("SELECT amount FROM kiss_transactions WHERE action_type != 'reserve'").all());
  const done = redeemedIds();
  const dests = getDestinations();
  const destDone = dests.filter((d) => done.has('adventure:' + d.id)).length;
  const flags = ['missing_you', 'cooking', 'hug', 'goodnight', 'letter', 'talk', 'real_life'].filter((id) => done.has(id)).length
    + (dests.length > 0 && destDone === dests.length ? 1 : 0);
  return {
    balance: getBalance().toString(),
    reserved: rl.reserved, realLifeGiven: rl.given, realLifeOwed: rl.owed,
    redeemedTotal: redeemed.toString(),
    initialBalance: getInitialBalanceSetting(),
    activitiesDone: flags, activitiesTotal: 8,
    adventureDone: destDone, adventureTotal: dests.length
  };
}

function getActionsList() {
  const rows = db.prepare('SELECT action_id, redeemed_at FROM redeemed_actions').all();
  const map = new Map(rows.map((r) => [r.action_id, r.redeemed_at]));
  return buildCatalog().map((a) => {
    const out = { id: a.id, title: a.title, group: a.group, cost: a.cost.toString(), redeemed: map.has(a.id), redeemedAt: map.get(a.id) || null };
    if (a.dest) out.dest = { id: a.dest.id, name: a.dest.name, lat: a.dest.lat, lng: a.dest.lng, description: a.dest.description };
    return out;
  });
}
function getAllCosts() {
  const o = {}; for (const a of BASE_ACTIONS) o[a.id] = getBaseCost(a.id).toString();
  o.real_life = config.realLifeKisses;
  return o;
}

// ---------------------------------------------------------------------------
// The one and only function that moves kisses (inside a SQLite transaction)
// ---------------------------------------------------------------------------
const redeemTx = db.transaction((actionId) => {
  const action = catalogMap().get(actionId);
  if (!action) throw new RedeemError('UNKNOWN_ACTION', 'Unknown action.', 400);
  if (db.prepare('SELECT 1 FROM redeemed_actions WHERE action_id = ?').get(actionId)) {
    throw new RedeemError('ALREADY_REDEEMED', 'This kiss was already given.', 409);
  }
  let charge = action.cost;
  let note = action.description;
  // Legacy: an old 1-kiss "opening" charge was pre-paid toward Missing You so the total still ends at exactly zero.
  if (actionId === 'missing_you') {
    const credit = BigInt(getSetting('prepaid_credit') || '0');
    if (credit > 0n && credit < charge) { charge -= credit; note += ` (includes ${credit} kiss(es) already paid earlier)`; }
    delSetting('prepaid_credit');
  }
  const before = getBalance();
  if (charge > before) throw new RedeemError('INSUFFICIENT', 'Not enough kisses left for that.', 400);
  const after = before - charge;
  if (after < 0n) throw new RedeemError('INSUFFICIENT', 'Not enough kisses left for that.', 400);
  const t = now();
  db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').run(after.toString(), t);
  const info = db.prepare(`INSERT INTO kiss_transactions (action_id, action_type, amount, balance_before, balance_after, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(actionId, action.type, charge.toString(), before.toString(), after.toString(), note, t);
  // UNIQUE(action_id) makes a double redemption impossible even if the check above were bypassed
  db.prepare('INSERT INTO redeemed_actions (action_id, redeemed_at, transaction_id) VALUES (?, ?, ?)').run(actionId, t, info.lastInsertRowid);
  if (action.type === 'reserve') {
    db.prepare('INSERT INTO reserved_kisses (amount, purpose, created_at) VALUES (?, ?, ?)').run(charge.toString(), 'Real-life kisses, to be given in person', t);
  }
  return { transactionId: Number(info.lastInsertRowid), amount: charge.toString(), before: before.toString(), after: after.toString(), redeemedAt: t };
});
const redeem = (actionId) => redeemTx(String(actionId));

// ---------------------------------------------------------------------------
// Real-life kisses given in person (owed count goes down, never below zero)
// ---------------------------------------------------------------------------
const giveRealLifeTx = db.transaction((n) => {
  const amt = BigInt(n);
  const rl = getRealLife();
  if (BigInt(rl.reserved) === 0n) throw new RedeemError('NOT_RESERVED', 'The real-life kisses have not been saved yet.', 409);
  if (amt < 1n || amt > BigInt(rl.owed)) throw new RedeemError('NONE_OWED', 'No more real-life kisses are owed.', 409);
  db.prepare('INSERT INTO real_life_given (amount, created_at) VALUES (?, ?)').run(amt.toString(), now());
  return getRealLife();
});
function giveRealLife(n) {
  const v = parseAmount(n == null ? '1' : n);
  if (v === null) throw new RedeemError('BAD_INPUT', 'Amount must be a whole number.', 400);
  return giveRealLifeTx(v.toString());
}

// ---------------------------------------------------------------------------
// MIGRATION: bring a database made with the old "1 kiss each" costs onto the new economy.
// Nothing is deleted. Differences are written as visible 'adjustment' transactions, never as silent changes.
// ---------------------------------------------------------------------------
const migrateTx = db.transaction(() => {
  db.prepare("DELETE FROM settings WHERE key LIKE 'cost:%'").run(); // old cost overrides are replaced by the new economy
  const paidFor = (id) => sumColumn(db.prepare('SELECT amount FROM kiss_transactions WHERE action_id = ?').all(id));
  let credit = paidFor('opening');
  const done = redeemedIds();
  for (const a of buildCatalog()) {
    if (!done.has(a.id)) continue;
    let want = a.cost;
    if (a.id === 'missing_you' && credit > 0n && credit < want) { want -= credit; credit = 0n; }
    const paid = paidFor(a.id);
    if (want > paid) {
      const diff = want - paid, before = getBalance();
      if (diff > before) continue;
      const after = before - diff, t = now();
      db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').run(after.toString(), t);
      db.prepare(`INSERT INTO kiss_transactions (action_id, action_type, amount, balance_before, balance_after, description, created_at) VALUES (?, 'adjustment', ?, ?, ?, ?, ?)`)
        .run('adjust:' + a.id, diff.toString(), before.toString(), after.toString(), 'Economy update: ' + a.title + ' now has its full cost', t);
    }
  }
  if (credit > 0n) setSetting('prepaid_credit', credit.toString());
  setSetting('migration:economy_v2', now());
});
if (!getSetting('migration:economy_v2')) migrateTx();

// Refuse to run with an economy that does not add up.
(function assertEconomy() {
  const e = currentEconomy();
  if (!e.ok) {
    console.error('\nLIMULOG ECONOMY ERROR: the activity costs add up to ' + e.total + ',\n' +
      'but the initial balance is ' + e.initial + ' (difference ' + e.difference + ').\n' +
      'Fix the numbers in config.js so they add up exactly, then start again.\n');
    process.exit(1);
  }
})();

// ---------------------------------------------------------------------------
// Admin helpers
// ---------------------------------------------------------------------------
const hasAnyTransaction = () => !!db.prepare('SELECT 1 FROM kiss_transactions LIMIT 1').get();

function cleanDestinations(arr) {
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

const saveSettingsTx = db.transaction((p) => {
  const locked = hasAnyTransaction();
  const done = redeemedIds();
  // costs
  const costs = {};
  for (const a of BASE_ACTIONS) {
    let v = getBaseCost(a.id);
    if (p.costs && p.costs[a.id] !== undefined) {
      const amt = parseAmount(p.costs[a.id]);
      if (amt === null || amt < 1n) throw new RedeemError('BAD_INPUT', `Cost for "${a.title}" must be a whole number above 0.`, 400);
      if (done.has(a.id) && amt !== v) throw new RedeemError('LOCKED', `"${a.title}" was already redeemed, so its cost is locked.`, 409);
      v = amt;
    }
    costs[a.id] = v;
  }
  // destinations
  let dests = getDestinations();
  if (p.destinations !== undefined) {
    dests = cleanDestinations(p.destinations);
    for (const old of getDestinations()) {
      if (!done.has('adventure:' + old.id)) continue;
      const nu = dests.find((d) => d.id === old.id);
      if (!nu || nu.reward !== String(old.reward)) throw new RedeemError('LOCKED', `"${old.name}" was already visited, so it and its reward are locked.`, 409);
    }
  }
  // initial balance
  let initial = getInitialBalanceSetting();
  if (p.initialBalance !== undefined && p.initialBalance !== null && String(p.initialBalance) !== '') {
    const amt = parseAmount(p.initialBalance);
    if (amt === null || amt === 0n) throw new RedeemError('BAD_INPUT', 'Initial balance must be a whole number above 0.', 400);
    if (locked && amt.toString() !== initial) throw new RedeemError('LOCKED', 'The initial balance can only be changed before the first kiss is spent.', 409);
    initial = amt.toString();
  }
  // the whole economy must add up exactly
  const e = economyCheck(costs, dests, initial);
  if (!e.ok) {
    const d = BigInt(e.difference);
    throw new RedeemError('ECONOMY', `The costs add up to ${e.total}, but the initial balance is ${e.initial}. ${d > 0n ? 'Lower the costs by ' + d : 'Add ' + (-d) + ' more to the costs'} so they match exactly.`, 400);
  }
  for (const a of BASE_ACTIONS) setSetting('cost:' + a.id, costs[a.id].toString());
  if (p.destinations !== undefined) setSetting('destinations', JSON.stringify(dests));
  if (initial !== getInitialBalanceSetting() || (!locked && p.initialBalance)) {
    setSetting('initial_balance', initial);
    if (!locked) db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').run(initial, now());
  }
  if (p.entrancePassword !== undefined && String(p.entrancePassword) !== '') {
    const d = normalizeEntrance(p.entrancePassword);
    if (d.length < 4 || d.length > 20 || d !== String(p.entrancePassword).trim()) throw new RedeemError('BAD_INPUT', 'The entrance password must be 4-20 digits (for example 10022026).', 400);
    setSetting('entrance_hash', hashPassword(d));
  }
});

const resetTx = db.transaction(() => {
  for (const t of ['redeemed_actions', 'kiss_transactions', 'reserved_kisses', 'real_life_given']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('kiss_transactions','redeemed_actions','reserved_kisses','real_life_given')").run();
  delSetting('prepaid_credit'); delSetting('welcome_seen');
  db.prepare('UPDATE kiss_balance SET balance = ?, updated_at = ? WHERE id = 1').run(BigInt(getInitialBalanceSetting()).toString(), now());
});

const getTransactions = (limit) => db.prepare('SELECT * FROM kiss_transactions ORDER BY id DESC LIMIT ?').all(limit);
function getReserved() {
  const entries = db.prepare('SELECT * FROM reserved_kisses ORDER BY id DESC').all();
  return { ...getRealLife(), total: getRealLife().reserved, entries };
}
const getLetter = () => db.prepare('SELECT title, content, updated_at FROM letters WHERE id = 1').get();
const saveLetter = (title, content) => db.prepare('UPDATE letters SET title = ?, content = ?, updated_at = ? WHERE id = 1').run(title, content, now());

module.exports = {
  db, RedeemError, redeem, getSummary, getActionsList, getAllCosts, getCost, parseAmount,
  saveSettingsTx, resetTx, getTransactions, getReserved, getRealLife, giveRealLife, getLetter, saveLetter,
  hasAnyTransaction, getDestinations, currentEconomy, verifyEntrance, getEntrySecret, isWelcomeSeen, markWelcomeSeen,
  normalizeEntrance, config
};
