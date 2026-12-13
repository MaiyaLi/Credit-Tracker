import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

function migrateAccountsTableIfNeeded(db: Database.Database): void {
  const columns = db
    .prepare('PRAGMA table_info(accounts)')
    .all() as Array<{ name: string }>;

  const hasProvider = columns.some((c) => c.name === 'provider');
  if (hasProvider) return;

  db.pragma('foreign_keys = OFF');
  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE accounts_new (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'google_flow',
        reset_period TEXT NOT NULL DEFAULT 'daily',
        display_name TEXT,
        profile_name TEXT NOT NULL,
        connection_status TEXT NOT NULL DEFAULT 'disconnected',
        monitoring_status TEXT NOT NULL DEFAULT 'uninitialized',
        next_reset_at TEXT,
        last_seen_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(email, provider)
      );

      INSERT INTO accounts_new (
        id, email, provider, reset_period, display_name, profile_name,
        connection_status, monitoring_status, next_reset_at, last_seen_at,
        created_at, updated_at
      )
      SELECT
        id, email, 'google_flow', 'daily', display_name, profile_name,
        connection_status, monitoring_status, next_reset_at, last_seen_at,
        created_at, updated_at
      FROM accounts;

      DROP TABLE accounts;
      ALTER TABLE accounts_new RENAME TO accounts;
    `);
  });
  migrate();
  db.pragma('foreign_keys = ON');
}

export function initDatabase(dbPath: string): Database.Database {
  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? ':memory:' : path.resolve(dbPath);
  if (!isMemory) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'google_flow',
      reset_period TEXT NOT NULL DEFAULT 'daily',
      display_name TEXT,
      profile_name TEXT NOT NULL,
      connection_status TEXT NOT NULL DEFAULT 'disconnected',
      monitoring_status TEXT NOT NULL DEFAULT 'uninitialized',
      next_reset_at TEXT,
      last_seen_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(email, provider)
    );
  `);

  migrateAccountsTableIfNeeded(db);

  db.exec(`
    CREATE TABLE IF NOT EXISTS extension_installations (
      installation_id TEXT PRIMARY KEY,
      account_id TEXT,
      profile_label TEXT NOT NULL,
      detected_email TEXT,
      flow_tab_open INTEGER NOT NULL DEFAULT 0,
      flow_tab_active INTEGER NOT NULL DEFAULT 0,
      flow_url TEXT,
      extension_state TEXT NOT NULL DEFAULT 'disconnected',
      last_heartbeat_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_extension_installations_account
      ON extension_installations (account_id, last_heartbeat_at DESC);

    CREATE TABLE IF NOT EXISTS credit_balances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      remaining_credits INTEGER,
      daily_limit INTEGER,
      observed_at TEXT NOT NULL,
      source TEXT NOT NULL,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_credit_balances_account_observed
      ON credit_balances (account_id, observed_at DESC);

    CREATE TABLE IF NOT EXISTS usage_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      credits_delta INTEGER NOT NULL,
      observed_at TEXT NOT NULL,
      note TEXT,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reset_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      observed_reset_at TEXT NOT NULL,
      previous_credits INTEGER,
      reset_credits INTEGER,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );
  `);

  return db;
}
