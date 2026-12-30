import {
  money,
  whatsappUrl,
  type ApiClient,
  type Area,
  type Order,
  type Reservation,
  type ReservationSettings,
  type ReservationStatus,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Confirm,
  cx,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  Stepper,
  Tabs,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import {
  localPhone,
  longDate,
  normalizePhone,
  people,
  reservationStatus,
  time,
  validPhone,
  newKey,
} from "@localidad/site-kit";
import { MessageCircle, Plus, ScanQrCode } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { floorOf } from "../floor";
import { HoursEditor } from "../HoursEditor";
import { useNow } from "../live";
import { PickTable, spotsFor } from "../PickTable";
import { PlaceField, PlaceFilter, usePlaceFilter, type PlaceFilterState } from "../places";
import { ReadCode } from "../ReadCode";
import { cut, isoDay, Panel, Title } from "../shared";
import { useSteady, useUndo } from "../undo";
import { WaitList } from "../WaitList";
import { Spaces } from "./Spaces";

const actions: Partial<Record<ReservationStatus, [ReservationStatus, string][]>> = {
  pending: [
    ["confirmed", "Confirmar"],
    ["cancelled", "Rechazar"],
  ],
  confirmed: [
    ["seated", "Ya llegó"],
    ["no_show", "No vino"],
    ["cancelled", "Cancelar"],
  ],
  seated: [["completed", "Ya se fue"]],
};
const isLive = (r: Reservation) =>
  r.status === "pending" || r.status === "confirmed" || r.status === "seated";
const noon = (day: string) => `${day}T12:00:00-05:00`;
const dayOf = (r: Reservation) => isoDay(new Date(r.reserved_for));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Estados a los que se llega con un toque y que se pueden deshacer. */
const undone: Partial<Record<ReservationStatus, string>> = {
  cancelled: "cancelada",
  no_show: "no vino",
  completed: "ya se fue",
};
type Offer = (text: string, back: () => void) => void;

export function Reservations(props: LiveProps) {
  const { client, tenant, ctx, reservations } = props;
  const [tab, setTab] = useState<"next" | "past" | "tables" | "hours">("next");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Reservation>();
  const undo = useUndo();
  const steady = useSteady();
  const [reading, setReading] = useState(false);
  const filter = usePlaceFilter(tenant, ctx.user);
  const areas = useAsync(() => client.get("/api/reservations/areas"), [client]);
  const manager = ctx.user.role !== "tenant_staff";
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <>
            {tenant.modules.includes("loyalty") && (
              <Button variant="secondary" onClick={() => setReading(true)}>
                <ScanQrCode aria-hidden="true" className="size-5" /> Leer QR
              </Button>
            )}
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="size-5" /> Anotar reserva
            </Button>
          </>
        }
      >
        Reservas
      </Title>
      <Tabs
        label="Reservas"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "next", label: "Agenda" },
          { key: "past", label: "Pasadas" },
          ...(manager
            ? ([
                { key: "tables", label: "Mesas" },
                { key: "hours", label: "Horario y cupos" },
              ] as const)
            : []),
        ]}
      />
      {(tab === "next" || tab === "past") && <PlaceFilter filter={filter} />}
      {tab === "next" && !areas.loading && (
        <WaitList
          client={client}
          filter={filter}
          reservations={reservations}
          orders={props.orders}
          areas={areas.data ?? []}
        />
      )}
      {/* Sin las mesas, "Ya llegó" sentaría sin preguntar en cuál. */}
      {tab === "next" && areas.loading && <Skeleton className="h-40" />}
      {tab === "next" && !areas.loading && (
        <Agenda
          list={reservations}
          filter={filter}
          client={client}
          business={tenant.display_name}
          areas={areas.data ?? []}
          orders={props.orders.data ?? []}
          onEdit={setEditing}
          offer={undo.show}
          steady={steady}
        />
      )}
      {tab === "past" && <Past client={client} filter={filter} />}
      {tab === "tables" && <Spaces client={client} tenant={tenant} areas={areas} />}
      {tab === "hours" && <Settings client={client} />}
      <Sheet
        open={reading}
        title="Llegó un cliente"
        autosave
        onClose={() => setReading(false)}
        wide
      >
        {reading && <ReadCode {...props} />}
      </Sheet>
      <Sheet open={adding} title="Anotar una reserva" onClose={() => setAdding(false)}>
        {adding && (
          <ReservationForm
            client={client}
            filter={filter}
            areas={areas.data ?? []}
            onDone={async (r) => {
              setAdding(false);
              toast(`Anotada para el ${longDate(r.reserved_for)}`);
              await reservations.reload();
            }}
          />
        )}
      </Sheet>
      <Sheet open={!!editing} title="Cambiar la reserva" onClose={() => setEditing(undefined)}>
        {editing && (
          <ReservationForm
            key={editing.reservation_id}
            current={editing}
            client={client}
            filter={filter}
            areas={areas.data ?? []}
            onDone={async (r) => {
              setEditing(undefined);
              toast(`Cambiada: ${longDate(r.reserved_for)}, ${time(r.reserved_for)}`);
              await reservations.reload();
            }}
          />
        )}
      </Sheet>
      {undo.bar}
    </div>
  );
}

