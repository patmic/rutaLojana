import type { ApiClient, KitchenStatus, Order } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  cx,
  LoadError,
  Notice,
  Skeleton,
  Tabs,
  toast,
} from "@localidad/design-system";
import { read, time, useTablet, write } from "@localidad/site-kit";
import { CloudOff, Printer } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyMoves,
  emptyBoard,
  nextStep,
  toMake,
  turnedLate,
  watchBoard,
  type Alert,
  type Board,
  type Moves,
} from "../board";
import type { LiveProps } from "../Business";
import { useNow } from "../live";
import { PlaceFilter, PlaceTag, usePlaceFilter } from "../places";
import { printTicket, usePrinter } from "../print";
import { isoDay, Title } from "../shared";
import { ring } from "../sound";
import { StockAsk, StockButton } from "../Stock";
import { useSteady, useUndo } from "../undo";
import { Items } from "./Orders";

interface Step {
  status: KitchenStatus;
  title: string;
  /** Para la pestaña del celular, donde no cabe todo. */
  short: string;
  next: KitchenStatus;
  action: string;
  /** Cómo se cuenta lo que se acaba de tocar. */
  done: string;
  back?: KitchenStatus;
}
const steps: Step[] = [
  {
    status: "queued",
    title: "Por hacer",
    short: "Por hacer",
    next: "preparing",
    action: "Empezar",
    done: "en preparación",
  },
  {
    status: "preparing",
    title: "Preparando",
    short: "Preparando",
    next: "ready",
    action: "Está listo",
    done: "listo",
    back: "queued",
  },
  {
    status: "ready",
    title: "Listo para entregar",
    short: "Listo",
    next: "delivered",
    action: "Entregar",
    done: "entregado",
    back: "preparing",
  },
];

/** Lo recién llegado se marca, para encontrarlo entre los demás. */
const FRESH = 2 * 60_000;

/** Pantalla de la cocina: letra grande, un botón por pedido y el tiempo a la vista. */
export function Kitchen({ client, orders, tenant, ctx }: LiveProps) {
  const filter = usePlaceFilter(tenant, ctx.user);
  const now = useNow();
  const wide = useTablet();
  useAwake();
  const [tab, setTab] = useState<KitchenStatus>("queued");
  const steer = useSteps(client, tenant.tenant_id, orders);
  const { board, forget } = useBoard(tenant.tenant_id, orders.data, now, filter.shows);
  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const list = applyMoves(orders.data, steer.moves)
    .filter((o) => o.status !== "pending" && o.status !== "cancelled" && filter.shows(o))
    // Lo de una reserva entra en la fila a su hora, no cuando lo pidieron.
    .sort((a, b) => turn(a).localeCompare(turn(b)));
  const known = new Map(orders.data.map((o) => [o.order_id, o]));
  const alerts = board.alerts.filter((a) => {
    const o = known.get(a.id);
    return !o || filter.shows(o);
  });
  const of = (s: KitchenStatus) => list.filter((o) => o.kitchen_status === s);
  const shown = wide ? steps : steps.filter((s) => s.status === tab);
  return (
    <div className="grid gap-4 md:gap-5">
      <Title actions={<StockButton client={client} filter={filter} />}>Cocina</Title>
      <PlaceFilter filter={filter} />
      <StockAsk client={client} filter={filter} />
      {alerts.map((a) => (
        <Alerted key={a.id} alert={a} onRead={() => forget(a.id)} />
      ))}
      {steer.error && <Notice tone="bad">{steer.error}</Notice>}
      {!wide && (
        <div className="sticky top-(--rl-top) z-10 -mx-4 bg-background px-4 py-2">
          <Tabs
            fit
            label="Pedidos de la cocina"
            value={tab}
            onChange={setTab}
            tabs={steps.map((s) => ({ key: s.status, label: s.short, count: of(s.status).length }))}
          />
        </div>
      )}
      {(wide || tab === "queued") && <ToMake orders={list} now={now} />}
      <div
        className={cx(
          "grid grid-cols-1 items-start gap-6 md:grid-cols-3 md:gap-4",
          !wide && "under-tabs",
        )}
      >
        {shown.map((s) => {
          const mine = of(s.status);
          return (
            <section key={s.status} aria-label={s.title} className="grid min-w-0 gap-3">
              {wide && (
                <h2 className="flex items-center gap-2 text-xl font-bold">
                  {s.title}
                  {mine.length > 0 && <Badge tone="primary">{mine.length}</Badge>}
                </h2>
              )}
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
                  fresh={
                    s.status === "queued" &&
                    now - (board.seen[o.order_id]?.at ?? now) < FRESH &&
                    now - Date.parse(o.confirmed_at ?? "") < 5 * FRESH
                  }
                  waiting={o.order_id in steer.moves}
                  onMove={(to) => steer.move(o, s, to)}
                />
              ))}
            </section>
          );
        })}
      </div>
      {steer.bar}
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

