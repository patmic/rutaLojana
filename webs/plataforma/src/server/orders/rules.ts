/**
 * Order sheet rules, with no server or database: what a valid order is, how parts are added,
 * the three whole-order states and when the sheet locks. Messages are shown to visitors.
 */

export const ORDER_STATES = ['listo', 'entregado', 'cancelado'] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/** The sheet stops accepting changes this long after it was created. */
export const ORDER_TTL_MS = 12 * 60 * 60 * 1000;

const MAX_LINES = 30;
const MAX_QTY = 20;
const MAX_NAME = 40;
const MAX_NOTE = 200;
const MAX_ADDRESS = 160;

export interface MenuItem {
  name: string;
  available: boolean;
  options: { label: string; choices: string[] }[];
}

/** What the browser sends: the item, one choice per option of the item (in order), and how many. */
export interface LineInput { name: string; choices: string[]; qty: number }
export interface Line { name: string; choice: string; qty: number }
export interface Round { n: number; at: number; lines: Line[] }
export interface OrderEvent { at: number; kind: 'creado' | 'agregado' | OrderState; detail?: string }

export const DELIVERY_MODES = ['retirar', 'servirse', 'domicilio'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];
/** What a business offers. `places` is empty when it has a single branch. */
export interface OrderWays { modes: readonly DeliveryMode[]; places: string[] }
/** time '' = as soon as possible; address only for home delivery; place only with several branches. */
export interface Delivery { mode: DeliveryMode; time: string; address: string; place: string }

export interface Order {
  id: string;
  /** Short name people can say and type; absent on sheets from before 2026-12-23. */
  code?: string;
  tenant: string;
  customer: string;
  note: string;
  delivery?: Delivery; // absent on sheets from before 2026-12-23
  status: OrderState | null;
  createdAt: number;
  expiresAt: number;
  rounds: Round[];
  events: OrderEvent[];
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Accepts only items that exist and are available, with valid options and sane quantities. */
export function parseLines(menu: MenuItem[], input: unknown): Result<Line[]> {
  if (!Array.isArray(input) || input.length === 0) return fail('El pedido está vacío.');
  if (input.length > MAX_LINES) return fail(`Un pedido puede tener hasta ${MAX_LINES} líneas.`);
  const lines: Line[] = [];
  for (const raw of input) {
    if (!isRecord(raw) || typeof raw.name !== 'string' || !Array.isArray(raw.choices)) return fail('Hay una línea del pedido que no se entiende.');
    const item = menu.find((m) => m.name === raw.name);
    if (!item) return fail(`"${raw.name}" no está en la carta.`);
    if (!item.available) return fail(`"${item.name}" está agotado.`);
    const qty = raw.qty;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return fail(`La cantidad de "${item.name}" debe ser de 1 a ${MAX_QTY}.`);
    if (raw.choices.length !== item.options.length) return fail(`Elige cómo quieres "${item.name}".`);
    const parts: string[] = [];
    for (const [i, option] of item.options.entries()) {
      const choice = raw.choices[i];
      if (typeof choice !== 'string' || !option.choices.includes(choice)) return fail(`Elige una opción válida de "${option.label}" para "${item.name}".`);
      parts.push(`${option.label}: ${choice}`);
    }
    lines.push({ name: item.name, choice: parts.join(', '), qty });
  }
  return ok(lines);
}

export function parseCustomer(name: unknown, note: unknown): Result<{ customer: string; note: string }> {
  const customer = typeof name === 'string' ? name.trim() : '';
  const text = typeof note === 'string' ? note.trim() : '';
  if (!customer) return fail('Escribe tu nombre para saber de quién es el pedido.');
  if (customer.length > MAX_NAME) return fail(`El nombre puede tener hasta ${MAX_NAME} letras.`);
  if (text.length > MAX_NOTE) return fail(`La nota puede tener hasta ${MAX_NOTE} letras.`);
  return ok({ customer, note: text });
}

export function parseDelivery(ways: OrderWays, input: unknown): Result<Delivery> {
  if (!isRecord(input) || !ways.modes.includes(input.mode as DeliveryMode)) return fail('Elige si es para retirar, para servirse o a domicilio.');
  const mode = input.mode as DeliveryMode;
  const time = typeof input.time === 'string' ? input.time : '';
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail('Esa hora no se entiende.');
  const place = typeof input.place === 'string' ? input.place : '';
  if (ways.places.length && !ways.places.includes(place)) return fail('Elige en qué local.');
  const address = mode === 'domicilio' && typeof input.address === 'string' ? input.address.trim() : '';
  if (mode === 'domicilio' && !address) return fail('Escribe la dirección para la entrega.');
  if (address.length > MAX_ADDRESS) return fail(`La dirección puede tener hasta ${MAX_ADDRESS} letras.`);
  return ok({ mode, time, address, place: ways.places.length ? place : '' });
}

const MODE_TEXT: Record<DeliveryMode, string> = { retirar: 'para retirar', servirse: 'para servirse', domicilio: 'a domicilio' };
/** "para retirar en Local 2 a las 19:30", "a domicilio, lo antes posible" */
export const describeDelivery = (d: Delivery) =>
  `${MODE_TEXT[d.mode]}${d.place ? ` ${d.mode === 'domicilio' ? 'desde' : 'en'} ${d.place}` : ''}${d.time ? ` a las ${d.time}` : ', lo antes posible'}`;

export function createOrder(p: { id: string; code?: string; tenant: string; customer: string; note: string; delivery?: Delivery; lines: Line[]; now: number }): Order {
  return {
    id: p.id,
    ...(p.code && { code: p.code }),
    tenant: p.tenant,
    customer: p.customer,
    note: p.note,
    ...(p.delivery && { delivery: p.delivery }),
    status: null,
    createdAt: p.now,
    expiresAt: p.now + ORDER_TTL_MS,
    rounds: [{ n: 1, at: p.now, lines: p.lines }],
    events: [{ at: p.now, kind: 'creado' }],
  };
}

export const isLocked = (order: Order, now: number) => now >= order.expiresAt;

/** A later part of the same order ("Parte 2", ...). Only while the order has no state and is open. */
export function addRound(order: Order, lines: Line[], now: number): Result<Order> {
  if (isLocked(order, now)) return fail('Este pedido ya se cerró. Haz uno nuevo.');
  if (order.status) return fail(`El pedido ya está ${order.status}: haz uno nuevo para agregar más.`);
  const n = order.rounds.length + 1;
  return ok({
    ...order,
    rounds: [...order.rounds, { n, at: now, lines }],
    events: [...order.events, { at: now, kind: 'agregado', detail: `Parte ${n}` }],
  });
}

/** Marks the whole order. The state can be switched while the sheet is open; every change is logged. */
export function setStatus(order: Order, status: OrderState, now: number): Result<Order> {
  if (!ORDER_STATES.includes(status)) return fail('Ese estado no existe.');
  if (isLocked(order, now)) return fail('Este pedido ya se cerró.');
  return ok({ ...order, status, events: [...order.events, { at: now, kind: status }] });
}
