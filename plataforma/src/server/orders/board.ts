/**
 * What the staff page needs from the orders: a short code to name each one, which is due first, and
 * how much of each dish is still to be made. A visual aid: it never changes an order by itself.
 */
import { randomInt } from 'node:crypto';
import type { Line, Order } from './rules.ts';

/** No vowels (no accidental words) and no 0 or 1, which get mistaken for letters. */
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
const CODE_LENGTH = 4;
/** Ecuador mainland, no daylight saving. */
const UTC_OFFSET_MS = -5 * 3600_000;
const DAY_MS = 24 * 3600_000;

export const makeCode = () => Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Accepts "k7-p4", "#K7P4", "k7 p4"; undefined when it cannot be a code. */
export function parseCode(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 20) return undefined;
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : undefined;
}

/** When the order is wanted: the asked clock time in Loja (the next one after ordering), or right away. */
export function dueAt(order: Order): number {
  const time = order.delivery?.time;
  if (!time) return order.createdAt;
  const [h, m] = time.split(':').map(Number);
  const localMidnight = Math.floor((order.createdAt + UTC_OFFSET_MS) / DAY_MS) * DAY_MS - UTC_OFFSET_MS;
  const due = localMidnight + (h * 60 + m) * 60_000;
  // A few minutes in the past is someone asking for "now"; much earlier means tomorrow.
  return due < order.createdAt - 3600_000 ? due + DAY_MS : due;
}

const closedAt = (o: Order) => o.events.at(-1)!.at;

export function queues(orders: Order[]) {
  const byDue = (a: Order, b: Order) => dueAt(a) - dueAt(b);
  return {
    nuevos: orders.filter((o) => !o.status).sort(byDue),
    listos: orders.filter((o) => o.status === 'listo').sort(byDue),
    cerrados: orders.filter((o) => o.status === 'entregado' || o.status === 'cancelado').sort((a, b) => closedAt(b) - closedAt(a)),
  };
}

/** Equal dishes of every order not ready yet, added up; the same dish with other options stays apart. */
export function toPrepare(orders: Order[]): Line[] {
  const sum = new Map<string, Line>();
  for (const o of orders) {
    if (o.status) continue;
    for (const l of o.rounds.flatMap((r) => r.lines)) {
      const key = `${l.name}|${l.choice}`;
      const line = sum.get(key);
      if (line) line.qty += l.qty; else sum.set(key, { ...l });
    }
  }
  return [...sum.values()].sort((a, b) => b.qty - a.qty);
}