function Alerted({ alert: a, onRead }: { alert: Alert; onRead: () => void }) {
  const gone = a.kind === "cancelled";
  return (
    <div
      role="alert"
      className={cx(
        "flex flex-wrap items-center gap-3 rounded-card border-2 p-4",
        gone
          ? "border-red-700 bg-red-50 text-red-900"
          : "border-amber-600 bg-amber-50 text-amber-950",
      )}
    >
      <div className="min-w-0 flex-1 basis-56 text-lg leading-snug">
        <strong className="block text-xl">
          {gone ? `Ya no prepares el ${a.number}` : `Cambió el ${a.number}`}
        </strong>
        <ul>
          {a.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        {a.reason && <span className="block text-base">Motivo: {a.reason}</span>}
      </div>
      <Button
        variant={gone ? "danger" : "primary"}
        className="min-h-14 text-lg max-sm:w-full"
        onClick={onRead}
      >
        Entendido
      </Button>
    </div>
  );
}

function Ticket({
  order: o,
  place,
  step,
  now,
  fresh,
  waiting,
  onMove,
}: {
  order: Order;
  /** De qué local es, si se ven todos. */
  place?: string;
  step: Step;
  now: number;
  fresh: boolean;
  /** Tocado sin internet: falta que llegue al servidor. */
  waiting: boolean;
  onMove: (to: KitchenStatus) => void;
}) {
  const [prints] = usePrinter();
  const since = o.scheduled_for ?? o.confirmed_at;
  const minutes = since ? Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000)) : 0;
  const late = step.status !== "ready" && !!o.ready_by && now > new Date(o.ready_by).getTime();
  return (
    <article
      className={cx(
        "grid gap-4 rounded-card border bg-surface p-4",
        late ? "border-2 border-red-700" : fresh ? "border-2 border-primary" : "border-line",
      )}
    >
      <div className="pin-head flex items-start justify-between gap-3">
        <div className="min-w-0">
          <PlaceTag name={place} className="mb-2" />
          <p className="font-heading text-2xl font-bold leading-tight">
            {o.mode === "dine_in" ? (o.table_label ?? "En el local") : "Para llevar"}
          </p>
          <p className="text-lg leading-snug [overflow-wrap:anywhere]">
            Pedido {o.order_number}
            {o.mode !== "dine_in" && `, ${o.customer_name}`}
          </p>
          {late && <p className="text-lg font-bold text-red-700">Va tarde</p>}
          {step.status === "preparing" && o.cooked_by && (
            <p className="text-lg font-semibold text-primary [overflow-wrap:anywhere]">
              Lo prepara {o.cooked_by}
            </p>
          )}
        </div>
        <div className="grid shrink-0 justify-items-end gap-1.5">
          <p
            className={cx(
              "rounded-full px-3 py-1 text-center text-lg font-bold leading-tight tabular-nums",
              late ? "bg-red-700 text-white" : "bg-ink/8",
            )}
          >
            {o.scheduled_for && !late
              ? `${isoDay(new Date(o.scheduled_for)) === isoDay() ? "" : `${dayMonth(o.scheduled_for)}, `}${time(o.scheduled_for)}`
              : `${minutes} min`}
          </p>
          {fresh && <Badge tone="primary">Nuevo</Badge>}
        </div>
      </div>
      <Items order={o} large />
      {o.notes && (
        <p className="rounded-control bg-amber-100 px-3 py-2 text-xl font-semibold leading-snug text-amber-950 [overflow-wrap:anywhere]">
          {o.notes}
        </p>
      )}
      {waiting && (
        <p className="flex items-center gap-2 font-semibold text-muted">
          <CloudOff aria-hidden="true" className="size-5 shrink-0" /> Se guarda al volver el
          internet
        </p>
      )}
      <div className="grid gap-2">
        <Button className="min-h-16 text-xl" onClick={() => onMove(step.next)}>
          {step.action}
        </Button>
        <div className="flex flex-wrap items-center justify-center">
          {step.back && (
            <Button variant="ghost" className="text-base" onClick={() => onMove(step.back!)}>
              Regresar un paso
            </Button>
          )}
          {prints && (
            <Button
              safe
              variant="ghost"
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
function ToMake({ orders, now }: { orders: Order[]; now: number }) {
  const total = toMake(orders, now);
  const [all, setAll] = useState(false);
  if (total.length < 2 && (total[0]?.quantity ?? 0) < 2) return null;
  const top = all ? total : total.slice(0, 6);
  return (
    <section aria-label="Total por preparar" className="rounded-card bg-ink/5 px-4 py-3">
      <h2 className="text-sm font-semibold text-muted">Entre todos los pedidos</h2>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-xl leading-tight">
        {top.map((d) => (
          <li key={d.name}>
            <strong className="tabular-nums">{d.quantity}</strong> {d.name}
            {d.ways.length > 0 && (
              <span className="block text-base text-muted">
                {d.ways.map((w) => `${w.quantity} ${w.name}`).join(" · ")}
              </span>
            )}
          </li>
        ))}
      </ul>
      {total.length > 6 && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="min-h-11 font-semibold underline underline-offset-4"
        >
          {all
            ? "Ver menos"
            : total.length === 7
              ? "Ver 1 plato más"
              : `Ver ${total.length - 6} platos más`}
        </button>
      )}
    </section>
  );
}

/**
 * Los pasos de cada pedido. Aguanta lo que pasa en una cocina: el doble toque, tocar el que
 * no era y quedarse sin internet a mitad del servicio.
 */
function useSteps(client: ApiClient, tenant: string, orders: LiveProps["orders"]) {
  const key = `rl:cocina-pasos:${tenant}`;
  const [moves, setMoves] = useState<Moves>(() => read<Moves>(key) ?? {});
  const { show, hide, bar } = useUndo();
  const steady = useSteady();
  const [error, setError] = useState<string>();
  const latest = useRef(moves);
  const sending = useRef(new Set<string>());
  const known = useRef(orders.data);
  known.current = orders.data;
  const keep = useCallback(
    (change: (m: Moves) => Moves) => {
      latest.current = change(latest.current);
      write(key, Object.keys(latest.current).length ? latest.current : null);
      setMoves(latest.current);
    },
    [key],
  );

  const send = useCallback(
    async (id: string) => {
      if (sending.current.has(id)) return;
      sending.current.add(id);
      try {
        const o = known.current?.find((x) => x.order_id === id);
        // Ya no está en la lista: se cerró hace rato.
        if (!o) return keep(({ [id]: _, ...rest }) => rest);
        let at = o.kitchen_status;
        // Sin internet pudo empezar y terminar: se envían los dos pasos. Y si tocó otra vez
        // mientras viajaba, se sigue hasta lo último.
        while (latest.current[id] && latest.current[id] !== at) {
          const next = nextStep(at, latest.current[id]!);
          await client.put(
            "/api/orders/{id}/kitchen",
            { kitchen_status: next, from: at },
            { params: { id } },
          );
          at = next;
        }
        await orders.reload();
        if (latest.current[id] === at) keep(({ [id]: _, ...rest }) => rest);
      } catch (e) {
        // Sin internet se queda guardado; si el servidor dice que no, manda él.
        if ((e as { status?: number }).status === 0) return;
        keep(({ [id]: _, ...rest }) => rest);
        hide();
        setError(
          (e as { code?: string }).code === "already_moved"
            ? (e as Error).message
            : "Ese pedido ya lo cambió otra persona. Así está ahora.",
        );
        await orders.reload();
      } finally {
        sending.current.delete(id);
      }
    },
    [client, orders.reload, keep, hide],
  );

  // Cada vez que llega algo del servidor es que hay conexión.
  useEffect(() => {
    if (orders.offline) return;
    for (const id of Object.keys(latest.current)) void send(id);
  }, [orders.data, orders.offline, send]);
  useEffect(() => {
    const back = () => Object.keys(latest.current).forEach((id) => void send(id));
    addEventListener("online", back);
    return () => removeEventListener("online", back);
  }, [send]);
  const go = (id: string, to: KitchenStatus) => {
    steady.hold();
    setError(undefined);
    keep((m) => ({ ...m, [id]: to }));
    void send(id);
  };
  return {
    moves,
    error,
    bar,
    move: (o: Order, step: Step, to: KitchenStatus) => {
      if (!steady.ok()) return;
      show(
        <>
          Pedido <strong>{o.order_number}</strong>{" "}
          {to === step.next ? step.done : "regresó un paso"}
        </>,
        () => go(o.order_id, step.status),
      );
      go(o.order_id, to);
    },
  };
}

/** Lo que cambió mientras se cocinaba. Vive en el equipo: recargar no lo borra. */
function useBoard(
  tenant: string,
  orders: Order[] | undefined,
  now: number,
  shows: (o: Order) => boolean,
) {
  const key = `rl:cocina:${tenant}`;
  const [board, setBoard] = useState<Board>(() => read<Board>(key) ?? emptyBoard);
  const latest = useRef(board);
  const mine = useRef(shows);
  mine.current = shows;
  const keep = useCallback(
    (next: Board) => {
      latest.current = next;
      write(key, next);
      setBoard(next);
    },
    [key],
  );
  useEffect(() => {
    if (!orders) return;
    const was = latest.current;
    const next = watchBoard(was, orders, Date.now());
    const changed = next.alerts.filter(
      (a) => a.kind === "changed" && !was.alerts.includes(a) && isMine(a, orders, mine.current),
    );
    if (changed.length) {
      ring("cancelled");
      toast(`Cambió el pedido ${changed[0]!.number}`, "info");
    }
    keep(next);
  }, [orders, keep]);
  useEffect(() => {
    if (!orders) return;
    const late = turnedLate(latest.current, orders, now);
    if (!late.length) return;
    const seen = { ...latest.current.seen };
    for (const o of late) seen[o.order_id] = { ...seen[o.order_id]!, late: true };
    keep({ ...latest.current, seen });
    const ours = late.filter((o) => mine.current(o));
    if (!ours.length) return;
    ring("call");
    toast(
      ours.length === 1
        ? `El pedido ${ours[0]!.order_number} va tarde`
        : `${ours.length} pedidos van tarde`,
      "info",
    );
  }, [orders, now, keep]);
  return {
    board,
    forget: (id: string) =>
      keep({ ...latest.current, alerts: latest.current.alerts.filter((a) => a.id !== id) }),
  };
}

const isMine = (a: Alert, orders: Order[], shows: (o: Order) => boolean) => {
  const o = orders.find((x) => x.order_id === a.id);
  return !o || shows(o);
};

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
