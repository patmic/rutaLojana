/** Every saved version of what an owner edits. The newest one is live; undoing saves an older one again. */
import { atomic, db } from './db.ts';
import type { Content } from './content.ts';

export interface Revision { id: number; at: number; author: string; summary: string }
const KEEP = 200;

/** The live version. Without one, the page is still as delivered and its number is 0. */
export function latest(tenant: string): { id: number; content: Content } | undefined {
  const r = db().prepare('SELECT id, data FROM revisions WHERE tenant = ? ORDER BY id DESC LIMIT 1').get(tenant) as { id: number; data: string } | undefined;
  return r && { id: r.id, content: JSON.parse(r.data) as Content };
}

export function findRevision(tenant: string, id: number): (Revision & { content: Content }) | undefined {
  const r = db().prepare('SELECT id, at, author, summary, data FROM revisions WHERE tenant = ? AND id = ?').get(tenant, id) as (Revision & { data: string }) | undefined;
  return r && { id: r.id, at: r.at, author: r.author, summary: r.summary, content: JSON.parse(r.data) as Content };
}

export const history = (tenant: string, limit = 50): Revision[] =>
  db().prepare('SELECT id, at, author, summary FROM revisions WHERE tenant = ? ORDER BY id DESC LIMIT ?').all(tenant, limit) as unknown as Revision[];

/**
 * Saves a version made from version `base`. undefined when someone saved in between: writing anyway
 * would silently erase their change. The first save also keeps the page as it was delivered.
 */
export function saveRevision(tenant: string, base: number, content: Content, by: { author: string; summary: string }, original: Content, now = Date.now()): number | undefined {
  return atomic(() => {
    if ((latest(tenant)?.id ?? 0) !== base) return undefined;
    const add = db().prepare('INSERT INTO revisions (tenant, at, author, summary, data) VALUES (?, ?, ?, ?, ?)');
    if (base === 0) add.run(tenant, now, 'Webs', 'Versión original', JSON.stringify(original));
    const id = Number(add.run(tenant, now, by.author, by.summary, JSON.stringify(content)).lastInsertRowid);
    db().prepare('DELETE FROM revisions WHERE tenant = ? AND id NOT IN (SELECT id FROM revisions WHERE tenant = ? ORDER BY id DESC LIMIT ?)').run(tenant, tenant, KEEP);
    return id;
  });
}
