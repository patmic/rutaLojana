import type { Order, StaffJob } from "@localidad/api-sdk";
import type { Tune } from "./sound";

/** Quién mira: cada puesto se entera solo de lo que le toca hacer. */
export type Watcher = StaffJob | "manager";

const place = (o: Order) => (o.mode === "dine_in" ? (o.table_label ?? "el local") : "para llevar");

/** Lo que cambió entre dos listas y le importa a este puesto. */
export function orderNews(before: Order[], now: Order[], who: Watcher): [Tune, string][] {
  const old = new Map(before.map((o) => [o.order_id, o]));
  const news: [Tune, string][] = [];
  const cooks = who === "cocina";
  const serves = who === "salon" || who === "despacho" || who === "manager";
  const inKitchen = (o?: Order) => !!o && o.status !== "pending" && o.status !== "cancelled";
  for (const o of now) {
    const was = old.get(o.order_id);
    if (serves && !was && o.status === "pending") news.push(["new", `Pedido nuevo: ${place(o)}`]);
    if (cooks && !inKitchen(was) && inKitchen(o) && o.kitchen_status === "queued")
      news.push(["new", `Pedido ${o.order_number} para preparar`]);
    if (cooks && o.status === "cancelled" && inKitchen(was) && was!.kitchen_status !== "delivered")
      news.push(["cancelled", `Pedido ${o.order_number} cancelado`]);
    if (who === "salon" && was && o.kitchen_status === "ready" && was.kitchen_status !== "ready")
      news.push(["ready", `Pedido ${o.order_number} listo: ${place(o)}`]);
    if (serves && was && o.call && o.call !== was.call)
      news.push(["call", o.call === "bill" ? `${place(o)} pide la cuenta` : `${place(o)} llama`]);
  }
  return news;
}
