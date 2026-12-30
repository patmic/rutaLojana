import type { KitchenStatus, Order } from "@localidad/api-sdk";

/** Lo que este equipo ya vio de un pedido. Se guarda: recargar no hace olvidar un cambio. */
export interface Seen {
  number: number;
  table: string;
  /** Un renglón por plato, "2 × Cecina, con mote". */
  lines: string[];
  note: string;
  /** Cuándo apareció aquí. */
  at: number;
  /** Ya se avisó que va tarde. */
  late?: boolean;
}

/** Algo que la cocina tiene que leer sí o sí: queda a la vista hasta tocar "Entendido". */
export interface Alert {
  id: string;
  kind: "cancelled" | "changed";
  number: number;
  lines: string[];
  reason: string;
}

export interface Board {
  seen: Record<string, Seen>;
  alerts: Alert[];
}

export const emptyBoard: Board = { seen: {}, alerts: [] };

export const linesOf = (o: Order) =>
  o.items.map(
    (i) =>
      `${i.quantity} × ${[i.name, ...i.options.map((x) => x.choice)].join(", ")}${i.note ? ` (${i.note})` : ""}`,
  );

const cooking = (o: Order) =>
  o.status !== "pending" && o.status !== "cancelled" && o.kitchen_status !== "delivered";

/** Qué salió y qué entró, en palabras: "Ya no: 2 × Cecina", "Ahora: 1 × Cecina". */
function difference(was: Seen, o: Order) {
  const now = linesOf(o);
  const out = was.lines.filter((l) => !now.includes(l)).map((l) => `Ya no: ${l}`);
  out.push(...now.filter((l) => !was.lines.includes(l)).map((l) => `Ahora: ${l}`));
  if (was.note !== o.notes) out.push(o.notes ? `Nota: ${o.notes}` : "Ya no lleva nota");
  return out;
}

/**
 * Compara los pedidos con lo que la cocina ya había visto. Un cambio en lo que todavía no
 * empieza no interrumpe: se lee al prepararlo.
 */
export function watchBoard(board: Board, orders: Order[], now: number): Board {
  const seen: Board["seen"] = {};
  let alerts = board.alerts;
  const add = (a: Alert) => {
    alerts = [...alerts.filter((x) => x.id !== a.id), a];
  };
  for (const o of orders) {
    const was = board.seen[o.order_id];
    if (cooking(o)) {
      const lines = linesOf(o);
      if (was && o.kitchen_status !== "queued") {
        const changes = difference(was, o);
        const before = alerts.find((a) => a.id === o.order_id && a.kind === "changed");
        if (changes.length)
          add({
            id: o.order_id,
            kind: "changed",
            number: o.order_number,
            lines: [...(before?.lines ?? []), ...changes].slice(-8),
            reason: "",
          });
      }
      seen[o.order_id] = {
        number: o.order_number,
        table: o.table_label ?? "",
        lines,
        note: o.notes,
        at: was?.at ?? now,
        late: was?.late,
      };
    } else if (was && o.status === "cancelled")
      add({
        id: o.order_id,
        kind: "cancelled",
        number: o.order_number,
        lines: was.lines,
        reason: o.cancel_reason,
      });
  }
  return { seen, alerts };
}

/** Los que acaban de pasarse de su hora y todavía no se avisaron. */
export const turnedLate = (board: Board, orders: Order[], now: number) =>
  orders.filter(
    (o) =>
      cooking(o) &&
      o.kitchen_status !== "ready" &&
      !!o.ready_by &&
      now > Date.parse(o.ready_by) &&
      board.seen[o.order_id] &&
      !board.seen[o.order_id]!.late,
  );

export interface DishTotal {
  name: string;
  quantity: number;
  /** Cómo los piden, si hay más de una forma: "con café" 6. */
  ways: { name: string; quantity: number }[];
}

/** Cuánto hay que hacer de cada plato entre todos los pedidos, sin importar con qué va. */
export function toMake(orders: Order[], now: number): DishTotal[] {
  const total = new Map<string, Map<string, number>>();
  for (const o of orders) {
    if (o.kitchen_status !== "queued" && o.kitchen_status !== "preparing") continue;
    // Lo de una reserva de más tarde todavía no se cocina.
    if (o.scheduled_for && Date.parse(o.scheduled_for) - now > 60 * 60_000) continue;
    for (const i of o.items) {
      const ways = total.get(i.name) ?? new Map<string, number>();
      const way = i.options.map((x) => x.choice).join(", ");
      ways.set(way, (ways.get(way) ?? 0) + i.quantity);
      total.set(i.name, ways);
    }
  }
  return [...total]
    .map(([name, ways]) => ({
      name,
      quantity: [...ways.values()].reduce((a, b) => a + b, 0),
      ways:
        ways.size > 1 || !ways.has("")
          ? [...ways]
              .filter(([way]) => way)
              .map(([way, quantity]) => ({ name: way, quantity }))
              .sort((a, b) => b.quantity - a.quantity)
          : [],
    }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

const line: KitchenStatus[] = ["queued", "preparing", "ready", "delivered"];
/** El servidor avanza de a un paso: el que sigue para ir de uno a otro, adelante o atrás. */
export const nextStep = (from: KitchenStatus, to: KitchenStatus) =>
  line[line.indexOf(from) + Math.sign(line.indexOf(to) - line.indexOf(from))]!;

/** Pasos tocados sin internet. Se muestran hechos y se envían al volver la conexión. */
export type Moves = Record<string, KitchenStatus>;

export const applyMoves = (orders: Order[], moves: Moves) =>
  orders.map((o) => {
    const to = moves[o.order_id];
    return to && o.status !== "cancelled" ? { ...o, kitchen_status: to } : o;
  });
