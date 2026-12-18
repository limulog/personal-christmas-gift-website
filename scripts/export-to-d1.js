// Turns your existing SQLite database into a SQL file you can import into Cloudflare D1.
//
//   node scripts/export-to-d1.js                       (uses database/limulog.db)
//   node scripts/export-to-d1.js path/to/limulog.db
//
// SAFETY: your original database is NEVER modified. The script
//   1. copies it (with its -wal/-shm files) into backups/limulog-<date>/  (your backup)
//   2. works on a second, temporary copy (upgrading an old-economy copy if needed)
//   3. writes migration-data.sql  (the file you import into D1)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');

const root = path.join(__dirname, '..');
const src = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(root, 'database', 'limulog.db'));
const entranceArg = (process.argv.find((a) => a.startsWith('--entrance=')) || '').split('=')[1];
if (!fs.existsSync(src)) { console.error('Cannot find your database at ' + src + '\nRun this from your project folder, or pass the path to limulog.db.'); process.exit(1); }

// 1. backup (original stays untouched)
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backupDir = path.join(root, 'backups', 'limulog-' + stamp);
fs.mkdirSync(backupDir, { recursive: true });
for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(src + ext)) fs.copyFileSync(src + ext, path.join(backupDir, path.basename(src) + ext));
console.log('Backup saved to: ' + backupDir);

// 2. temporary working copy
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'limulog-export-'));
const work = path.join(tmp, 'work.db');
for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(src + ext)) fs.copyFileSync(src + ext, work + ext);
process.env.DB_PATH = work;
process.env.ENTRANCE_PASSWORD = '';
const store = require('../src/database');          // runs the usual upgrade/migration on the COPY only
const db = store.db;
const config = store.config;

const summary = store.getSummary();
const checkDate = (entranceArg || config.entranceDate).replace(/\D/g, '');
const dateOk = store.verifyEntrance(checkDate);

// 3. build the SQL
const q = (v) => (v === null || v === undefined) ? 'NULL' : (typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
const out = [];
out.push('-- LimuLog data export for Cloudflare D1. Generated ' + new Date().toISOString());
out.push('-- Run ONCE, on an empty database, BEFORE the first deploy. Running it twice fails safely on the next line.');
out.push('CREATE TABLE _limulog_import (id INTEGER PRIMARY KEY CHECK (id = 1));');
out.push('INSERT INTO _limulog_import (id) VALUES (1);');
const dump = (table, cols, where = '') => {
  const rows = db.prepare(`SELECT ${cols.join(', ')} FROM ${table} ${where} ORDER BY ${cols[0]}`).all();
  for (const r of rows) out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(r[c])).join(', ')});`);
  return rows.length;
};
const counts = {
  kiss_transactions: dump('kiss_transactions', ['id', 'action_id', 'action_type', 'amount', 'balance_before', 'balance_after', 'description', 'created_at']),
  redeemed_actions: dump('redeemed_actions', ['id', 'action_id', 'redeemed_at', 'transaction_id']),
  kiss_balance: dump('kiss_balance', ['id', 'balance', 'updated_at']),
  reserved_kisses: dump('reserved_kisses', ['id', 'amount', 'purpose', 'created_at']),
  real_life_given: dump('real_life_given', ['id', 'amount', 'created_at']),
  letters: dump('letters', ['id', 'title', 'content', 'created_at', 'updated_at']),
  // the old scrypt entrance hash is not copied (D1 uses a faster keyed hash); the Worker creates a new one from your ENTRANCE_PASSWORD secret
  settings: dump('settings', ['key', 'value'], "WHERE key != 'entrance_hash'")
};
const sqlPath = path.join(root, 'migration-data.sql');
fs.writeFileSync(sqlPath, out.join('\n') + '\n');
fs.rmSync(tmp, { recursive: true, force: true });

console.log('\nWhat will be imported:');
for (const [k, v] of Object.entries(counts)) console.log('  ' + k.padEnd(18) + v + ' row(s)');
console.log('\nYour data right now:');
console.log('  remaining kisses : ' + summary.balance);
console.log('  activities done  : ' + summary.activitiesDone + ' / 8');
console.log('  real-life kisses : ' + summary.reserved + ' reserved, ' + summary.realLifeGiven + ' given, ' + summary.realLifeOwed + ' owed');
console.log('\nWrote ' + sqlPath + '  (private: it contains your data, do not publish it)');
if (dateOk) console.log('\nEntrance date check: your old password is ' + checkDate + '. When you set the ENTRANCE_PASSWORD secret use that same date (or skip it if it is 10022026).');
else console.log('\nNOTE: your old entrance password is NOT ' + checkDate + '.\nI cannot read it (it is stored hashed), so set the ENTRANCE_PASSWORD secret to your real date, digits only (see DEPLOY-CLOUDFLARE.md).\nYou can also change it any time in /admin.');
