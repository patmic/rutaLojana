/** Database of the SaaS side (accounts, businesses, what owners edit), apart from the order sheets. */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const dataDir = () => process.env.DATA_DIR ?? join(process.cwd(), 'data');

let current: DatabaseSync | undefined;

export function db(): DatabaseSync {
  if (current) return current;
  mkdirSync(dataDir(), { recursive: true });
  const opened = new DatabaseSync(join(dataDir(), 'saas.sqlite'));
  opened.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('agencia', 'dueno')),
      tenant TEXT,
      password TEXT,
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      CHECK ((role = 'dueno') = (tenant IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS access_links (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS businesses (
      tenant TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      plan TEXT NOT NULL,
      monthly_cents INTEGER NOT NULL,
      paid_until TEXT,
      demo_until TEXT,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY,
      tenant TEXT NOT NULL,
      paid_on TEXT NOT NULL,
      cents INTEGER NOT NULL,
      months INTEGER NOT NULL,
      note TEXT NOT NULL,
      previous_until TEXT,
      author TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS payments_tenant ON payments (tenant, id);
    CREATE TABLE IF NOT EXISTS revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant TEXT NOT NULL,
      at INTEGER NOT NULL,
      author TEXT NOT NULL,
      summary TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS revisions_tenant ON revisions (tenant, id);
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      tenant TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS media_tenant ON media (tenant);
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      tenant TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('modelo', 'recorrido')),
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS files_tenant ON files (tenant);
  `);
  return (current = opened);
}

/** Runs a read-then-write as one step, also against another process (the account script). */
export function atomic<T>(work: () => T): T {
  db().exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    db().exec('COMMIT');
    return value;
  } catch (e) {
    db().exec('ROLLBACK');
    throw e;
  }
}

/** Closes the database (tests, scripts). */
export function closeDb(): void {
  current?.close();
  current = undefined;
}
