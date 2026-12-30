import type { ApiClient, Order, Reservation } from "@localidad/api-sdk";
import { toast, useAsync } from "@localidad/design-system";
import { useLive } from "@localidad/site-kit";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { orderNews, type Watcher } from "./news";
import { ring, type Tune } from "./sound";

export type { Watcher };

/** Suena una vez aunque lleguen varios avisos juntos, y dice el más importante. */
function announce(news: [Tune, string][]) {
  const first = (["call", "cancelled", "ready", "new"] as const)
    .map((t) => news.find(([tune]) => tune === t))
    .find(Boolean);
  if (!first) return;
  ring(first[0]);
  toast(news.length > 1 ? `${first[1]}, y ${news.length - 1} más` : first[1], "info");
}

/**
 * La lista anterior, para saber qué cambió. Al encenderse, el primer dibujo todavía trae
 * la lista vacía de cuando no se sabía qué tiene contratado el negocio: no cuenta como
 * "antes", o todo lo que ya estaba sonaría como nuevo.
 */
function usePrevious<T>(data: T | undefined, enabled: boolean, onChange: (was: T, now: T) => void) {
  const state = useRef<{ on: boolean; seen?: T }>({ on: false });
  const react = useRef(onChange);
  react.current = onChange;
  useEffect(() => {
    const s = state.current;
    if (!enabled) {
      state.current = { on: false };
      return;
    }
    if (!s.on) {
      s.on = true;
      return;
    }
    if (data === undefined) return;
    if (s.seen !== undefined) react.current(s.seen, data);
    s.seen = data;
  }, [data, enabled]);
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
  usePrevious(orders.data, enabled, (was, now) => announce(orderNews(was, now, who)));
  return { ...orders, offline: useOffline(connected, enabled) };
}

export function useReservations(client: ApiClient, enabled: boolean) {
  const list = useAsync<Reservation[]>(
    () => (enabled ? client.get("/api/reservations") : Promise.resolve([])),
    [client, enabled],
  );
  const connected = useLive(client, "/api/reservations/stream", () => void list.reload(), enabled);
  usePrevious(list.data, enabled, (was, now) => {
    const known = new Set(was.map((r) => r.reservation_id));
    const fresh = now.filter((r) => r.status === "pending" && !known.has(r.reservation_id));
    announce(fresh.map((r) => ["new", `Reserva nueva: ${r.customer_name}`]));
  });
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
