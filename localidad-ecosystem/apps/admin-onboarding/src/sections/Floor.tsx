import { money, type ApiClient, type Area, type Order } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Confirm,
  cx,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  Stepper,
  TextField,
  toast,
  useAction,
  useAsync,
  type Tone,
} from "@localidad/design-system";
import { people, read, time, newKey, write } from "@localidad/site-kit";
import { does } from "@localidad/site-kit/admin";
import {
  Armchair,
  BellRing,
  DoorOpen,
  CookingPot,
  HandPlatter,
  Plus,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { LiveProps } from "../Business";
import { ChargeSheet } from "../Charge";
import { floorOf, owes, withoutTable, type TableState, type TableView } from "../floor";
import { useNow } from "../live";
import { NewOrder } from "../NewOrder";
import { PlaceFilter, PlaceTag, usePlaceFilter, type PlaceFilterState } from "../places";
import { ReadQr } from "../ReadCode";
import { WaitList } from "../WaitList";
import { businessHref } from "../route";
import { cut, Title } from "../shared";
import { draftId, saveDraft, unsent } from "../draft";
import { leaveTable } from "../leave";
import { CancelOrder } from "../OrderActions";
import { useSteady, useUndo } from "../undo";
import { goneFrom, StockAsk, StockButton, useSoldOut } from "../Stock";
import { OrderCard, useQr } from "./Orders";

/** Cómo se ve cada mesa. El estado siempre va escrito: no depende del color. */
const looks: Record<TableState, { text: string; tile: string; soft: string }> = {
  bill: { text: "Pide la cuenta", tile: "border-accent bg-accent text-white", soft: "" },
  waiter: { text: "Llama", tile: "border-accent bg-accent text-white", soft: "" },
  busy: { text: "Ocupada", tile: "border-primary bg-primary text-on-primary", soft: "" },
  seated: { text: "Sentados", tile: "border-primary bg-primary/12", soft: "text-muted" },
  reserved: { text: "Reservada", tile: "border-amber-500 bg-amber-50", soft: "text-amber-950" },
  free: { text: "Libre", tile: "border-line bg-surface", soft: "text-muted" },
};

const minutes = (since: string, now: number) =>
  Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
const wait = (since: string, now: number) => {
  const m = minutes(since, now);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};

/** El salón de un vistazo: qué mesa llama, cuál está libre y cuánto debe cada una. */
export function Floor(props: LiveProps) {
  const { client, tenant, ctx, orders, reservations } = props;
  const has = (m: string) => tenant.modules.includes(m);
  const serves = has("orders") && does(ctx.user, "salon", "despacho");
  const seats = does(ctx.user, "salon", "recepcion");
  const now = useNow();
  const filter = usePlaceFilter(tenant, ctx.user);
  const areas = useAsync(() => client.get("/api/reservations/areas"), [client]);
  // Despacho no ve quién reservó: solo qué mesas están tomadas.
  const taken = useAsync(
    () =>
      seats
        ? Promise.resolve({ taken_tables: [] })
        : client.get("/api/reservations/now").catch(() => ({ taken_tables: [] })),
    [client, seats, orders.data],
  );
  const qr = useQr(client, serves);
  const soldOut = useSoldOut(client, serves, orders.data);
  const [open, setOpen] = useState<string>();
  const [taking, setTaking] = useState<{ table?: string; place: string | null; who?: string }>();
  const rooms = useMemo(
    () =>
      floorOf(
        areas.data ?? [],
        orders.data ?? [],
        reservations.data ?? [],
        now,
        taken.data?.taken_tables,
      ),
    [areas.data, orders.data, reservations.data, now, taken.data],
  );

  const failed = (areas.error && !areas.data) || (orders.error && !orders.data);
  if (failed)
    return (
      <LoadError
        error={(areas.error ?? orders.error)!}
        retry={() => {
          void areas.reload();
          void orders.reload();
        }}
      />
    );
  if (!areas.data || !orders.data) return <Skeleton className="h-60" />;

  const shown = rooms
    .map((r) => ({ ...r, tables: r.tables.filter(filter.shows) }))
    .filter((r) => r.tables.length > 0);
  const tables = shown.flatMap((r) => r.tables);
  const current = rooms.flatMap((r) => r.tables).find((t) => t.key === open);
  const away = withoutTable(orders.data, now).filter(filter.shows);
  const count = (...s: TableState[]) => tables.filter((t) => s.includes(t.state)).length;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <>
            <ReadQr {...props} />
            {serves && (
              <Button onClick={() => setTaking({ place: filter.current })}>
                <Plus aria-hidden="true" className="size-5" /> Tomar pedido
              </Button>
            )}
            {serves && <StockButton client={client} filter={filter} />}
          </>
        }
      >
        Salón
      </Title>
      <PlaceFilter filter={filter} />
      {serves && <StockAsk client={client} filter={filter} />}
      <Attention
        filter={filter}
        tables={tables}
        away={serves ? away : []}
        now={now}
        client={client}
        tenant={tenant.tenant_id}
        serves={serves}
        soldOut={soldOut}
        onOpen={setOpen}
        onChange={async () => void (await Promise.all([orders.reload(), reservations.reload()]))}
      />
      {tables.length === 0 ? (
        <Empty title="Todavía no hay mesas">
          {ctx.user.role === "tenant_staff" ? (
            "La gerencia las agrega en Reservas."
          ) : (
            <a
              className="font-semibold underline"
              href={businessHref(tenant.tenant_id, "reservas")}
            >
              Agrégalas en Reservas, Mesas
            </a>
          )}
        </Empty>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">
            <strong className="text-ink">{count("free")}</strong> libres,{" "}
            <strong className="text-ink">{count("busy", "seated", "bill", "waiter")}</strong>{" "}
            ocupadas y <strong className="text-ink">{count("reserved")}</strong> con reserva
          </p>
          {seats && (
            <WaitList
              client={client}
              filter={filter}
              reservations={reservations}
              orders={orders}
              areas={areas.data}
            />
          )}
        </div>
      )}
      {shown.map((room) => (
        <section key={room.key} aria-label={room.name} className="grid gap-3">
          <h2 className="pin-title -mb-2 text-xl font-bold">{room.name}</h2>
          <ul
            className={cx(
              "grid grid-cols-2 gap-x-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
              filter.nameOf(room) ? "gap-y-5 pt-1.5" : "gap-y-3",
            )}
          >
            {room.tables.map((t) => (
              <li key={t.key} className="relative grid">
                <Tile
                  t={t}
                  now={now}
                  waiting={serves ? unsent(draftId(tenant.tenant_id, t.location_id, t.label)) : 0}
                  onOpen={() => setOpen(t.key)}
                />
                <PlaceTag
                  name={filter.nameOf(t)}
                  className="pointer-events-none absolute -top-3 left-2.5 max-w-[calc(100%-1.25rem)] shadow-float ring-2 ring-background"
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {serves && away.length > 0 && (
        <section aria-label="Sin mesa" className="grid gap-3">
          <h2 className="text-xl font-bold">Para llevar y sin mesa</h2>
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
            {away.map((o) => (
              <OrderCard
                key={o.order_id}
                order={o}
                {...props}
                qr={qr.data ?? null}
                place={filter.nameOf(o)}
                gone={goneFrom(o, soldOut)}
                areas={areas.data!}
              />
            ))}
          </div>
        </section>
      )}

      <Sheet open={!!current} title={current?.label ?? ""} onClose={() => setOpen(undefined)} wide>
        {current && (
          <TableDetail
            key={current.key}
            t={current}
            now={now}
            areas={areas.data}
            tables={rooms.flatMap((r) => r.tables)}
            serves={serves}
            seats={seats}
            qr={qr.data ?? null}
            soldOut={soldOut}
            onTake={() => {
              setOpen(undefined);
              setTaking({
                table: current.label,
                place: current.location_id,
                who: current.seated?.customer_name,
              });
            }}
            onClose={() => setOpen(undefined)}
            {...props}
          />
        )}
      </Sheet>
      <Sheet
        open={!!taking}
        title={taking?.table ? `Pedido para ${taking.table}` : "Tomar un pedido"}
        leave="Este pedido todavía no se envió a la cocina. Si sales, se borra."
        onClose={() => {
          // Eligió salir: ese pedido ya no va.
          if (taking) saveDraft(draftId(tenant.tenant_id, taking.place, taking.table), null);
          setTaking(undefined);
        }}
        wide
      >
        {taking && (
          <NewOrder
            tenant={tenant.tenant_id}
            who={taking.who === "Sin reserva" ? "" : taking.who}
            client={client}
            places={filter.places}
            place={taking.place}
            table={taking.table}
            areas={areas.data}
            onDone={async (n) => {
              setTaking(undefined);
              toast(`Pedido ${n} en la cocina`);
              await orders.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function Tile({
  t,
  now,
  waiting,
  onOpen,
}: {
  t: TableView;
  now: number;
  /** Platos anotados que todavía no van a la cocina. */
  waiting: number;
  onOpen: () => void;
}) {
  const look = looks[t.state];
  const soon = t.next && t.state !== "free" ? `Reserva ${time(t.next.reserved_for)}` : "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        "grid min-h-32 content-between gap-2 rounded-card border-2 p-3.5 text-left transition-transform duration-150 ease-ui active:scale-[0.97]",
        look.tile,
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 font-heading text-xl font-bold leading-tight [overflow-wrap:anywhere]">
          {t.label}
        </span>
        {t.table && (
          <span className={cx("flex shrink-0 items-center gap-1 text-sm", look.soft)}>
            <Armchair aria-hidden="true" className="size-4" />
            {t.table.seats}
            <span className="sr-only"> puestos</span>
          </span>
        )}
      </span>
      <span className="grid gap-0.5 leading-tight">
        {waiting > 0 && (
          <span className="justify-self-start rounded-full bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-950">
            {waiting === 1 ? "1 sin enviar" : `${waiting} sin enviar`}
          </span>
        )}
        {t.ready > 0 && (
          <span className="justify-self-start rounded-full bg-white px-2.5 py-1 text-sm font-bold text-green-900">
            {t.ready === 1 ? "1 por servir" : `${t.ready} por servir`}
          </span>
        )}
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="font-semibold">
            {t.state === "reserved" && t.next
              ? `Reservada ${time(t.next.reserved_for)}`
              : t.state === "busy" && t.due === 0
                ? t.gone
                  ? "¿Ya se fueron?"
                  : "Ya pagó"
                : look.text}
          </span>
          {t.since && <span className={cx("text-sm", look.soft)}>{wait(t.since, now)}</span>}
        </span>
        {t.seated && t.seated.customer_name !== "Sin reserva" && (
          <span className={cx("truncate text-sm", look.soft)}>{t.seated.customer_name}</span>
        )}
        {t.due > 0 && (
          <strong className="text-lg tabular-nums">{money(t.due, t.orders[0]?.currency)}</strong>
        )}
        {soon && t.state !== "reserved" && <span className="text-sm">{soon}</span>}
      </span>
    </button>
  );
}

/** Cuántos avisos caben sin tapar las mesas. */
const FIRST = 3;

/** "Siguen aquí" calla la pregunta por este rato. */
const ASK_AGAIN = 15 * 60_000;
const askKey = (tenant: string) => `rl:siguen:${tenant}`;

/** Lo que toca hacer, en orden: quién llama, qué está listo, qué falta confirmar y quién se fue. */
function Attention({
  filter,
  tables,
  away,
  now,
  client,
  tenant,
  serves,
  soldOut,
  onOpen,
  onChange,
}: {
  filter: PlaceFilterState;
  tables: TableView[];
  away: Order[];
  now: number;
  client: ApiClient;
  tenant: string;
  serves: boolean;
  soldOut: Set<string>;
  onOpen: (key: string) => void;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const steady = useSteady();
  const { show, bar } = useUndo();
  const [more, setMore] = useState(false);
  const [quiet, setQuiet] = useState(() => read<Record<string, number>>(askKey(tenant)) ?? {});
  const hush = (key: string) => {
    const still = Object.entries(quiet).filter(([, until]) => until > now);
    const next = { ...Object.fromEntries(still), [key]: Date.now() + ASK_AGAIN };
    write(askKey(tenant), next);
    setQuiet(next);
  };
  const ask = tables.filter((t) => !((quiet[t.key] ?? 0) > now));
  const free = (t: TableView) =>
    void run(async () => {
      const back = await leaveTable(client, t).finally(onChange);
      show(
        <>
          <strong>{t.label}</strong> quedó libre
        </>,
        () => void run(() => back().finally(onChange)),
      );
    });
  const all = [
    // Recepción solo ve qué mesas se desocupan: lo demás es de quien sirve.
    ...(serves ? tables : []).flatMap((t) =>
      t.orders.map((o) => ({ o, where: t.label, key: t.key })),
    ),
    ...away.map((o) => ({
      o,
      where:
        o.mode === "pickup" ? `${o.customer_name}, para llevar` : `${o.customer_name}, sin mesa`,
      key: undefined,
    })),
  ];
  const put = (o: Order, path: "attend" | "delivered" | "confirmed" | "ready") =>
    void run(async () => {
      const params = { id: o.order_id };
      if (path === "attend") await client.put("/api/orders/{id}/attend", undefined, { params });
      else if (path === "delivered" || path === "ready")
        await client
          .put(
            "/api/orders/{id}/kitchen",
            { kitchen_status: path, from: path === "ready" ? "delivered" : o.kitchen_status },
            { params },
          )
          .catch(async (e: unknown) => {
            // Otro compañero ya lo entregó: se dice quién, y la lista se pone al día.
            await onChange();
            throw e;
          });
      else await client.put("/api/orders/{id}/status", { status: "confirmed" }, { params });
      await onChange();
      if (path === "delivered")
        show(
          <>
            Pedido <strong>{o.order_number}</strong> entregado
          </>,
          () => put(o, "ready"),
        );
    });
  /** Con opciones y notas: ahí es donde alguien avisa que es alérgico. */
  const whole = (o: Order) =>
    o.items
      .map(
        (i) =>
          `${i.quantity} × ${[i.name, ...i.options.map((x) => x.choice)].join(", ")}${i.note ? ` (${i.note})` : ""}`,
      )
      .join("; ");
  const rows: {
    id: string;
    at: string;
    icon: LucideIcon;
    text: string;
    note: string;
    action: string;
    act: () => void;
    /** La otra respuesta, cuando es una pregunta. */
    later?: [string, () => void];
    loud?: boolean;
    /** Lo que el cliente escribió: se lee antes de pasarlo a la cocina. */
    said?: string;
    open?: string;
    place?: string;
  }[] = [
    ...all
      .filter(({ o }) => o.call)
      .map(({ o, where, key }) => ({
        id: `c${o.order_id}`,
        at: o.called_at!,
        icon: o.call === "bill" ? ReceiptText : BellRing,
        text: o.call === "bill" ? `${where} pide la cuenta` : `${where} llama al mesero`,
        note: [
          o.call === "bill" && o.bill_mode === "together" && "Una sola cuenta",
          o.call === "bill" && o.bill_mode === "each" && "Cada quien paga lo suyo",
          `Hace ${wait(o.called_at!, now)}`,
        ]
          .filter(Boolean)
          .join(". "),
        action: o.call === "bill" && key ? "Cobrar" : "Atendido",
        act: () => (o.call === "bill" && key ? onOpen(key) : put(o, "attend")),
        loud: true,
        open: key,
        place: filter.nameOf(o),
      })),
    ...all
      .filter(({ o }) => o.kitchen_status === "ready")
      .map(({ o, where, key }) => ({
        id: `r${o.order_id}`,
        at: o.ready_at ?? o.created_at,
        icon: HandPlatter,
        text: `Pedido ${o.order_number} listo: ${where}`,
        note: o.items.map((i) => `${i.quantity} × ${i.name}`).join(", "),
        action: "Entregar",
        act: () => put(o, "delivered"),
        open: key,
        place: filter.nameOf(o),
      })),
    ...all
      .filter(({ o }) => o.status === "pending")
      .map(({ o, where, key }) => ({
        id: `p${o.order_id}`,
        at: o.created_at,
        icon: CookingPot,
        text: `Pedido ${o.order_number} por confirmar: ${where}`,
        note: whole(o),
        said: [goneFrom(o, soldOut) && `Ya no hay ${goneFrom(o, soldOut)}`, o.notes]
          .filter(Boolean)
          .join(". "),
        action: "A cocina",
        act: () => put(o, "confirmed"),
        open: key,
        place: filter.nameOf(o),
      })),
    // Ya comieron: si nadie lo dice, la mesa sigue ocupada sin nadie.
    ...ask
      .filter((t) => t.gone)
      .map((t) => ({
        id: `g${t.key}`,
        at: t.since!,
        icon: DoorOpen,
        text: `¿Ya se fueron de ${t.label}?`,
        note: "Ya comieron y pagaron.",
        action: "Desocupar",
        act: () => free(t),
        later: ["Siguen aquí", () => hush(t.key)] as [string, () => void],
        open: t.key,
        place: filter.nameOf(t),
      })),
    ...(serves ? ask : [])
      .filter((t) => t.eating && !t.orders.some((o) => o.call))
      .map((t) => ({
        id: `e${t.key}`,
        at: t.eating!,
        icon: ReceiptText,
        text: `${t.label} recibió todo hace ${wait(t.eating!, now)}`,
        note: "Ofréceles algo más o la cuenta.",
        action: "Ver mesa",
        act: () => onOpen(t.key),
        later: ["Después", () => hush(t.key)] as [string, () => void],
        open: t.key,
        place: filter.nameOf(t),
      })),
  ];
  if (rows.length === 0) return bar || null;
  // Las mesas tienen que verse al entrar: de una cola larga, primero lo que más apura.
  const shown = more ? rows : rows.slice(0, FIRST);
  const act = (go: () => void) => {
    if (!steady.ok()) return;
    steady.hold();
    go();
  };
  return (
    <section aria-label="Por atender" className="grid gap-2">
      {error && <Notice tone="bad">{error}</Notice>}
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {shown.map((r) => (
          <li
            key={r.id}
            className={cx(
              "flex items-center gap-3 rounded-card border-2 bg-surface p-2.5 pl-3.5",
              r.loud ? "border-accent" : "border-line",
            )}
          >
            <r.icon
              aria-hidden="true"
              className={cx("size-7 shrink-0", r.loud ? "text-accent" : "text-primary")}
            />
            <button
              type="button"
              disabled={!r.open}
              onClick={() => r.open && onOpen(r.open)}
              className="min-w-0 flex-1 text-left leading-tight"
            >
              <PlaceTag name={r.place} className="mb-1" />
              <strong className="block">{r.text}</strong>
              <span className="line-clamp-3 text-sm text-muted">{r.note}</span>
              {r.said && (
                <span className="mt-1 block rounded-control bg-amber-100 px-2 py-1 font-semibold text-amber-950">
                  {r.said}
                </span>
              )}
            </button>
            <span className="grid shrink-0 gap-1">
              <Button size="sm" disabled={busy} className="min-h-12" onClick={() => act(r.act)}>
                {r.action}
              </Button>
              {r.later && (
                <Button
                  safe
                  size="sm"
                  variant="ghost"
                  className="min-h-11 px-2"
                  onClick={() => act(r.later![1])}
                >
                  {r.later[0]}
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > FIRST && (
        <Button variant="secondary" onClick={() => setMore(!more)}>
          {more ? "Ver menos" : `Ver ${rows.length - FIRST} más por atender`}
        </Button>
      )}
      {bar}
    </section>
  );
}

const reservationTone: Record<string, [string, Tone]> = {
  pending: ["Por confirmar", "warn"],
  confirmed: ["Reservada", "good"],
};

function TableDetail({
  t,
  now,
  areas,
  tables,
  serves,
  seats,
  qr,
  soldOut,
  onTake,
  onClose,
  ...props
}: LiveProps & {
  t: TableView;
  now: number;
  areas: Area[];
  /** Todas, para saber cuáles están ocupadas. */
  tables: TableView[];
  serves: boolean;
  seats: boolean;
  qr: Blob | null;
  soldOut: Set<string>;
  onTake: () => void;
  onClose: () => void;
}) {
  const { client, orders, reservations, tenant, ctx } = props;
  const [charging, setCharging] = useState(false);
  const [moving, setMoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useAction();
  const unpaid = t.orders.filter(owes);
  const served = t.orders.every((o) => o.still_seated);
  const setReservation = (id: string, status: "seated" | "completed") =>
    client.put("/api/reservations/{id}/status", { status }, { params: { id } });
  const release = (after?: () => void) =>
    void run(async () => {
      await leaveTable(client, t).finally(() =>
        Promise.all([orders.reload(), reservations.reload()]),
      );
      toast(`${t.label} quedó libre`);
      after?.();
    });
  return (
    <div className="grid grid-cols-1 gap-5">
      {t.next && t.next.reservation_id !== t.seated?.reservation_id && (
        <div className="flex flex-wrap items-center gap-3 rounded-card border-2 border-amber-500 bg-amber-50 p-4 text-amber-950">
          <p className="min-w-0 flex-1 leading-tight">
            <strong className="text-lg">{time(t.next.reserved_for)}</strong>, {t.next.customer_name}
            , {people(t.next.party_size)}
            {t.next.notes && <span className="block">{t.next.notes}</span>}
          </p>
          <Badge tone={reservationTone[t.next.status]?.[1]}>
            {reservationTone[t.next.status]?.[0]}
          </Badge>
          {seats && t.next.status === "confirmed" && !t.seated && (
            <Button
              size="sm"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await setReservation(t.next!.reservation_id, "seated");
                  await reservations.reload();
                })
              }
            >
              Ya llegó
            </Button>
          )}
        </div>
      )}
      {t.seated && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-ink/5 p-4">
          <span>
            <strong>{t.seated.customer_name}</strong>, {people(t.seated.party_size)}, desde las{" "}
            {time(t.seated.seated_at ?? t.seated.reserved_for)}
          </span>
          {seats && t.orders.length === 0 && (
            <Button size="sm" variant="secondary" busy={busy} onClick={() => release(onClose)}>
              Desocupar mesa
            </Button>
          )}
          {seats && unpaid.length > 0 && (
            <span className="text-sm text-muted">Se desocupa después de cobrar.</span>
          )}
        </p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {t.orders.length > 0 && served && (
        <div className="grid grid-cols-1 gap-3 rounded-card border border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <p className="leading-tight">
            <strong className="block text-lg">Ya pagaron y ya está todo entregado</strong>
            <span className="text-muted">Cuando se vayan, desocupa la mesa para el siguiente.</span>
          </p>
          <Button className="min-h-14 text-lg" busy={busy} onClick={() => release(onClose)}>
            Desocupar mesa
          </Button>
        </div>
      )}

      {t.orders.length > 0 && serves && (
        <>
          {unpaid.length > 0 && (
            <div className="grid grid-cols-1 gap-3 rounded-card border border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <p className="leading-tight">
                <span className="text-muted">
                  Falta cobrar{t.since && `, llevan ${wait(t.since, now)}`}
                </span>
                <strong className="block font-heading text-4xl tabular-nums">
                  {money(t.due, unpaid[0]!.currency)}
                </strong>
              </p>
              <Button className="min-h-14 text-lg sm:min-w-44" onClick={() => setCharging(true)}>
                Cobrar
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="secondary" className="px-2 sm:px-5" onClick={onTake}>
              <Plus aria-hidden="true" className="size-5" /> Agregar pedido
            </Button>
            <Button variant="secondary" className="px-2 sm:px-5" onClick={() => setMoving(!moving)}>
              Cambiar de mesa
            </Button>
          </div>
          {moving && (
            <MoveTable
              t={t}
              areas={areas}
              tables={tables}
              client={client}
              onDone={async () => {
                onClose();
                await Promise.all([orders.reload(), reservations.reload()]);
              }}
            />
          )}
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
            {t.orders.map((o) => (
              <OrderCard
                key={o.order_id}
                order={o}
                {...props}
                qr={qr}
                areas={areas}
                gone={goneFrom(o, soldOut)}
                inTable
              />
            ))}
          </div>
          {unpaid.length > 1 && (
            <Button variant="ghost" className="text-red-700" onClick={() => setLeaving(true)}>
              Se fueron: cancelar los {unpaid.length} pedidos
            </Button>
          )}
          <Sheet
            open={leaving}
            title={`¿Por qué se cancela ${t.label}?`}
            onClose={() => setLeaving(false)}
          >
            {leaving && (
              <CancelOrder
                client={client}
                orders={unpaid}
                onDone={async () => {
                  setLeaving(false);
                  await orders.reload();
                }}
              />
            )}
          </Sheet>
        </>
      )}
      {t.orders.length > 0 && !serves && (
        <p>
          {t.orders.length === 1 ? "Tiene 1 pedido" : `Tiene ${t.orders.length} pedidos`} en curso,
          desde hace {wait(t.since!, now)}.
        </p>
      )}

      {t.orders.length === 0 && (
        <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2">
          {serves && (
            <Button className="min-h-16 text-lg" onClick={onTake}>
              <Plus aria-hidden="true" className="size-6" /> Tomar pedido
            </Button>
          )}
          {seats && !t.seated && t.table && (
            <Seat
              t={t}
              client={client}
              onDone={async () => {
                await reservations.reload();
                if (!serves) onClose();
              }}
            />
          )}
        </div>
      )}

      <ChargeSheet
        open={charging}
        title={`Cuenta de ${t.label}`}
        orders={unpaid}
        client={client}
        business={tenant.display_name}
        qr={qr}
        canDiscount={does(ctx.user, "despacho")}
        onChange={orders.reload}
        onClose={() => setCharging(false)}
        after={
          t.orders.length > 0 &&
          served && (
            <Button
              variant="secondary"
              busy={busy}
              onClick={() =>
                release(() => {
                  setCharging(false);
                  onClose();
                })
              }
            >
              Ya se fueron: desocupar {t.label}
            </Button>
          )
        }
      />
    </div>
  );
}

/** Quien llega sin reserva: con un toque la mesa deja de ofrecerse en línea. */
function Seat({
  t,
  client,
  onDone,
}: {
  t: TableView;
  client: ApiClient;
  onDone: () => Promise<void>;
}) {
  const [party, setParty] = useState(Math.min(2, t.table!.seats));
  const [key] = useState(() => newKey());
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      className="grid gap-3 rounded-card border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await client
            .post("/api/reservations/walk-in", {
              request_key: key,
              table_id: t.table!.table_id,
              party_size: party,
              customer_name: name.trim(),
            })
            .catch((e: unknown) => {
              // Si otra persona la ocupó, esta hoja ya cambió sola: el aviso va por encima.
              if ((e as { code?: string }).code === "table_taken")
                toast(`Otra persona acaba de ocupar ${t.label}`, "info");
              throw cut(e);
            });
          toast(`${t.label}: ${people(party)}`);
          await onDone();
        });
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">Llegaron sin reserva</span>
        <Stepper label="Personas" value={party} min={1} max={50} onChange={setParty} />
      </div>
      {party > t.table!.seats && (
        <Notice tone="warn">La mesa es de {people(t.table!.seats)}: faltarán sillas.</Notice>
      )}
      <TextField
        label="A nombre de (opcional)"
        maxLength={120}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" variant="secondary" busy={busy}>
        Sentar aquí
      </Button>
    </form>
  );
}

function MoveTable({
  t,
  areas,
  tables,
  client,
  onDone,
}: {
  t: TableView;
  areas: Area[];
  tables: TableView[];
  client: ApiClient;
  onDone: () => Promise<void>;
}) {
  const [to, setTo] = useState("");
  const [stay, setStay] = useState<string[]>([]);
  const [joining, setJoining] = useState(false);
  const { busy, error, run } = useAction();
  const options = areas.filter((a) => a.location_id === t.location_id);
  const going = t.orders.filter((o) => !stay.includes(o.order_id));
  const all = going.length === t.orders.length;
  const target = tables.find((x) => x.label === to && x.location_id === t.location_id);
  const taken = !!target && (target.orders.length > 0 || !!target.seated);
  const move = () =>
    void run(async () => {
      setJoining(false);
      await client.post("/api/orders/move", {
        order_ids: going.map((o) => o.order_id),
        table_label: to,
      });
      // Si se cambia todo el grupo a una mesa libre, su reserva va con ellos.
      const moved =
        all && t.seated && target?.table && !target.seated
          ? await client
              .put(
                "/api/reservations/{id}/table",
                { table_id: target.table.table_id },
                { params: { id: t.seated.reservation_id } },
              )
              .then(
                () => true,
                () => false,
              )
          : !t.seated || !all;
      toast(
        moved
          ? all
            ? `Ahora están en ${to}`
            : `Pasó a ${to}`
          : `La cuenta pasó a ${to}. Libera ${t.label} cuando se levanten`,
        moved ? "good" : "info",
      );
      await onDone();
    });
  return (
    <form
      className="grid gap-3 rounded-control bg-ink/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (taken) setJoining(true);
        else move();
      }}
    >
      {t.orders.length > 1 && (
        <fieldset className="grid">
          <legend className="font-semibold">¿Qué pedidos se pasan?</legend>
          {t.orders.map((o) => (
            <label
              key={o.order_id}
              className="flex min-h-12 cursor-pointer items-center gap-3 leading-tight"
            >
              <input
                type="checkbox"
                className="size-6 shrink-0"
                checked={!stay.includes(o.order_id)}
                onChange={(e) =>
                  setStay(
                    e.target.checked ? stay.filter((x) => x !== o.order_id) : [...stay, o.order_id],
                  )
                }
              />
              <span className="line-clamp-2 min-w-0">
                <strong>{o.order_number}.</strong> {o.customer_name},{" "}
                {o.items.map((i) => i.name).join(", ")}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <SelectField label="¿A qué mesa?" required value={to} onChange={(e) => setTo(e.target.value)}>
        <option value="">Elige</option>
        <TableOptions
          areas={options}
          skip={t.label}
          busy={tables
            .filter((x) => x.location_id === t.location_id && (x.orders.length || x.seated))
            .map((x) => x.label)}
        />
      </SelectField>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button
        type="submit"
        busy={busy}
        disabled={!to || going.length === 0}
        className="justify-self-start"
      >
        {all
          ? "Pasar todo"
          : going.length === 1
            ? "Pasar 1 pedido"
            : `Pasar ${going.length} pedidos`}
      </Button>
      <Confirm
        open={joining}
        title={`${to} está ocupada`}
        yes="Sí, juntarlas"
        no="Elegir otra mesa"
        onYes={move}
        onNo={() => setJoining(false)}
      >
        {target?.due
          ? `Ya debe ${money(target.due, target.orders[0]?.currency)}. Quedaría una sola cuenta.`
          : "Hay gente sentada ahí. Quedarían en la misma mesa."}
      </Confirm>
    </form>
  );
}

export function TableOptions({
  areas,
  skip,
  busy = [],
}: {
  areas: Area[];
  skip?: string;
  /** Las que tienen gente ahora. */
  busy?: string[];
}): ReactNode {
  return areas.map((a) => (
    <optgroup key={a.area_id} label={a.name}>
      {a.tables
        .filter((x) => x.is_active && x.label !== skip)
        .map((x) => (
          <option key={x.table_id} value={x.label}>
            {x.label}
            {busy.includes(x.label) && ", ocupada"}
          </option>
        ))}
    </optgroup>
  ));
}
