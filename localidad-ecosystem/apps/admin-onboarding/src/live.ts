import type { ApiClient, Order, Reservation, StaffJob } from "@localidad/api-sdk";
import { toast, useAsync } from "@localidad/design-system";
import { useLive } from "@localidad/site-kit";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ring, type Tune } from "./sound";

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

/** Suena una vez aunque lleguen varios avisos juntos, y dice el más importante. */
function announce(news: [Tune, string][]) {
  const first = (["call", "cancelled", "ready", "new"] as const)
    .map((t) => news.find(([tune]) => tune === t))
    .find(Boolean);
  if (!first) return;
  ring(first[0]);
  toast(news.length > 1 ? `${first[1]}, y ${news.length - 1} más` : first[1], "info");
}

/** Avisa si la conexión en vivo lleva un rato caída. Un parpadeo no molesta a nadie. */
function useOffline(connected: boolean | undefined, enabled: boolean) {
  const [late, setLate] = useState(false);
  const online = useSyncExternalStore(
    (cb) => {
      addEventListener("online", cb);
      addEventListener("offline", cb);
      return () => {
        removeEventListener("online", cb);
        removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
  );
  const down = enabled && (connected === false || !online);
  useEffect(() => {
    if (!down) return setLate(false);
    const timer = setTimeout(() => setLate(true), 5000);
    return () => clearTimeout(timer);
  }, [down]);
  return down && late;
}

export function useOrders(client: ApiClient, enabled: boolean, who: Watcher) {
  const orders = useAsync<Order[]>(
    () => (enabled ? client.get("/api/orders") : Promise.resolve([])),
    [client, enabled],
  );
  const connected = useLive(client, "/api/orders/stream", () => void orders.reload(), enabled);
  const seen = useRef<Order[]>(undefined);
  useEffect(() => {
    if (!orders.data) return;
    if (seen.current) announce(orderNews(seen.current, orders.data, who));
    seen.current = orders.data;
  }, [orders.data, who]);
  return { ...orders, offline: useOffline(connected, enabled) };
}

export function useReservations(client: ApiClient, enabled: boolean) {
  const list = useAsync<Reservation[]>(
    () => (enabled ? client.get("/api/reservations") : Promise.resolve([])),
    [client, enabled],
  );
  const connected = useLive(client, "/api/reservations/stream", () => void list.reload(), enabled);
  const seen = useRef<Set<string>>(undefined);
  useEffect(() => {
    if (!list.data) return;
    const waiting = list.data.filter((r) => r.status === "pending");
    const fresh = waiting.filter((r) => seen.current && !seen.current.has(r.reservation_id));
    if (fresh.length) announce(fresh.map((r) => ["new", `Reserva nueva: ${r.customer_name}`]));
    seen.current = new Set(list.data.map((r) => r.reservation_id));
  }, [list.data]);
  return { ...list, offline: useOffline(connected, enabled) };
}

/** La hora, para los minutos de espera. */
export function useNow(every = 20_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}
