import type { ApiClient, Order, Reservation } from "@localidad/api-sdk";
import { toast, useAsync } from "@localidad/design-system";
import { longDate, people, time, useLive } from "@localidad/site-kit";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { orderNews, type Watcher } from "./news";
import { isoDay } from "./shared";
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

/** Mientras no se sabe qué tiene contratado el negocio. No es "no hay pedidos". */
const UNKNOWN: never[] = [];
const known = <T>(data: T[] | undefined, enabled: boolean) =>
  enabled && data === UNKNOWN ? undefined : data;

export function useOrders(
  client: ApiClient,
  enabled: boolean,
  who: Watcher[],
  mine: (o: Order) => boolean,
) {
  const orders = useAsync<Order[]>(
    () => (enabled ? client.get("/api/orders") : Promise.resolve(UNKNOWN)),
    [client, enabled],
  );
  const connected = useLive(client, "/api/orders/stream", () => void orders.reload(), enabled);
  usePrevious(orders.data, enabled, (was, now) => announce(orderNews(was, now.filter(mine), who)));
  return { ...orders, data: known(orders.data, enabled), offline: useOffline(connected, enabled) };
}

/** "hoy 19:00", "mañana 13:00" o el día completo. */
function when(iso: string) {
  const day = isoDay(new Date(iso));
  const name =
    day === isoDay() ? "hoy" : day === isoDay(Date.now() + 86_400_000) ? "mañana" : longDate(iso);
  return `${name} ${time(iso)}`;
}

export function useReservations(
  client: ApiClient,
  enabled: boolean,
  mine: (r: Reservation) => boolean,
) {
  const list = useAsync<Reservation[]>(
    () => (enabled ? client.get("/api/reservations") : Promise.resolve(UNKNOWN)),
    [client, enabled],
  );
  const connected = useLive(client, "/api/reservations/stream", () => void list.reload(), enabled);
  usePrevious(list.data, enabled, (was, now) => {
    const known = new Set(was.map((r) => r.reservation_id));
    const fresh = now.filter(
      (r) => r.status === "pending" && !known.has(r.reservation_id) && mine(r),
    );
    announce(
      fresh.map((r) => [
        "new",
        `Reserva nueva: ${r.customer_name}, ${people(r.party_size)}, ${when(r.reserved_for)}`,
      ]),
    );
  });
  return { ...list, data: known(list.data, enabled), offline: useOffline(connected, enabled) };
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
