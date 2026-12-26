/**
 * Order sheets in SQLite (Node's built-in node:sqlite, no extra dependency). One row per order,
 * the sheet itself as JSON. Calls are synchronous, so a read-change-write in one request never
 * interleaves with another request in this process.
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { makeCode } from './board.ts';
import type { Order } from './rules.ts';

/** Sheets are kept this long after they lock, then deleted. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

let db: DatabaseSync | undefined;

function open(): DatabaseSync {
  if (db) return db;
  const dir = process.env.DATA_DIR ?? join(process.cwd(), 'data');
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(join(dir, 'orders.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      tenant TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_expires ON orders (expires_at);
    CREATE TABLE IF NOT EXISTS staff_keys (tenant TEXT PRIMARY KEY, key TEXT NOT NULL);
  `);
  return db;
}

/** 128 random bits, URL-safe: the link is the only key to the sheet, so it must not be guessable. */
export const newOrderId = () => randomBytes(16).toString('base64url');

export function insertOrder(order: Order): void {
  // Old sheets go away as new ones arrive, so the promised 30 days hold without a scheduled job.
  open().prepare('DELETE FROM orders WHERE expires_at < ?').run(Date.now() - KEEP_MS);
  open().prepare('INSERT INTO orders (id, tenant, expires_at, data) VALUES (?, ?, ?, ?)')
    .run(order.id, order.tenant, order.expiresAt, JSON.stringify(order));
}

/** Reads a sheet only inside its own business: an id from another business is "not found". */
export function findOrder(tenant: string, id: string): Order | undefined {
  const row = open().prepare('SELECT data FROM orders WHERE id = ? AND tenant = ?').get(id, tenant) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Order) : undefined;
}

export function saveOrder(order: Order): void {
  open().prepare('UPDATE orders SET data = ?, expires_at = ? WHERE id = ? AND tenant = ?')
    .run(JSON.stringify(order), order.expiresAt, order.id, order.tenant);
}

/** The open order with that code; closed ones no longer answer, so codes can be used again. */
export function findByCode(tenant: string, code: string): Order | undefined {
  const row = open().prepare("SELECT data FROM orders WHERE tenant = ? AND expires_at > ? AND json_extract(data, '$.code') = ?")
    .get(tenant, Date.now(), code) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Order) : undefined;
}

/** A code no other open order of the business is using. */
export function newOrderCode(tenant: string): string {
  let code = makeCode();
  while (findByCode(tenant, code)) code = makeCode();
  return code;
}

export function openOrders(tenant: string): Order[] {
  const rows = open().prepare('SELECT data FROM orders WHERE tenant = ? AND expires_at > ?').all(tenant, Date.now()) as { data: string }[];
  return rows.map((r) => JSON.parse(r.data) as Order);
}

/** The secret part of a business's staff link, made once. Deleting its row makes a new link. */
export function staffKey(tenant: string): string {
  const read = () => (open().prepare('SELECT key FROM staff_keys WHERE tenant = ?').get(tenant) as { key: string } | undefined)?.key;
  const existing = read();
  if (existing) return existing;
  open().prepare('INSERT OR IGNORE INTO staff_keys (tenant, key) VALUES (?, ?)').run(tenant, newOrderId());
  return read()!;
}

export function isStaffKey(tenant: string, key: string | undefined): boolean {
  const right = Buffer.from(staffKey(tenant));
  const given = Buffer.from(key ?? '');
  return given.length === right.length && timingSafeEqual(given, right);
}

/** Closes the database (tests, and a clean server shutdown). */
export function closeStore(): void {
  db?.close();
  db = undefined;
}
