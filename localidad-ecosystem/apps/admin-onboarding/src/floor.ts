import type { Area, DiningTable, Order, PaymentMethod, Reservation } from "@localidad/api-sdk";

/** Un pedido termina cuando se pagó y se entregó, o se canceló. */
export const isOpen = (o: Order) =>
  o.status !== "cancelled" && !(o.status === "paid" && o.kitchen_status === "delivered");

export const owes = (o: Order) => o.status !== "paid" && o.status !== "cancelled";

const cents = (n: number) => Math.round(n * 100);
/** Suma en centavos: 0,1 + 0,2 no debe cobrar 0,30000000000000004. */
export const sum = (values: number[]) => values.reduce((n, v) => n + cents(v), 0) / 100;

const MINUTE = 60_000;
/** Un pedido para una reserva ocupa la mesa desde poco antes de su hora. */
const EARLY = 45 * MINUTE;
/** Una reserva se anuncia en su mesa con esta anticipación. */
const SOON = 3 * 60 * MINUTE;
/** Quien se sentó y nunca se marcó que se fue deja de contar al cambiar el día. */
const FORGOTTEN = 10 * 60 * MINUTE;

export type TableState = "bill" | "waiter" | "busy" | "seated" | "reserved" | "free";

export interface TableView {
  key: string;
  label: string;
  /** Falta si el pedido trae una mesa que el negocio no registró. */
  table?: DiningTable;
  location_id: string | null;
  location_name: string;
  orders: Order[];
  /** Quien está sentado ahora, con reserva o sin ella. */
  seated?: Reservation;
  /** La próxima reserva de esta mesa. */
  next?: Reservation;
  state: TableState;
  /** Lo que falta cobrar. */
  due: number;
  /** Pedidos listos que nadie ha llevado. */
  ready: number;
  since?: string;
  /** Pagaron, comieron y pasó un buen rato: hay que ver si la mesa ya quedó libre. */
  gone?: boolean;
  /** Desde cuándo comen sin haber pagado, si ya pasó un buen rato. */
  eating?: string;
}

/** Lo que toma comer después de que sirven, y levantarse después de pagar. */
const MEAL = 30 * MINUTE;
const GOODBYE = 10 * MINUTE;
const ago = (iso: string | null, now: number) => (iso ? now - new Date(iso).getTime() : 0);

const atTable = (o: Order, now: number) =>
  (isOpen(o) || o.still_seated) &&
  o.mode === "dine_in" &&
  !!o.table_label &&
  (!o.scheduled_for || new Date(o.scheduled_for).getTime() - now < EARLY);

const live = (r: Reservation) => r.status === "confirmed" || r.status === "pending";

function view(
  label: string,
  location_id: string | null,
  orders: Order[],
  booked: Reservation[],
  now: number,
  table?: DiningTable,
  taken?: boolean,
): TableView {
  const seated = booked.find(
    (r) =>
      r.status === "seated" && now - new Date(r.seated_at ?? r.reserved_for).getTime() < FORGOTTEN,
  );
  const next = booked
    .filter((r) => {
      const at = new Date(r.reserved_for).getTime();
      const ends = r.ends_at ? new Date(r.ends_at).getTime() : at + 60 * MINUTE;
      return live(r) && at - now < SOON && ends > now;
    })
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for))[0];
  const calls = new Set(orders.map((o) => o.call));
  const starts = [
    ...orders.map((o) => o.created_at),
    ...(seated ? [seated.seated_at ?? seated.reserved_for] : []),
  ];
  return {
    key: `${location_id ?? ""}|${label}`,
    label,
    table,
    location_id,
    location_name: orders[0]?.location_name ?? seated?.location_name ?? "",
    orders,
    seated,
    next,
    state: calls.has("bill")
      ? "bill"
      : calls.has("waiter")
        ? "waiter"
        : orders.length
          ? "busy"
          : seated
            ? "seated"
            : next || taken
              ? "reserved"
              : "free",
    due: sum(orders.filter(owes).map((o) => o.total)),
    ready: orders.filter((o) => o.kitchen_status === "ready").length,
    since: starts.sort()[0],
    gone:
      orders.length > 0 &&
      orders.every(
        (o) => o.still_seated && ago(o.delivered_at, now) >= MEAL && ago(o.paid_at, now) >= GOODBYE,
      ),
    eating:
      orders.some(owes) &&
      orders.every((o) => o.kitchen_status === "delivered" && ago(o.delivered_at, now) >= MEAL)
        ? orders
            .map((o) => o.delivered_at!)
            .sort()
            .at(-1)
        : undefined,
  };
}

export interface FloorRoom {
  key: string;
  name: string;
  location_id: string | null;
  tables: TableView[];
}

/**
 * El salón ahora: cada mesa con sus pedidos y su reserva. Una mesa no guarda estado propio,
 * así que nunca se contradice con ellos. Pagar no la desocupa: eso lo dice quien atiende.
 */
