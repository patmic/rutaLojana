/** Shared pieces of the order API: the business menu, JSON replies and a small rate limit. */
import { openTenant } from '../saas/live';
import type { Tenant } from '../../lib/schema';
import type { MenuItem } from './rules.ts';

const MAX_BODY = 20_000;

/** The business as it is now, only when visitors can see it and it has the order module on. */
export function orderingTenant(slug: string | undefined): Tenant | undefined {
  const t = openTenant(slug);
  return t?.catalog.ordering ? t : undefined;
}

export const menuOf = (t: Tenant): MenuItem[] =>
  t.catalog.categories.flatMap((c) => c.items.map((i) => ({ name: i.name, available: i.available, options: i.options })));

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const error = (message: string, status = 400) => json({ error: message }, status);

/** Reads a small JSON body; anything else is rejected. */
export async function readBody(request: Request, max = MAX_BODY): Promise<Record<string, unknown> | undefined> {
  if (!request.headers.get('content-type')?.includes('application/json')) return undefined;
  // Refuse a large body before reading it into memory (the length header can be absent, so check again).
  if (Number(request.headers.get('content-length') ?? 0) > max) return undefined;
  const text = await request.text();
  if (text.length > max) return undefined;
  try {
    const v = JSON.parse(text);
    return typeof v === 'object' && v && !Array.isArray(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Who is calling, for the rate limit. In production only the proxy reaches this server, and it always
 * overwrites X-Real-IP with the visitor's address (deploy/webs.caddy), so it can be trusted.
 */
export const caller = (request: Request, address: string) => request.headers.get('x-real-ip') ?? address;

/** At most `limit` hits per key in `windowMs`, kept in memory (one server process). */
const hits = new Map<string, number[]>();
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}
