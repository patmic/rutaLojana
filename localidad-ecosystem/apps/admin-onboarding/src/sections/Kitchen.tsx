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
import { useEffect, useState } from "react";
import type { LiveProps } from "../Business";
import { time } from "@localidad/site-kit";
import { PlaceFilter, usePlaceFilter } from "../places";
import { isoDay, Title } from "../shared";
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
export function Kitchen({ client, orders, tenant }: LiveProps) {
  const filter = usePlaceFilter(tenant);
  const now = useNow();
  useAwake();
  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const list = orders.data
    .filter((o) => o.status !== "pending" && o.status !== "cancelled" && filter.shows(o))
    // Lo de una reserva entra en la fila a su hora, no cuando lo pidieron.
    .sort((a, b) => turn(a).localeCompare(turn(b)));
  return (
    <div className="grid gap-5">
      <Title>Cocina</Title>
      <PlaceFilter filter={filter} />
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
  step,
  now,
  client,
  onChange,
}: {
  order: Order;
  step: (typeof steps)[number];
  now: number;
  client: ApiClient;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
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
          <p className="font-heading text-3xl font-bold leading-none">{o.order_number}</p>
          <p className="mt-1 text-lg font-semibold">
            {o.mode === "dine_in" ? (o.table_label ?? "En el local") : "Para llevar"}
          </p>
          {o.location_name && <p>{o.location_name}</p>}
        </div>
        <p
          className={cx(
            "rounded-full px-3 py-1 font-bold tabular-nums",
            late ? "bg-red-700 text-white" : "bg-ink/8",
          )}
        >
          {o.scheduled_for && !late
            ? `${isoDay(new Date(o.scheduled_for)) === isoDay() ? "" : `${dayMonth(o.scheduled_for)}, `}${time(o.scheduled_for)}`
            : `${minutes} min${late ? ", tarde" : ""}`}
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
        {step.back && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => move(step.back!)}>
            Regresar un paso
          </Button>
        )}
      </div>
    </article>
  );
}

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  return now;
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
