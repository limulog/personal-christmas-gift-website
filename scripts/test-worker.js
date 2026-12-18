// Tests the CLOUDFLARE version (Worker + D1) on Cloudflare's local runtime.  Run:  npm run test:worker
// Uses throw-away databases. Optional: LIMULOG_REAL_DB=path/to/limulog.db also tests importing your real data (read-only copy).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const Database = require('better-sqlite3');
const config = require('../config');
const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'limulog-cf-'));
const PORT = 3998, PW = 'ownerpw', base = `http://localhost:${PORT}/api`;
let proc, fails = 0, cookie = '';
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wr = (args, extra = {}) => spawnSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', ...extra });
const req = async (method, p, b, h = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...h }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {}
  return { s: r.status, j, h: r.headers };
};
const post = (p, b, h) => req('POST', p, b || {}, h), get = async (p, h) => (await req('GET', p, null, h)).j;

function newState(name) { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); const r = wr(['d1', 'migrations', 'apply', 'limulog-db', '--local', '--persist-to', d]); if (r.status !== 0) throw new Error('migration failed: ' + r.stdout + r.stderr); return d; }
async function start(state, extraVars = []) {
  const args = ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', state, '--var', 'ADMIN_PASSWORD:' + PW, '--var', 'APP_SECRET:test-secret-123', ...extraVars];
  proc = spawn('npx', args, { cwd: root, stdio: 'ignore', detached: process.platform !== 'win32', shell: process.platform === 'win32' });
  for (let i = 0; i < 120; i++) { try { await fetch(base + '/entrance/status'); return; } catch (_) { await sleep(500); } }
  throw new Error('worker did not start');
}
async function stop() {
  if (!proc) return;
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F']) : process.kill(-proc.pid, 'SIGKILL'); } catch (_) {}
  proc = null; await sleep(800);
}
async function unlock(pw = '10 / 02 / 2026') { const r = await post('/entrance', { password: pw }); if (r.s === 200) cookie = r.h.get('set-cookie').split(';')[0]; return r; }
async function adminLogin() { const r = await post('/admin/login', { password: PW }); return { Cookie: cookie + '; ' + r.h.get('set-cookie').split(';')[0] }; }
function importSql(state, file) { return wr(['d1', 'execute', 'limulog-db', '--local', '--persist-to', state, '--file', file]); }
function exportFrom(dbPath) { const r = spawnSync(process.execPath, [path.join(__dirname, 'export-to-d1.js'), dbPath], { cwd: root, encoding: 'utf8' }); return r; }

