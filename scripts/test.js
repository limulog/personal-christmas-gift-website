// Automated backend tests. Run:  npm test
// Uses throw-away databases, so your real data is never touched.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const Database = require('better-sqlite3');
const config = require('../config');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'limulog-'));
const PORT = 3999, PW = 'ownerpw', base = `http://localhost:${PORT}/api`;
let proc, fails = 0, cookie = '';
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const req = async (method, p, b, h = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...h }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {}
  return { s: r.status, j, h: r.headers };
};
const post = (p, b, h) => req('POST', p, b || {}, h), get = async (p, h) => (await req('GET', p, null, h)).j;
async function start(db) {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], { env: { ...process.env, PORT, DB_PATH: db, ADMIN_PASSWORD: PW, ENTRANCE_PASSWORD: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/entrance/status'); return; } catch (_) { await sleep(150); } }
  throw new Error('server did not start');
}
const stop = async () => { proc.kill(); await sleep(300); };
async function unlock() { const r = await post('/entrance', { password: '10 / 02 / 2026' }); cookie = r.h.get('set-cookie').split(';')[0]; return r; }
async function adminLogin() { const r = await post('/admin/login', { password: PW }); return { Cookie: cookie + '; ' + r.h.get('set-cookie').split(';')[0] }; }

(async () => {
  const INIT = BigInt(config.initialBalance);
  console.log('Economy on paper');
  let sum = BigInt(config.realLifeKisses); Object.values(config.costs).forEach((v) => sum += BigInt(v)); config.destinations.forEach((d) => sum += BigInt(d.reward));
  ok(sum === INIT && INIT === 10n ** 21n, 'eight activity costs add up to exactly 1 followed by 21 zeros');
  ok(new Set(Object.values(config.costs)).size === 6, 'the six virtual costs are all different');

  console.log('Entrance password');
  const DB1 = path.join(tmp, 'a.db'); await start(DB1);
  ok((await req('GET', '/balance')).s === 401, 'API is locked before the entrance');
  ok((await get('/entrance/status')).unlocked === false, 'status says locked');
  ok((await post('/entrance', { password: '11022026' })).s === 401, 'wrong date rejected');
  ok((await post('/entrance', { password: '2026' })).s === 401, 'short guess rejected');
  const u = await unlock(); ok(u.s === 200 && u.j.welcomeSeen === false, '10/02/2026 (any separators) unlocks');
  ok((await get('/entrance/status')).unlocked === true, 'status says unlocked');
  ok(!fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8').includes('10022026'), 'password is not in frontend source');
  await post('/welcome/seen'); ok((await get('/entrance/status')).welcomeSeen === true, 'welcome screen remembered as seen');

  console.log('Balance and one-time redemptions');
  let b = await get('/balance'); ok(b.balance === '1000000000000000000000', 'starts at 1,000,000,000,000,000,000,000');
  const rs = await Promise.all(Array.from({ length: 25 }, () => post('/actions/redeem', { actionId: 'hug' })));
  ok(rs.filter((x) => x.s === 200).length === 1, 'rapid clicks: exactly one success out of 25');
  b = await get('/balance'); ok(BigInt(b.balance) === INIT - BigInt(config.costs.hug), 'hug charged exactly its configured cost, once');
  ok((await post('/actions/redeem', { actionId: 'hug', amount: '1' })).s === 409, 'client-sent amounts are ignored / no 2nd charge');
  ok((await post('/actions/redeem', { actionId: 'opening' })).s === 400, 'there is no cost for opening the website');
  ok((await post('/actions/redeem', { actionId: 'hack' })).s === 400, 'unknown action rejected');
  for (const id of ['missing_you', 'cooking', 'goodnight', 'letter', 'talk']) {
    ok((await post('/actions/redeem', { actionId: id })).s === 200, id + ' redeems');
    ok((await post('/actions/redeem', { actionId: id })).s === 409, id + ' rejects a 2nd redemption');
  }
  ok((await get('/letter')).content.length > 10, 'letter readable after redemption (no charge)');
  const balBeforeLetterRead = (await get('/balance')).balance; await get('/letter'); ok((await get('/balance')).balance === balBeforeLetterRead, 'reading the letter again costs nothing');
  const list = (await get('/actions')).actions;
  ok(list.filter((a) => a.group === 'adventure').length === 10, '10 destinations listed with coordinates: ' + (list.find((a) => a.id === 'adventure:paris').dest.lat));
  for (const d of config.destinations) {
    ok((await post('/actions/redeem', { actionId: 'adventure:' + d.id })).s === 200, 'destination ' + d.id + ' pays once');
  }
  ok((await post('/actions/redeem', { actionId: 'adventure:paris' })).s === 409, 'a destination cannot be used twice');
  b = await get('/balance'); ok(b.balance === '100', 'all but real-life done: exactly 100 kisses remain (' + b.balance + ')');
  ok(b.activitiesDone === 7, '7 of 8 activities complete');
  const r = await post('/reserved-kisses'); ok(r.s === 200 && r.j.balance === '0', 'real-life reserve takes the last 100 -> balance is exactly 0');
  ok((await post('/reserved-kisses')).s === 409, 'real-life reserve only once');
  b = await get('/balance'); ok(b.balance === '0' && b.activitiesDone === 8, 'ALL EIGHT activities done: virtual balance is exactly 0');
  ok(b.reserved === '100' && b.realLifeOwed === '100', 'reserved 100 tracked separately');
  const tx = await get('/transactions'); ok(tx.transactions.length === 17, 'transactions recorded');
  const all = (await adminLoginTx());
  async function adminLoginTx() { const h = await adminLogin(); return (await req('GET', '/admin/overview', null, h)).j.transactions; }
  let spent = 0n; all.forEach((t) => { if (t.type !== 'reserve') spent += BigInt(t.amount); });
  ok(all.length === 17, 'every redemption has a transaction row (' + all.length + ')');
  ok(spent + 100n === INIT, 'ledger adds up: virtual spent + 100 reserved = initial');

  console.log('Real-life kisses owed / given');
  ok((await post('/real-life/give', { password: 'nope' })).s === 401, 'giving a real-life kiss needs the owner password');
  for (let i = 0; i < 100; i++) { const g = await post('/real-life/give', { password: PW }); if (g.s !== 200) { ok(false, 'give #' + i); break; } }
  b = await get('/balance'); ok(b.realLifeOwed === '0' && b.realLifeGiven === '100', '100 given -> owed is 0');
  ok((await post('/real-life/give', { password: PW })).s === 409, 'owed can never go below zero');
  ok((await get('/balance')).balance === '0', 'real-life count never touches the virtual balance');

  console.log('Admin + safety');
  const H = await adminLogin();
  ok((await post('/letter', { title: 'x', content: 'y' }, { Cookie: cookie })).s === 401, 'letter edit needs admin');
  ok((await post('/letter', { title: 'Hi', content: 'Merry <b>text</b>' }, H)).s === 200, 'admin edits the letter');
  ok((await post('/admin/settings', { costs: { hug: '5' } }, H)).s === 409, 'redeemed activity cost is locked');
  ok((await post('/admin/reset', { password: PW, confirm: 'no' }, H)).s === 403, 'reset needs the confirm word');
  await stop(); await start(DB1); await unlock();
  ok((await get('/balance')).balance === '0' && (await get('/balance')).reserved === '100', 'balance + reserved survive a restart');
  ok((await get('/letter')).title === 'Hi', 'letter survives a restart');
  const H1 = await adminLogin();
  ok((await post('/admin/reset', { password: PW, confirm: 'RESET' }, H1)).j.summary.balance === '1000000000000000000000', 'protected reset restores the balance');

  console.log('Admin economy validation (fresh data)');
  const H2 = await adminLogin();
  let e = await post('/admin/settings', { costs: { hug: '98000000000000000000' } }, H2);
  ok(e.s === 400 && /add up/.test(e.j.message), 'unbalanced costs are rejected: ' + (e.j.message || '').slice(0, 60));
  e = await post('/admin/settings', { costs: { hug: '98000000000000000000', letter: '53000000000000000000' } }, H2);
  ok(e.s === 200 && e.j.economy.ok, 'moving kisses from one activity to another is accepted and still adds up');
  e = await post('/admin/settings', { destinations: [{ id: 'x', name: 'Bad', lat: 0, lng: 0, reward: '1' }] }, H2); ok(e.s === 400, 'bad destination rejected');
  e = await post('/admin/settings', { entrancePassword: '25122026' }, H2); ok(e.s === 200, 'entrance password can be changed');
  cookie = ''; ok((await post('/entrance', { password: '10022026' })).s === 401, 'old date no longer works'); ok((await post('/entrance', { password: '25.12.2026' })).s === 200, 'new date works');
  await stop();

  console.log('Existing database (old 1-kiss economy) is migrated, not reset');
  const DB2 = path.join(tmp, 'legacy.db');
  { // build a database exactly like version 1 would have left it
    const d = new Database(DB2);
    d.exec(`CREATE TABLE kiss_balance (id INTEGER PRIMARY KEY CHECK (id = 1), balance TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE kiss_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, action_id TEXT NOT NULL, action_type TEXT NOT NULL, amount TEXT NOT NULL, balance_before TEXT NOT NULL, balance_after TEXT NOT NULL, description TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE redeemed_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, action_id TEXT NOT NULL UNIQUE, redeemed_at TEXT NOT NULL, transaction_id INTEGER NOT NULL);
    CREATE TABLE reserved_kisses (id INTEGER PRIMARY KEY AUTOINCREMENT, amount TEXT NOT NULL, purpose TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE letters (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    let bal = INIT; const t = new Date().toISOString();
    const spend = (id, type, amt) => { const before = bal; bal -= amt; const i = d.prepare('INSERT INTO kiss_transactions (action_id,action_type,amount,balance_before,balance_after,description,created_at) VALUES (?,?,?,?,?,?,?)').run(id, type, amt.toString(), before.toString(), bal.toString(), 'old', t); d.prepare('INSERT INTO redeemed_actions (action_id,redeemed_at,transaction_id) VALUES (?,?,?)').run(id, t, i.lastInsertRowid); };
    spend('opening', 'opening', 1n); spend('hug', 'hug', 1n); spend('cooking', 'kiss', 1n); spend('missing_you', 'maze', 1000000n); spend('real_life', 'reserve', 100n);
    d.prepare('INSERT INTO reserved_kisses (amount,purpose,created_at) VALUES (?,?,?)').run('100', 'old', t);
    d.prepare('INSERT INTO kiss_balance VALUES (1,?,?)').run(bal.toString(), t);
    d.prepare("INSERT INTO letters VALUES (1,'My old letter','kept me please',?,?)").run(t, t);
    d.prepare("INSERT INTO settings VALUES ('cost:hug','1')").run();
    d.close();
  }
  await start(DB2); cookie = ''; await post('/entrance', { password: '10022026' }).then(async () => { await unlock(); });
  ok((await get('/letter')).content === 'kept me please', 'your existing letter is kept');
  ok((await get('/reserved-kisses')).reserved === '100', 'your existing reserved kisses are kept');
  b = await get('/balance');
  const ledger = (await (async () => { const h = await adminLogin(); return (await req('GET', '/admin/overview', null, h)).j.transactions; })());
  ok(ledger.some((t) => t.actionId.startsWith('adjust:')), 'differences are written as visible "adjustment" transactions');
  ok((await post('/actions/redeem', { actionId: 'hug' })).s === 409, 'already-done activities stay done');
  for (const id of ['goodnight', 'letter', 'talk']) await post('/actions/redeem', { actionId: id });
  for (const d of config.destinations) await post('/actions/redeem', { actionId: 'adventure:' + d.id });
  b = await get('/balance'); ok(b.balance === '0', 'finishing the rest of the old save ends at exactly 0 (' + b.balance + ')');
  await stop();

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} test(s) FAILED` : '\nAll tests passed.');
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await stop(); } catch (_) {} process.exit(1); });