export function floorOf(
  areas: Area[],
  orders: Order[],
  reservations: Reservation[],
  now: number,
  /** Mesas tomadas por una reserva, para quien no puede ver de quién es. */
  taken: string[] = [],
): FloorRoom[] {
  const here = orders.filter((o) => atTable(o, now));
  const used = new Set<string>();
  const rooms: FloorRoom[] = areas
    .map((a) => ({
      key: a.area_id,
      name: a.name,
      location_id: a.location_id,
      tables: a.tables
        .filter((t) => t.is_active)
        .map((t) => {
          const mine = here.filter(
            (o) => o.table_label === t.label && o.location_id === a.location_id,
          );
          mine.forEach((o) => used.add(o.order_id));
          const booked = reservations.filter((r) => r.table_id === t.table_id);
          return view(t.label, a.location_id, mine, booked, now, t, taken.includes(t.table_id));
        }),
    }))
    .filter((r) => r.tables.length > 0);
  // Una mesa escrita a mano, o borrada del panel, no se pierde de vista.
  const loose = new Map<string, Order[]>();
  for (const o of here) {
    if (used.has(o.order_id)) continue;
    const key = `${o.location_id ?? ""}|${o.table_label}`;
    loose.set(key, [...(loose.get(key) ?? []), o]);
  }
  if (loose.size)
    rooms.push({
      key: "otras",
      name: "Otras mesas",
      location_id: null,
      tables: [...loose.values()].map((list) =>
        view(list[0]!.table_label!, list[0]!.location_id, list, [], now),
      ),
    });
  return rooms;
}

/** Pedidos abiertos que no están en una mesa: para retirar, o de quien no se ha sentado. */
export const withoutTable = (orders: Order[], now: number) =>
  orders.filter((o) => isOpen(o) && !atTable(o, now) && !o.scheduled_for);

/** Billetes con los que se suele pagar un total: exacto y los que siguen. */
export function billsFor(total: number): number[] {
  const due = cents(total);
  if (due <= 0) return [];
  // Los de un dólar solo sirven para cuentas chicas.
  const bills = due < 500 ? [100, 500, 1000, 2000] : [500, 1000, 2000, 5000, 10000];
  const next = bills.map((b) => Math.ceil(due / b) * b);
  return [...new Set([due, ...next])]
    .sort((a, b) => a - b)
    .slice(0, 5)
    .map((c) => c / 100);
}

/** Cuánto paga cada uno. Lo que no es exacto lo pone la primera persona. */
export function splitBill(total: number, people: number): { first: number; each: number } {
  const due = cents(total);
  const each = Math.floor(due / people);
  return { first: (due - each * (people - 1)) / 100, each: each / 100 };
}

export interface Part {
  method: PaymentMethod;
  amount: number;
}

/**
 * Una cuenta pagada de varias formas. Si dan de más, el vuelto sale del efectivo: con
 * tarjeta o transferencia se cobra lo justo.
 */
export function settle(total: number, parts: Part[]) {
  const given = sum(parts.map((p) => p.amount));
  const cash = sum(parts.filter((p) => p.method === "cash").map((p) => p.amount));
  const extra = sum([given, -total]);
  const change = extra > 0 && extra < cash ? extra : 0;
  return {
    missing: extra < 0 ? -extra : 0,
    /** Pasaron de más por algo que no se devuelve en billetes. */
    over: extra > 0 && !change ? extra : 0,
    change,
    parts: parts
      .filter((p) => p.amount > 0)
      .map((p) => (p.method === "cash" ? { ...p, amount: sum([p.amount, -change]) } : p)),
  };
}

/** Lo que da un cupón. Sin `product_ids`, sobre toda la cuenta. */
export interface Deal {
  kind: string;
  discount_value: number | null;
  product_ids: string[];
  one_unit: boolean;
}

/**
 * Lo que descuenta un cupón de esa cuenta; 0 si su plato no está. `null`: hay que calcularlo a
 * mano. El servidor hace la misma cuenta, en deal.go, y manda la suya.
 */
export function promoDiscount(
  deal: Deal,
  orders: {
    total: number;
    discount: number;
    items: { product_id: string; unit_price: number; quantity: number }[];
  }[],
): number | null {
  const value = deal.discount_value;
  const off = (price: number) =>
    deal.kind === "percentage"
      ? Math.round((price * (value ?? 0)) / 100)
      : Math.min(cents(value ?? 0), price);
  if (deal.product_ids.length === 0)
    return value ? off(cents(sum(orders.flatMap((o) => [o.total, o.discount])))) / 100 : null;
  const units = orders
    .flatMap((o) => o.items)
    .filter((i) => deal.product_ids.includes(i.product_id))
    .flatMap((i) => Array<number>(i.quantity).fill(cents(i.unit_price)))
    .sort((a, b) => b - a);
  if (deal.kind === "two_for_one") {
    // De cada par sale gratis el más barato.
    const free = units.filter((_, i) => i % 2 === 1);
    return sum(deal.one_unit ? free.slice(0, 1) : free) / 100;
  }
  return sum((deal.one_unit ? units.slice(0, 1) : units).map(off)) / 100;
}