(async () => {
  const INIT = BigInt(config.initialBalance);

  console.log('A. Fresh Cloudflare database');
  let sum = BigInt(config.realLifeKisses); Object.values(config.costs).forEach((v) => sum += BigInt(v)); config.destinations.forEach((d) => sum += BigInt(d.reward));
  ok(sum === INIT && INIT === 10n ** 21n, 'eight activity costs add up to exactly 1 followed by 21 zeros');
  const S1 = newState('fresh'); await start(S1);
  ok((await req('GET', '/balance')).s === 401, 'API is locked before the entrance');
  ok((await get('/entrance/status')).unlocked === false, 'status says locked');
  ok((await post('/entrance', { password: '11022026' })).s === 401, 'wrong date rejected');
  ok((await post('/entrance', { password: '2026' })).s === 401, 'short guess rejected');
  const u = await unlock(); ok(u.s === 200 && u.j.welcomeSeen === false, '10/02/2026 (any separators) unlocks');
  ok((await get('/entrance/status')).unlocked === true, 'status says unlocked');
  ok((await req('GET', '/balance', null, { Cookie: 'limulog_entry=999999999999999.abc' })).s === 401, 'a forged entrance cookie is rejected');
  ok(!fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8').includes('10022026'), 'password is not in frontend source');
  await post('/welcome/seen'); ok((await get('/entrance/status')).welcomeSeen === true, 'welcome screen remembered as seen');
  ok((await get('/welcome')).title.includes('Merry Christmas'), 'welcome text served');

  console.log('Balance and one-time redemptions (exact BigInt maths)');
  let b = await get('/balance'); ok(b.balance === '1000000000000000000000', 'starts at 1,000,000,000,000,000,000,000');
  ok(Object.keys(b.costs).length === 7, 'costs object served');
  const rs = await Promise.all(Array.from({ length: 25 }, () => post('/actions/redeem', { actionId: 'hug' })));
  ok(rs.filter((x) => x.s === 200).length === 1, 'rapid clicks: exactly one success out of 25');
  ok(rs.filter((x) => x.s === 409).length === 24, 'the other 24 are rejected cleanly');
  b = await get('/balance'); ok(BigInt(b.balance) === INIT - BigInt(config.costs.hug), 'hug charged exactly its configured cost, once');
  const mix = await Promise.all(['cooking', 'goodnight', 'letter', 'talk', 'cooking', 'goodnight'].map((id) => post('/actions/redeem', { actionId: id })));
  ok(mix.filter((x) => x.s === 200).length === 4 && mix.filter((x) => x.s === 409).length === 2, 'different actions racing at the same moment all land (4 ok, 2 duplicates rejected)');
  ok((await post('/actions/redeem', { actionId: 'hug', amount: '1' })).s === 409, 'client-sent amounts are ignored / no 2nd charge');
  ok((await post('/actions/redeem', { actionId: 'opening' })).s === 400, 'there is no cost for opening the website');
  ok((await post('/actions/redeem', { actionId: 'hack' })).s === 400, 'unknown action rejected');
  ok((await post('/actions/redeem', { actionId: 'missing_you' })).s === 200, 'missing_you redeems');
  ok((await post('/actions/redeem', { actionId: 'missing_you' })).s === 409, 'missing_you rejects a 2nd redemption');
  ok((await get('/letter')).content.length > 10, 'letter readable (no charge)');
  const balBefore = (await get('/balance')).balance; await get('/letter'); ok((await get('/balance')).balance === balBefore, 'reading the letter again costs nothing');
  const list = (await get('/actions')).actions;
  ok(list.filter((a) => a.group === 'adventure').length === 10 && typeof list.find((a) => a.id === 'adventure:paris').dest.lat === 'number', '10 destinations with coordinates');
  const dres = await Promise.all(config.destinations.map((d) => post('/actions/redeem', { actionId: 'adventure:' + d.id })));
  ok(dres.every((x) => x.s === 200), 'all 10 destinations paid at the same moment, each exactly once');
  ok((await post('/actions/redeem', { actionId: 'adventure:paris' })).s === 409, 'a destination cannot be used twice');
  b = await get('/balance'); ok(b.balance === '100' && b.activitiesDone === 7, 'all but real-life done: exactly 100 kisses remain');
  const rr = await Promise.all([post('/reserved-kisses'), post('/reserved-kisses'), post('/reserved-kisses')]);
  ok(rr.filter((x) => x.s === 200).length === 1 && (await get('/balance')).balance === '0', 'real-life reserve once only -> balance is exactly 0');
  b = await get('/balance'); ok(b.activitiesDone === 8 && b.reserved === '100' && b.realLifeOwed === '100', 'ALL EIGHT done, 100 reserved separately');
  const tx = await get('/transactions'); ok(tx.transactions.length === 17, 'every redemption recorded (17)');
  const H0 = await adminLogin(); const all = (await req('GET', '/admin/overview', null, H0)).j.transactions;
  let spent = 0n; all.forEach((t) => { if (t.type !== 'reserve') spent += BigInt(t.amount); });
  ok(all.length === 17 && spent + 100n === INIT, 'ledger adds up: virtual spent + 100 reserved = initial');
  let chain = true; [...all].sort((a, c) => a.id - c.id).forEach((t) => { if (BigInt(t.balanceBefore) - BigInt(t.amount) !== BigInt(t.balanceAfter)) chain = false; });
  ok(chain, 'every transaction: before - amount = after');

  console.log('Real-life kisses owed / given');
  ok((await post('/real-life/give', { password: 'nope' })).s === 401, 'giving a real-life kiss needs the owner password');
  const gv = await Promise.all(Array.from({ length: 120 }, () => post('/real-life/give', { password: PW })));
  ok(gv.filter((x) => x.s === 200).length === 100, '120 simultaneous gives -> exactly 100 succeed');
  b = await get('/balance'); ok(b.realLifeOwed === '0' && b.realLifeGiven === '100', 'owed is exactly 0, never negative');
  ok((await post('/real-life/give', { password: PW })).s === 409, 'one more is refused');
  ok((await get('/balance')).balance === '0', 'real-life count never touches the virtual balance');

  console.log('Admin + safety');
  const H = await adminLogin();
  ok((await post('/letter', { title: 'x', content: 'y' }, { Cookie: cookie })).s === 401, 'letter edit needs admin');
  ok((await req('GET', '/admin/overview', null, { Cookie: cookie + '; limulog_admin=1.abc' })).s === 401, 'a forged admin cookie is rejected');
  ok((await post('/letter', { title: 'Hi', content: 'Merry <b>text</b>' }, H)).s === 200, 'admin edits the letter');
  ok((await post('/admin/settings', { costs: { hug: '5' } }, H)).s === 409, 'redeemed activity cost is locked');
  ok((await post('/admin/reset', { password: PW, confirm: 'no' }, H)).s === 403, 'reset needs the confirm word');
  await stop(); await start(S1); await unlock();
  b = await get('/balance'); ok(b.balance === '0' && b.reserved === '100' && b.activitiesDone === 8, 'balance, reserved and progress survive a restart');
  ok((await get('/letter')).title === 'Hi', 'letter survives a restart');
  const H1 = await adminLogin();
  ok((await post('/admin/reset', { password: PW, confirm: 'RESET' }, H1)).j.summary.balance === '1000000000000000000000', 'protected reset restores the balance');
  ok((await get('/actions')).actions.every((a) => !a.redeemed), 'reset cleared all redemptions');
  const H2 = await adminLogin();
  let e = await post('/admin/settings', { costs: { hug: '98000000000000000000' } }, H2);
  ok(e.s === 400 && /add up/.test(e.j.message), 'unbalanced costs are rejected');
  e = await post('/admin/settings', { costs: { hug: '98000000000000000000', letter: '53000000000000000000' } }, H2);
  ok(e.s === 200 && e.j.economy.ok, 'moving kisses between activities is accepted and still adds up exactly');
  ok((await post('/admin/settings', { destinations: [{ id: 'x', name: 'Bad', lat: 0, lng: 0, reward: '1' }] }, H2)).s === 400, 'bad destination rejected');
  ok((await post('/admin/settings', { entrancePassword: '25122026' }, H2)).s === 200, 'entrance password can be changed');
  cookie = ''; ok((await post('/entrance', { password: '10022026' })).s === 401, 'old date no longer works'); ok((await post('/entrance', { password: '25.12.2026' })).s === 200, 'new date works');
  const bad = []; for (let i = 0; i < 6; i++) bad.push((await post('/admin/login', { password: 'wrong' + i })).s);
  ok(bad.slice(0, 5).every((x) => x === 401) && bad[5] === 429, 'brute force is throttled (5 wrong tries, then 429)');
  ok((await post('/admin/login', { password: PW })).s === 429, 'even the right password is refused during the lock');
  await stop();

  console.log('B. Importing a copy of an existing database (the new economy)');
  const SRC = process.env.LIMULOG_REAL_DB;
  if (!SRC || !fs.existsSync(SRC)) console.log('  (skipped: set LIMULOG_REAL_DB to test with your real database copy)');
  else {
    const copy = path.join(tmp, 'real'); fs.mkdirSync(copy); for (const x of ['', '-wal', '-shm']) if (fs.existsSync(SRC + x)) fs.copyFileSync(SRC + x, path.join(copy, 'limulog.db' + x));
    const md5 = () => require('crypto').createHash('md5').update(fs.readFileSync(path.join(copy, 'limulog.db'))).digest('hex'); const before = md5();
    const ex = exportFrom(path.join(copy, 'limulog.db')); ok(ex.status === 0, 'exporter succeeds');
    ok(md5() === before, 'the original database file is not modified');
    ok(fs.readdirSync(path.join(root, 'backups')).length > 0, 'a backup copy was written');
    const S2 = newState('import'); const sql = path.join(root, 'migration-data.sql');
    const imp = importSql(S2, sql); ok(imp.status === 0, 'SQL imports into D1');
    const again = importSql(S2, sql); ok(again.status !== 0, 'importing a second time is refused (cannot overwrite)');
    await start(S2); cookie = ''; ok((await unlock('10022026')).s === 200, 'the entrance date works after the import');
    const src = new Database(path.join(copy, 'limulog.db'), { readonly: true, fileMustExist: true });
    const H3 = await adminLogin(); const ov = (await req('GET', '/admin/overview', null, H3)).j;
    const srcTx = src.prepare('SELECT * FROM kiss_transactions ORDER BY id').all();
    ok(ov.transactions.length === srcTx.length, 'same number of transactions: ' + srcTx.length);
    const mapped = [...ov.transactions].sort((a, c) => a.id - c.id);
    ok(srcTx.every((t, i) => mapped[i].id === t.id && mapped[i].actionId === t.action_id && mapped[i].amount === t.amount && mapped[i].balanceBefore === t.balance_before && mapped[i].balanceAfter === t.balance_after && mapped[i].createdAt === t.created_at), 'every transaction identical (ids, amounts, balances, timestamps)');
    const sb = await get('/balance'); const srcBal = src.prepare('SELECT balance FROM kiss_balance').get().balance;
    ok(sb.balance === srcBal, 'balance identical: ' + srcBal);
    ok(sb.reserved === src.prepare('SELECT SUM(CAST(amount AS INTEGER)) s FROM reserved_kisses').get().s.toString(), 'reserved kisses identical: ' + sb.reserved);
    const srcRed = src.prepare('SELECT COUNT(*) c FROM redeemed_actions').get().c;
    ok((await get('/actions')).actions.filter((a) => a.redeemed).length === srcRed, 'same redeemed activities: ' + srcRed);
    ok((await get('/letter')).title === src.prepare('SELECT title FROM letters').get().title && (await get('/letter')).content === src.prepare('SELECT content FROM letters').get().content, 'letter identical');
    ok((await get('/entrance/status')).welcomeSeen === (src.prepare("SELECT value FROM settings WHERE key='welcome_seen'").get() || {}).value === '1' || (await get('/entrance/status')).welcomeSeen === true, 'welcome flag carried over');
    if (srcBal === '0') {
      const all17 = await Promise.all((await get('/actions')).actions.map((a) => post('/actions/redeem', { actionId: a.id })));
      ok(all17.every((x) => x.s === 409) && (await get('/balance')).balance === '0', 'nothing can be redeemed again; balance stays 0');
    }
    ok((await post('/real-life/give', { password: PW })).s === 200 || sb.realLifeOwed === '0', 'real-life kisses can be given after the import');
    src.close(); await stop();
    fs.rmSync(path.join(root, 'backups'), { recursive: true, force: true }); fs.rmSync(sql, { force: true });
  }

  console.log('C. Importing an OLD-economy database (the first version with 1-kiss costs)');
  const legacy = path.join(tmp, 'legacy'); fs.mkdirSync(legacy);
  { const d = new Database(path.join(legacy, 'limulog.db'));
    d.exec(`CREATE TABLE kiss_balance (id INTEGER PRIMARY KEY CHECK (id = 1), balance TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE kiss_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, action_id TEXT NOT NULL, action_type TEXT NOT NULL, amount TEXT NOT NULL, balance_before TEXT NOT NULL, balance_after TEXT NOT NULL, description TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE redeemed_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, action_id TEXT NOT NULL UNIQUE, redeemed_at TEXT NOT NULL, transaction_id INTEGER NOT NULL);
    CREATE TABLE reserved_kisses (id INTEGER PRIMARY KEY AUTOINCREMENT, amount TEXT NOT NULL, purpose TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE letters (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    let bal = INIT; const t = new Date().toISOString();
    const spend = (id, type, amt) => { const bf = bal; bal -= amt; const i = d.prepare('INSERT INTO kiss_transactions (action_id,action_type,amount,balance_before,balance_after,description,created_at) VALUES (?,?,?,?,?,?,?)').run(id, type, amt.toString(), bf.toString(), bal.toString(), 'old', t); d.prepare('INSERT INTO redeemed_actions (action_id,redeemed_at,transaction_id) VALUES (?,?,?)').run(id, t, i.lastInsertRowid); };
    spend('opening', 'opening', 1n); spend('hug', 'hug', 1n); spend('cooking', 'kiss', 1n); spend('missing_you', 'maze', 1000000n); spend('real_life', 'reserve', 100n);
    d.prepare('INSERT INTO reserved_kisses (amount,purpose,created_at) VALUES (?,?,?)').run('100', 'old', t); d.prepare('INSERT INTO kiss_balance VALUES (1,?,?)').run(bal.toString(), t);
    d.prepare("INSERT INTO letters VALUES (1,'My old letter','kept me please',?,?)").run(t, t); d.prepare("INSERT INTO settings VALUES ('cost:hug','1')").run(); d.close(); }
  ok(exportFrom(path.join(legacy, 'limulog.db')).status === 0, 'exporter upgrades a copy of the old database');
  const S3 = newState('legacy'); ok(importSql(S3, path.join(root, 'migration-data.sql')).status === 0, 'upgraded data imports');
  await start(S3); cookie = ''; await unlock('10022026');
  ok((await get('/letter')).content === 'kept me please', 'old letter kept');
  ok((await get('/reserved-kisses')).reserved === '100', 'old reserved kisses kept');
  const HL = await adminLogin(); ok((await req('GET', '/admin/overview', null, HL)).j.transactions.some((t) => t.actionId.startsWith('adjust:')), 'differences written as visible adjustment transactions');
  ok((await post('/actions/redeem', { actionId: 'hug' })).s === 409, 'already-done activities stay done');
  for (const id of ['goodnight', 'letter', 'talk']) await post('/actions/redeem', { actionId: id });
  for (const d of config.destinations) await post('/actions/redeem', { actionId: 'adventure:' + d.id });
  ok((await get('/balance')).balance === '0', 'finishing the rest of the old save ends at exactly 0');
  await stop(); fs.rmSync(path.join(root, 'backups'), { recursive: true, force: true }); fs.rmSync(path.join(root, 'migration-data.sql'), { force: true });

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} test(s) FAILED` : '\nAll Cloudflare tests passed.');
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await stop(); } catch (_) {} process.exit(1); });
