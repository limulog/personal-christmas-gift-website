-- LimuLog D1 schema.
-- Identical tables/columns to the original SQLite database (so existing data imports 1:1), plus two ADDITIVE pieces:
--   1) UNIQUE index on kiss_transactions.balance_before
--      D1 has no interactive transactions. Every kiss spent lowers the balance, so no two transactions can ever
--      start from the same balance. If two requests race, the database itself rejects the second one and rolls it back.
--   2) rate_limits table, because Workers cannot keep attempt counters in memory.
CREATE TABLE IF NOT EXISTS kiss_balance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  balance TEXT NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS ux_tx_balance_before ON kiss_transactions (balance_before);
CREATE TABLE IF NOT EXISTS redeemed_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_id TEXT NOT NULL UNIQUE,
  redeemed_at TEXT NOT NULL,
  transaction_id INTEGER NOT NULL REFERENCES kiss_transactions(id)
);
CREATE TABLE IF NOT EXISTS reserved_kisses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  amount TEXT NOT NULL,
  purpose TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS real_life_given (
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
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT NOT NULL,
  ip TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  until_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, ip)
);