/** Lo que hay que atender primero, y después cada día en orden de llegada. */
function Agenda({
  list,
  filter,
  client,
  business,
  areas,
  orders,
  onEdit,
  offer,
  steady,
}: {
  list: LiveProps["reservations"];
  filter: PlaceFilterState;
  client: ApiClient;
  business: string;
  areas: Area[];
  orders: Order[];
  onEdit: (r: Reservation) => void;
  offer: Offer;
  steady: ReturnType<typeof useSteady>;
}) {
  const now = useNow();
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  const all = list.data.filter(isLive);
  const live = all
    .filter(filter.shows)
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));
  if (live.length === 0)
    return (
      <Empty title="No hay reservas próximas">Las que hagan en tu página aparecen aquí.</Empty>
    );
  const pending = live.filter((r) => r.status === "pending");
  // Quien se atrasó hasta una hora sigue a la vista.
  const soon = live.filter(
    (r) => r.status === "confirmed" && Math.abs(new Date(r.reserved_for).getTime() - now) <= HOUR,
  );
  const top = new Set([...pending, ...soon]);
  const days = [...new Set(live.filter((r) => !top.has(r)).map(dayOf))];
  const rows = (items: Reservation[], showDay?: boolean) => (
    <ul className="grid gap-3">
      {items.map((r) => (
        <li key={r.reservation_id}>
          <ReservationRow
            r={r}
            others={list.data!}
            client={client}
            business={business}
            areas={areas}
            orders={orders}
            showDay={showDay}
            onEdit={onEdit}
            offer={offer}
            steady={steady}
            onChange={list.reload}
          />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="grid gap-8">
      {pending.length > 0 && (
        <section aria-label="Por confirmar">
          <h2 className="mb-3 text-xl font-bold">Por confirmar</h2>
          {rows(pending, true)}
        </section>
      )}
      {soon.length > 0 && (
        <section aria-label="En la próxima hora">
          <h2 className="mb-3 text-xl font-bold">En la próxima hora</h2>
          {rows(soon, true)}
        </section>
      )}
      {days.map((day) => {
        const mine = live.filter((r) => dayOf(r) === day);
        return (
          <section key={day} aria-label={longDate(noon(day))}>
            <h2 className="mb-3 flex flex-wrap items-baseline gap-x-3 text-xl font-bold">
              <span className="inline-block first-letter:uppercase">
                {day === isoDay() ? "Hoy" : longDate(noon(day))}
              </span>
              <span className="text-base font-normal text-muted">
                {people(mine.reduce((n, r) => n + r.party_size, 0))} en total
              </span>
            </h2>
            {rows(mine.filter((r) => !top.has(r)))}
          </section>
        );
      })}
    </div>
  );
}

/** Mesas que otra reserva tiene a la misma hora. */
const busyTables = (r: Reservation, others: Reservation[]) =>
  new Set(
    others
      .filter(
        (o) =>
          o.reservation_id !== r.reservation_id &&
          isLive(o) &&
          o.reserved_for < (r.ends_at ?? r.reserved_for) &&
          (o.ends_at ?? o.reserved_for) > r.reserved_for,
      )
      .map((o) => o.table_id),
  );

export function ReservationRow({
  r,
  others,
  client,
  business,
  areas,
  orders = [],
  showDay,
  onEdit,
  offer,
  steady,
  onChange,
}: {
  r: Reservation;
  others: Reservation[];
  client: ApiClient;
  business: string;
  areas: Area[];
  orders?: Order[];
  /** La fila está fuera de su día: dice cuál es. */
  showDay?: boolean;
  onEdit?: (r: Reservation) => void;
  /** Quien muestra la lista ofrece "Deshacer"; la fila puede desaparecer antes. */
  offer?: Offer;
  steady?: ReturnType<typeof useSteady>;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run, setError } = useAction();
  const own = useUndo();
  const ownSteady = useSteady();
  const guard = steady ?? ownSteady;
  const now = useNow();
  const [picking, setPicking] = useState(false);
  const [debt, setDebt] = useState<string>();
  const [text, tone] = reservationStatus[r.status];
  const mine = areas.filter((a) => a.location_id === r.location_id);
  const taken = busyTables(r, others);
  const params = { id: r.reservation_id };
  // Que llegó o que no vino se sabe el mismo día, no antes.
  const early = r.status === "confirmed" && dayOf(r) > isoDay();
  const options = (actions[r.status] ?? []).filter(([s]) => !early || s === "cancelled");
  // Dentro de una hora importa quién está ahora en cada mesa.
  const busyNow = new Set(
    r.status !== "seated" &&
      dayOf(r) === isoDay() &&
      new Date(r.reserved_for).getTime() - now <= HOUR
      ? spotsFor(r, mine, orders, others, now)
          .filter((s) => !s.free)
          .map((s) => s.table.table_id)
      : [],
  );
  const put = (status: ReservationStatus, table_id?: string) =>
    client.put(
      "/api/reservations/{id}/status",
      { status, ...(table_id && { table_id }) },
      { params },
    );
  const change = (status: ReservationStatus, table_id?: string) =>
    void run(async () => {
      const before = r.status;
      try {
        await put(status, table_id);
      } catch (e) {
        // Alguien se sentó ahí primero: se elige otra.
        if ((e as { code?: string }).code === "table_taken" && status === "seated")
          setPicking(mine.some((a) => a.tables.length > 0));
        throw e;
      }
      setPicking(false);
      await onChange();
      guard.hold();
      const done = undone[status];
      if (done)
        (offer ?? own.show)(`${r.customer_name}: ${done}`, () => {
          void put(before)
            .then(onChange)
            .catch((e: Error) => toast(e.message, "info"));
        });
    });
  const act = (status: ReservationStatus) => {
    if (!guard.ok()) return;
    setError(undefined);
    if (status === "seated") {
      const spots = spotsFor(r, mine, orders, others, Date.now());
      if (spots.length && !spots.some((s) => s.free && s.table.table_id === r.table_id))
        return setPicking(true);
    }
    if (status === "completed") {
      const table = floorOf(mine, orders, others, Date.now())
        .flatMap((room) => room.tables)
        .find((t) => t.table && t.table.table_id === r.table_id);
      if (table?.due)
        return setDebt(`La ${table.label} debe ${money(table.due, table.orders[0]!.currency)}`);
    }
    change(status);
  };
  return (
    <article
      className={cx(
        "grid gap-x-5 gap-y-3 rounded-card border border-line bg-surface p-4 md:grid-cols-[5.5rem_minmax(0,1fr)_auto] md:items-center",
        r.status === "pending" && "border-amber-400",
      )}
    >
      <p className="flex items-center justify-between gap-3 text-2xl font-bold tabular-nums md:block">
        <span>
          {time(r.reserved_for)}
          {showDay && (
            <span className="block text-base font-semibold first-letter:uppercase">
              {dayOf(r) === isoDay() ? "Hoy" : longDate(r.reserved_for)}
            </span>
          )}
        </span>
        <span className="md:hidden">
          <Badge tone={tone}>{text}</Badge>
        </span>
      </p>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong className="text-lg">{r.customer_name}</strong>
          <span>{people(r.party_size)}</span>
          <span className="hidden md:inline">
            <Badge tone={tone}>{text}</Badge>
          </span>
        </p>
        {r.location_name && <p className="font-semibold">{r.location_name}</p>}
        {r.notes && <p className="text-muted">{r.notes}</p>}
        {r.status === "seated" && (
          <p className="text-muted">En la mesa desde las {time(r.seated_at ?? r.reserved_for)}</p>
        )}
        {mine.some((a) => a.tables.length > 0) && (
          <label className="mt-2 flex max-w-full items-center gap-2">
            <span className="text-muted">Mesa</span>
            <select
              value={r.table_id ?? ""}
              disabled={busy}
              onChange={(e) =>
                void run(async () => {
                  await client.put(
                    "/api/reservations/{id}/table",
                    { table_id: e.target.value || null },
                    { params },
                  );
                  await onChange();
                })
              }
              className="min-h-11 min-w-0 rounded-control border border-line bg-surface px-3 font-semibold"
            >
              <option value="">Sin asignar</option>
              {mine.map((a) => (
                <optgroup key={a.area_id} label={a.name}>
                  {a.tables
                    .filter((t) => t.is_active || t.table_id === r.table_id)
                    .map((t) => (
                      <option
                        key={t.table_id}
                        value={t.table_id}
                        disabled={
                          t.table_id !== r.table_id &&
                          (t.seats < r.party_size || taken.has(t.table_id))
                        }
                      >
                        {t.label}, {t.seats} puestos
                        {busyNow.has(t.table_id)
                          ? ", ocupada ahora"
                          : taken.has(t.table_id) && ", ocupada"}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {error && (
          <div className="mt-2">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {options.map(([status, label], i) => (
          <Button
            key={status}
            size="sm"
            variant={i === 0 && !early ? "primary" : "ghost"}
            disabled={busy}
            onClick={() => act(status)}
          >
            {label}
          </Button>
        ))}
        {onEdit && (r.status === "pending" || r.status === "confirmed") && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => guard.ok() && onEdit(r)}>
            Cambiar
          </Button>
        )}
        {r.customer_phone && (
          <a
            className={buttonClass("secondary", "sm", "px-3")}
            target="_blank"
            rel="noreferrer"
            aria-label={`Escribir a ${r.customer_name} por WhatsApp`}
            href={whatsappUrl(
              r.customer_phone,
              `Hola ${r.customer_name}, te escribimos de ${business} por tu reserva del ${longDate(r.reserved_for)} a las ${time(r.reserved_for)}.`,
            )}
          >
            <MessageCircle aria-hidden="true" className="size-5" />
          </a>
        )}
      </div>
      <Confirm
        open={!!debt}
        title={debt ?? ""}
        yes="Ya se fue"
        no="Volver"
        onYes={() => {
          setDebt(undefined);
          change("completed");
        }}
        onNo={() => setDebt(undefined)}
      />
      <Sheet
        open={picking}
        title="¿En qué mesa los sientas?"
        autosave
        onClose={() => setPicking(false)}
      >
        {picking && (
          <PickTable
            party={r}
            areas={mine}
            orders={orders}
            reservations={others}
            busy={busy}
            error={error}
            onPick={(t) => change("seated", t.table_id)}
          />
        )}
      </Sheet>
      {own.bar}
    </article>
  );
}

function Past({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  const list = useAsync(
    () => client.get("/api/reservations", { query: { past: "true" } }),
    [client],
  );
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  if (list.data.length === 0) return <Empty title="Aún no hay reservas pasadas" />;
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
      {list.data.filter(filter.shows).map((r) => {
        const [text, tone] = reservationStatus[r.status];
        return (
          <li key={r.reservation_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
            <span className="w-56 first-letter:uppercase">
              {longDate(r.reserved_for)}, {time(r.reserved_for)}
            </span>
            <span className="min-w-0 flex-1">
              <strong>{r.customer_name}</strong>, {people(r.party_size)}
              {r.table_label && `, ${r.table_label}`}
              {r.location_name && `, ${r.location_name}`}
            </span>
            <Badge tone={tone}>{text}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Reserva de alguien que llama o pasa por el local: queda confirmada. Con \`current\`, cambia
 * una que ya existe sin tocar su estado.
 */
function ReservationForm({
  current,
  client,
  filter,
  areas: all,
  onDone,
}: {
  current?: Reservation;
  client: ApiClient;
  filter: PlaceFilterState;
  areas: Area[];
  onDone: (r: Reservation) => Promise<void>;
}) {
  const [key] = useState(() => newKey());
  const [place, setPlace] = useState(current ? current.location_id : filter.current);
  const areas = all.filter((a) => a.location_id === place);
  const [date, setDate] = useState(() => (current ? dayOf(current) : isoDay()));
  const [slot, setSlot] = useState(current?.reserved_for ?? "");
  const [party, setParty] = useState(current?.party_size ?? 2);
  const [table, setTable] = useState(current?.table_id ?? "");
  const [name, setName] = useState(current?.customer_name ?? "");
  const [phone, setPhone] = useState(current ? localPhone(current.customer_phone) : "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const { busy, error, run, setError } = useAction();
  // Los datos de quien reservó con su cuenta son suyos.
  const account = !!current?.customer_email;
  const day = useAsync(
    () =>
      client.get("/api/reservations/availability", {
        query: { date, ...(place && { location: place }) },
      }),
    [client, date, place],
  );
  const same = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime();
  const chosen = day.data?.slots.find((s) => !!slot && same(s.starts_at, slot));
  // Su hora de ahora vale aunque ya no sea un turno.
  const unlisted =
    current &&
    day.data &&
    date === dayOf(current) &&
    !day.data.slots.some((s) => same(s.starts_at, current.reserved_for));
  const kept = !!current && !!slot && same(slot, current.reserved_for);
  /** Los cupos que quedan sin contar la reserva que se está cambiando. */
  const left = (s: { starts_at: string; ends_at: string; available: number }) =>
    s.available +
    (current &&
    new Date(current.reserved_for) < new Date(s.ends_at) &&
    new Date(current.ends_at ?? current.reserved_for) > new Date(s.starts_at)
      ? current.party_size
      : 0);
  const fits = areas.map((a) => ({
    ...a,
    tables: a.tables.filter(
      (t) =>
        (kept && t.table_id === current.table_id) ||
        (t.is_active && t.seats >= party && !chosen?.taken_tables.includes(t.table_id)),
    ),
  }));
  const hasTables = areas.some((a) => a.tables.length > 0);
  // La mesa elegida deja de valer si a esa hora o para ese grupo ya no sirve.
  const picked =
    chosen && !fits.some((a) => a.tables.some((t) => t.table_id === table)) ? "" : table;
  const empty =
    day.data?.slots.length === 0 && !unlisted
      ? date > isoDay(Date.now() + day.data.max_days_ahead * DAY)
        ? "Todavía no se puede reservar tan lejos"
        : date === isoDay()
          ? "Ya no quedan turnos hoy"
          : "Ese día está cerrado"
      : undefined;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const number = account ? phone : normalizePhone(phone);
    if (!account && !validPhone(number))
      return setError("Revisa el celular: le falta o le sobra un número.");
    const body = {
      reserved_for: slot,
      party_size: party,
      notes: notes.trim(),
      customer_name: name.trim(),
      customer_phone: number,
      table_id: picked || null,
    };
    void run(async () => {
      const sent = current
        ? client.put("/api/reservations/{id}", body, {
            params: { id: current.reservation_id },
          })
        : client.post("/api/reservations", { ...body, location_id: place, request_key: key });
      await onDone(
        await sent.catch((e: unknown) => {
          throw cut(e);
        }),
      );
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      {!current && (
        <PlaceField
          places={filter.places}
          value={place}
          onChange={(id) => {
            setPlace(id);
            setSlot("");
            setTable("");
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">Personas</span>
        <Stepper
          label="Personas"
          value={party}
          min={1}
          max={Math.max(day.data?.max_party_size ?? 10, current?.party_size ?? 0)}
          onChange={setParty}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Día"
          type="date"
          required
          min={current && dayOf(current) < isoDay() ? dayOf(current) : isoDay()}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setSlot("");
          }}
        />
        <SelectField
          label="Hora"
          required
          value={chosen?.starts_at ?? slot}
          onChange={(e) => setSlot(e.target.value)}
        >
          <option value="">{empty ? "Sin turnos" : "Elige"}</option>
          {unlisted && <option value={current.reserved_for}>{time(current.reserved_for)}</option>}
          {day.data?.slots.map((s) => {
            const full = left(s) < party && !(current && same(s.starts_at, current.reserved_for));
            return (
              <option key={s.starts_at} value={s.starts_at} disabled={full}>
                {time(s.starts_at)}
                {full ? ", lleno" : ""}
              </option>
            );
          })}
        </SelectField>
      </div>
      {empty && <Notice tone="warn">{empty}</Notice>}
      {chosen && hasTables && !fits.some((a) => a.tables.length > 0) && (
        <Notice tone="warn">Ninguna mesa es para {party}. Anótala y junta mesas ese día.</Notice>
      )}
      {(chosen || kept) && hasTables && (
        <SelectField label="Mesa" value={picked} onChange={(e) => setTable(e.target.value)}>
          <option value="">Asignar después</option>
          {fits.map((a) => (
            <optgroup key={a.area_id} label={a.name}>
              {a.tables.map((t) => (
                <option key={t.table_id} value={t.table_id}>
                  {t.label}, {t.seats} puestos
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
      )}
      {account ? (
        <p>
          <strong>{name}</strong> reservó con su cuenta: su nombre y su celular no se cambian aquí.
        </p>
      ) : (
        <>
          <TextField
            label="Nombre"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Celular"
            type="tel"
            required
            placeholder="099 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </>
      )}
      <TextField
        label="Nota (opcional)"
        maxLength={300}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={!slot}>
        {current ? "Guardar cambios" : "Anotar reserva"}
      </Button>
    </form>
  );
}

function Settings({ client }: { client: ApiClient }) {
  const loaded = useAsync(() => client.get("/api/reservations/settings"), [client]);
  if (loaded.error && !loaded.data) return <LoadError error={loaded.error} retry={loaded.reload} />;
  if (!loaded.data) return <Skeleton className="h-60" />;
  return <SettingsForm client={client} value={loaded.data} />;
}

function SettingsForm({ client, value }: { client: ApiClient; value: ReservationSettings }) {
  const [f, setF] = useState(value);
  // Sin un valor propio, los turnos empiezan cuando termina el anterior.
  const [own, setOwn] = useState(value.start_every !== value.slot_minutes);
  const every = own ? f.start_every : f.slot_minutes;
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setF(await client.put("/api/reservations/settings", { ...f, start_every: every }));
      toast("Horario de reservas guardado");
    });
  };
  const number = (
    key:
      | "capacity_per_slot"
      | "max_party_size"
      | "slot_minutes"
      | "min_notice_minutes"
      | "max_days_ahead",
  ) => ({
    type: "number",
    required: true,
    value: f[key],
    onChange: (e: { target: { value: string } }) =>
      setF((x) => ({ ...x, [key]: Number(e.target.value) })),
  });
  return (
    <form onSubmit={submit} className="grid gap-4">
      <Panel title="Cuándo se puede reservar">
        <HoursEditor
          value={f.opening_hours}
          onChange={(opening_hours) => setF({ ...f, opening_hours })}
        />
      </Panel>
      <Panel title="Cupos">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField
            label="Minutos por turno"
            hint="Cuánto dura una mesa ocupada."
            min={15}
            step={5}
            {...number("slot_minutes")}
          />
          <SelectField
            label="Un turno empieza cada"
            value={every}
            onChange={(e) => {
              setOwn(true);
              setF((x) => ({ ...x, start_every: Number(e.target.value) }));
            }}
          >
            {[...new Set([15, 30, 60, value.start_every, every])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n} minutos
                </option>
              ))}
          </SelectField>
          <TextField
            label="Personas por turno"
            hint="Entre todas las mesas."
            min={1}
            {...number("capacity_per_slot")}
          />
          <TextField label="Máximo por reserva" min={1} {...number("max_party_size")} />
          <TextField
            label="Anticipación mínima, en minutos"
            hint="No aplica a las que anotas tú."
            min={0}
            {...number("min_notice_minutes")}
          />
          <TextField
            label="Días hacia adelante"
            hint="Hasta cuándo pueden reservar."
            min={1}
            max={365}
            {...number("max_days_ahead")}
          />
        </div>
      </Panel>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="justify-self-start">
        Guardar horario y cupos
      </Button>
    </form>
  );
}
