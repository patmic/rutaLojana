/**
 * Prints the private staff link of each business that takes orders. Run where the orders live:
 *   sudo docker exec webs-app-1 node staff-links.mjs
 * `--new <slug>` throws the old link away and makes another (when someone leaves, for example).
 */
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.PUBLIC_BASE_DOMAIN ?? 'example.com';
const db = new DatabaseSync(join(process.env.DATA_DIR ?? 'data', 'orders.sqlite'));
db.exec('PRAGMA busy_timeout = 3000; CREATE TABLE IF NOT EXISTS staff_keys (tenant TEXT PRIMARY KEY, key TEXT NOT NULL)');
const i = process.argv.indexOf('--new');
if (i > 0) db.prepare('DELETE FROM staff_keys WHERE tenant = ?').run(process.argv[i + 1]);
const dir = new URL('./tenants/', import.meta.url);
const slugs = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).filter((t) => t.catalog.ordering).map((t) => t.slug);
for (const slug of slugs) {
  db.prepare('INSERT OR IGNORE INTO staff_keys (tenant, key) VALUES (?, ?)').run(slug, randomBytes(16).toString('base64url'));
  const { key } = db.prepare('SELECT key FROM staff_keys WHERE tenant = ?').get(slug);
  console.log(`https://${slug}.${base}/${slug}/mesero/${key}/`);
}
db.close();
