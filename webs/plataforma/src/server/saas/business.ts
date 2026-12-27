/** The commercial side of each business: status, plan, and the payments recorded by hand. */
import { atomic, db } from './db.ts';
import type { Result } from './accounts.ts';
import type { Tenant } from '../../lib/schema';
import { SAMPLE_MODEL } from '../../lib/sample.ts';

export const STATUSES = ['demo', 'activo', 'suspendido'] as const;
export const PLANS = ['basico', 'visual', 'premium'] as const;
export type Status = (typeof STATUSES)[number];
export type Plan = (typeof PLANS)[number];

export interface Business {
  tenant: string;
  status: Status;
  plan: Plan;
  monthlyCents: number;
  paidUntil: string | null; // last day covered, "2027-01-24"
  demoUntil: string | null; // last day the demo is shown; null = no limit
  notes: string;
}
export interface Payment { id: number; tenant: string; paidOn: string; cents: number; months: number; note: string; author: string }

const DEFAULT_MONTHLY = 3000;

/** Today's date in Loja (UTC-5, no daylight saving). */
export const today = (now = Date.now()) => new Date(now - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** True for a real calendar date written as 2027-01-31. */
export const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

/** The same day some months later; a month without that day ends on its last one (31 Jan + 1 = 28 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

export type Standing = 'sin-pagos' | 'al-dia' | 'por-vencer' | 'vencido';
export function standing(b: Business, day = today()): Standing {
  if (!b.paidUntil) return 'sin-pagos';
  if (b.paidUntil < day) return 'vencido';
  const week = new Date(Date.parse(`${day}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  return b.paidUntil <= week ? 'por-vencer' : 'al-dia';
}

/** What a visitor gets: the page, or the notice that it is paused or that the demo ended. */
export const visibility = (b: Business, day = today()): 'visible' | 'pausa' | 'vencida' =>
  b.status === 'suspendido' ? 'pausa' : b.status === 'demo' && b.demoUntil && b.demoUntil < day ? 'vencida' : 'visible';

/** What a business can have and upload: a demo everything, an active one what its plan includes. */
export const includes = (b: Business, what: 'modelo' | 'recorrido') =>
  b.status !== 'activo' || b.plan === 'premium' || (what === 'modelo' && b.plan === 'visual');

const isSampleModel = (src: string | undefined) => !src || src === SAMPLE_MODEL;
const isStockScene = (src: string) => src.startsWith('/tours/');

/**
 * A demo shows everything, to sell it. An active business shows what its plan includes, and only its own:
 * the sample model and the stock panoramas are for selling, not for its customers.
 */
export function applyPlan(t: Tenant, b: Business): Tenant {
  const shown: Tenant = { ...t, status: b.status };
  // The 3D block of the home page shows a dish of the owner as soon as there is one.
  const scanned = t.catalog.categories.flatMap((c) => c.items).filter((i) => !isSampleModel(i.model3d));
  const star = scanned.find((i) => i.featured) ?? scanned[0];
  if (t.model3d && star) shown.model3d = { title: star.name, text: star.description ?? t.model3d.text, src: star.model3d };
  if (b.status === 'demo') return shown;
  if (!includes(b, 'modelo') || isSampleModel(shown.model3d?.src)) shown.model3d = undefined;
  const scenes = (t.tour?.scenes ?? []).filter((s) => !isStockScene(s.src));
  shown.tour = includes(b, 'recorrido') && t.tour && scenes.length ? { ...t.tour, scenes } : undefined;
  return shown;
}

type Row = { tenant: string; status: Status; plan: Plan; monthly_cents: number; paid_until: string | null; demo_until: string | null; notes: string };

export function getBusiness(tenant: string, seedStatus: Status = 'demo'): Business {
  const r = db().prepare('SELECT * FROM businesses WHERE tenant = ?').get(tenant) as Row | undefined;
  return r
    ? { tenant, status: r.status, plan: r.plan, monthlyCents: r.monthly_cents, paidUntil: r.paid_until, demoUntil: r.demo_until, notes: r.notes }
    : { tenant, status: seedStatus, plan: 'basico', monthlyCents: DEFAULT_MONTHLY, paidUntil: null, demoUntil: null, notes: '' };
}

function write(b: Business): void {
  db().prepare(`INSERT INTO businesses (tenant, status, plan, monthly_cents, paid_until, demo_until, notes) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (tenant) DO UPDATE SET status = excluded.status, plan = excluded.plan, monthly_cents = excluded.monthly_cents,
      paid_until = excluded.paid_until, demo_until = excluded.demo_until, notes = excluded.notes`)
    .run(b.tenant, b.status, b.plan, b.monthlyCents, b.paidUntil, b.demoUntil, b.notes);
}

/** Dollars as typed ("30", "30,50") to cents; undefined when it is not an amount. */
export function parseCents(v: unknown): number | undefined {
  const s = String(v ?? '').trim().replace(',', '.');
  return /^\d{1,5}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : undefined;
}

/** Changes what the console form holds; the paid-until date only moves with payments. */
export function updateBusiness(tenant: string, seedStatus: Status, input: Record<string, unknown>): Result<Business> {
  const monthlyCents = parseCents(input.monthly);
  const demoUntil = input.demoUntil === '' || input.demoUntil == null ? null : input.demoUntil;
  if (!STATUSES.includes(input.status as Status)) return { ok: false, error: 'Elige un estado.' };
  if (!PLANS.includes(input.plan as Plan)) return { ok: false, error: 'Elige un plan.' };
  if (monthlyCents === undefined) return { ok: false, error: 'Escribe la mensualidad en dólares, por ejemplo 30.' };
  if (demoUntil !== null && !isDate(demoUntil)) return { ok: false, error: 'La fecha de la demo no es válida.' };
  if (typeof input.notes !== 'string' || input.notes.length > 2000) return { ok: false, error: 'Las notas pueden tener hasta 2000 caracteres.' };
  return atomic(() => {
    const next: Business = { ...getBusiness(tenant, seedStatus), status: input.status as Status, plan: input.plan as Plan, monthlyCents, demoUntil, notes: input.notes as string };
    write(next);
    return { ok: true, value: next };
  });
}

const PAYMENT = 'id, tenant, paid_on AS paidOn, cents, months, note, author';
export const listPayments = (tenant?: string): Payment[] =>
  (tenant
    ? db().prepare(`SELECT ${PAYMENT} FROM payments WHERE tenant = ? ORDER BY id DESC`).all(tenant)
    : db().prepare(`SELECT ${PAYMENT} FROM payments ORDER BY id DESC`).all()) as unknown as Payment[];

/** months 0 = a one-time charge (setup): it is recorded but does not extend the subscription. */
export function recordPayment(tenant: string, seedStatus: Status, input: Record<string, unknown>, author: string): Result<Business> {
  const cents = parseCents(input.amount);
  const months = Number(input.months);
  if (!cents) return { ok: false, error: 'Escribe el valor cobrado, por ejemplo 30.' };
  if (!Number.isInteger(months) || months < 0 || months > 24) return { ok: false, error: 'Los meses van de 0 a 24.' };
  if (!isDate(input.paidOn) || input.paidOn > today()) return { ok: false, error: 'Revisa la fecha del cobro: no puede ser futura.' };
  const paidOn = input.paidOn;
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 200) : '';
  return atomic(() => {
    const b = getBusiness(tenant, seedStatus);
    db().prepare('INSERT INTO payments (tenant, paid_on, cents, months, note, previous_until, author) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(tenant, paidOn, cents, months, note, b.paidUntil, author);
    // Paying early adds to what is left; paying late starts again from the day of the payment.
    if (months) b.paidUntil = addMonths(b.paidUntil && b.paidUntil > paidOn ? b.paidUntil : paidOn, months);
    write(b);
    return { ok: true, value: b };
  });
}

/** Takes back the last payment of a business (a typing mistake) and the months it had added. */
export function voidLastPayment(tenant: string, seedStatus: Status, id: number): Result<Business> {
  return atomic(() => {
    const last = db().prepare('SELECT id, previous_until FROM payments WHERE tenant = ? ORDER BY id DESC LIMIT 1').get(tenant) as { id: number; previous_until: string | null } | undefined;
    if (last?.id !== id) return { ok: false, error: 'Solo se puede anular el último cobro.' };
    const b = { ...getBusiness(tenant, seedStatus), paidUntil: last.previous_until };
    db().prepare('DELETE FROM payments WHERE id = ?').run(id);
    write(b);
    return { ok: true, value: b };
  });
}
