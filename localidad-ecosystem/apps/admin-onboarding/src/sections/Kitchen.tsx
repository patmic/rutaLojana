import type { ApiClient, KitchenStatus, Order } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  cx,
  LoadError,
  Notice,
  Skeleton,
  useAction,
} from "@localidad/design-system";
import { Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LiveProps } from "../Business";
import { time } from "@localidad/site-kit";
import { useNow } from "../live";
import { PlaceFilter, PlaceTag, usePlaceFilter } from "../places";
import { printTicket, usePrinter } from "../print";
import { isoDay, Title } from "../shared";
import { StockAsk, StockButton } from "../Stock";
import { Items } from "./Orders";

const steps: {
  status: KitchenStatus;
  title: string;
  next: KitchenStatus;
  action: string;
  back?: KitchenStatus;
}[] = [
  { status: "queued", title: "Por hacer", next: "preparing", action: "Empezar" },
  {
    status: "preparing",
    title: "Preparando",
    next: "ready",
    action: "Está listo",
    back: "queued",
  },
  {
    status: "ready",
    title: "Listo para entregar",
    next: "delivered",
    action: "Entregado",
    back: "preparing",
  },
];

/** Pantalla de la cocina: letra grande, un botón por pedido y el tiempo a la vista. */
export function Kitchen({ client, orders, tenant, ctx }: LiveProps) {
  const filter = usePlaceFilter(tenant, ctx.user);
  const now = useNow();
  useAwake();
  const [dropped, forget] = useDropped(orders.data);
  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const list = orders.data
    .filter((o) => o.status !== "pending" && o.status !== "cancelled" && filter.shows(o))
    // Lo de una reserva entra en la fila a su hora, no cuando lo pidieron.
    .sort((a, b) => turn(a).localeCompare(turn(b)));
  const gone = dropped.filter(filter.shows);
  return (
    <div className="grid gap-5">
      <Title actions={<StockButton client={client} filter={filter} />}>Cocina</Title>
      <PlaceFilter filter={filter} />
      <StockAsk client={client} filter={filter} />
      {gone.map((o) => (
        <div
          key={o.order_id}
          role="alert"
          className="sticky top-2 z-20 flex flex-wrap items-center gap-3 rounded-card border-2 border-red-700 bg-red-50 p-4 text-red-900"
        >
          <p className="min-w-0 flex-1 text-lg leading-snug">
            <strong className="text-xl">Ya no prepares el {o.order_number}.</strong>{" "}
            {o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
            {o.cancel_reason && <span className="block text-base">Motivo: {o.cancel_reason}</span>}
          </p>
          <Button variant="danger" onClick={() => forget(o.order_id)}>
            Entendido
          </Button>
        </div>
      ))}
      <ToMake orders={list} />
      <div className="grid items-start gap-6 md:grid-cols-3 md:gap-4">
        {steps.map((s) => {
          const mine = list.filter((o) => o.kitchen_status === s.status);
          return (
            <section key={s.status} aria-label={s.title} className="grid min-w-0 gap-3">
              <h2 className="flex items-center gap-2 text-xl font-bold">
                {s.title}
                {mine.length > 0 && <Badge tone="primary">{mine.length}</Badge>}
              </h2>
              {mine.length === 0 && (
                <p className="rounded-card border border-dashed border-line px-4 py-6 text-muted">
                  Nada por ahora
                </p>
              )}
              {mine.map((o) => (
                <Ticket
                  key={o.order_id}
                  order={o}
                  place={filter.nameOf(o)}
                  step={s}
                  now={now}
                  client={client}
                  onChange={orders.reload}
                />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const dayMonth = (iso: string) =>
  new Date(iso).toLocaleDateString("es-EC", {
    timeZone: "America/Guayaquil",
    day: "numeric",
    month: "short",
  });
const turn = (o: Order) => o.scheduled_for ?? o.confirmed_at ?? "";

function Ticket({
  order: o,
  place,
  step,
  now,
  client,
  onChange,
}: {
  order: Order;
  /** De qué local es, si se ven todos. */
  place?: string;
  step: (typeof steps)[number];
  now: number;
  client: ApiClient;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [prints] = usePrinter();
  const move = (kitchen_status: KitchenStatus) =>
    void run(async () => {
      await client.put(
        "/api/orders/{id}/kitchen",
        { kitchen_status },
        { params: { id: o.order_id } },
      );
      await onChange();
    });
  const since = o.scheduled_for ?? o.confirmed_at;
  const minutes = since ? Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000)) : 0;
  const late = step.status !== "ready" && !!o.ready_by && now > new Date(o.ready_by).getTime();
  return (
    <article
      className={cx(
        "grid gap-4 rounded-card border bg-surface p-4",
        late ? "border-2 border-red-700" : "border-line",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <PlaceTag name={place} className="mb-2" />
          <p className="font-heading text-3xl font-bold leading-none">{o.order_number}</p>
          <p className="mt-1 text-lg font-semibold">
            {o.mode === "dine_in" ? (o.table_label ?? "En el local") : "Para llevar"}
          </p>
          {late && <p className="font-bold text-red-700">Va tarde</p>}
        </div>
        <p
          className={cx(
            "shrink-0 rounded-full px-3 py-1 text-center font-bold leading-tight tabular-nums",
            late ? "bg-red-700 text-white" : "bg-ink/8",
          )}
        >
          {o.scheduled_for && !late
            ? `${isoDay(new Date(o.scheduled_for)) === isoDay() ? "" : `${dayMonth(o.scheduled_for)}, `}${time(o.scheduled_for)}`
            : `${minutes} min`}
        </p>
      </div>
      <Items order={o} large />
      {o.notes && (
        <p className="rounded-control bg-amber-100 px-3 py-2 text-lg font-semibold text-amber-950">
          {o.notes}
        </p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="grid gap-1">
        <Button busy={busy} className="min-h-16 text-xl" onClick={() => move(step.next)}>
          {step.action}
        </Button>
        <div className="flex flex-wrap items-center justify-center">
          {step.back && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => move(step.back!)}>
              Regresar un paso
            </Button>
          )}
          {prints && (
            <Button
              safe
              variant="ghost"
              size="sm"
              aria-label={`Imprimir la comanda del pedido ${o.order_number}`}
              onClick={() => printTicket(o)}
            >
              <Printer aria-hidden="true" className="size-5" /> Imprimir
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/** Cuánto hay que hacer de cada plato, sumando todos los pedidos en espera. */
function ToMake({ orders }: { orders: Order[] }) {
  const total = new Map<string, number>();
  for (const o of orders) {
    if (o.kitchen_status !== "queued" && o.kitchen_status !== "preparing") continue;
    // Lo de una reserva de más tarde todavía no se cocina.
    if (o.scheduled_for && new Date(o.scheduled_for).getTime() - Date.now() > 60 * 60_000) continue;
    for (const i of o.items) {
      const name = [i.name, ...i.options.map((x) => x.choice)].join(", ");
      total.set(name, (total.get(name) ?? 0) + i.quantity);
    }
  }
  if (total.size < 2) return null;
  return (
    <section aria-label="Total por preparar" className="rounded-card bg-ink/5 px-4 py-3">
      <h2 className="text-sm font-semibold text-muted">Entre todos los pedidos</h2>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-lg">
        {[...total]
          .sort((a, b) => b[1] - a[1])
          .map(([name, n]) => (
            <li key={name}>
              <strong className="tabular-nums">{n}</strong> {name}
            </li>
          ))}
      </ul>
    </section>
  );
}

/** Lo que se canceló mientras se cocinaba. Se queda a la vista hasta que alguien lo lea. */
function useDropped(orders?: Order[]) {
  const seen = useRef(new Set<string>());
  const [dropped, setDropped] = useState<Order[]>([]);
  useEffect(() => {
    if (!orders) return;
    const cancelled = orders.filter(
      (o) => o.status === "cancelled" && seen.current.has(o.order_id),
    );
    if (cancelled.length) setDropped((d) => [...d, ...cancelled]);
    seen.current = new Set(
      orders
        .filter(
          (o) =>
            o.status !== "pending" && o.status !== "cancelled" && o.kitchen_status !== "delivered",
        )
        .map((o) => o.order_id),
    );
  }, [orders]);
  return [dropped, (id: string) => setDropped((d) => d.filter((o) => o.order_id !== id))] as const;
}

/** La tableta de la cocina no se apaga mientras esta pantalla está abierta. */
function useAwake() {
  useEffect(() => {
    const { wakeLock } = navigator as {
      wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
    };
    let lock: { release(): Promise<void> } | undefined;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      wakeLock?.request("screen").then(
        (l) => (lock = l),
        () => {},
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}
