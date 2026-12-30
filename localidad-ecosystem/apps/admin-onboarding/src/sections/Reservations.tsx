import {
  whatsappUrl,
  type ApiClient,
  type Area,
  type Reservation,
  type ReservationSettings,
  type ReservationStatus,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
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
import { longDate, normalizePhone, people, reservationStatus, time } from "@localidad/site-kit";
import { MessageCircle, Plus, ScanQrCode } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { HoursEditor } from "../HoursEditor";
import { PlaceField, PlaceFilter, usePlaceFilter, type PlaceFilterState } from "../places";
import { ReadCode } from "../ReadCode";
import { isoDay, Panel, Title } from "../shared";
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

export function Reservations(props: LiveProps) {
  const { client, tenant, ctx, reservations } = props;
  const [tab, setTab] = useState<"next" | "past" | "tables" | "hours">("next");
  const [adding, setAdding] = useState(false);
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
      {tab === "next" && (
        <Agenda
          list={reservations}
          filter={filter}
          client={client}
          business={tenant.display_name}
          areas={areas.data ?? []}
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
          <NewReservation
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
    </div>
  );
}

/** Reservas agrupadas por día y en orden de llegada. */
function Agenda({
  list,
  filter,
  client,
  business,
  areas,
}: {
  list: LiveProps["reservations"];
  filter: PlaceFilterState;
  client: ApiClient;
  business: string;
  areas: Area[];
}) {
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  const all = list.data.filter(isLive);
  const live = all.filter(filter.shows);
  if (live.length === 0)
    return (
      <Empty title="No hay reservas próximas">Las que hagan en tu página aparecen aquí.</Empty>
    );
  const days = [...new Set(live.map(dayOf))].sort();
  return (
    <div className="grid gap-8">
      {days.map((day) => {
        const mine = live
          .filter((r) => dayOf(r) === day)
          .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));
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
            <ul className="grid gap-3">
              {mine.map((r) => (
                <li key={r.reservation_id}>
                  <ReservationRow
                    r={r}
                    others={all}
                    client={client}
                    business={business}
                    areas={areas}
                    onChange={list.reload}
                  />
                </li>
              ))}
            </ul>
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
  onChange,
}: {
  r: Reservation;
  others: Reservation[];
  client: ApiClient;
  business: string;
  areas: Area[];
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [text, tone] = reservationStatus[r.status];
  const mine = areas.filter((a) => a.location_id === r.location_id);
  const taken = busyTables(r, others);
  const params = { id: r.reservation_id };
  // Que llegó o que no vino se sabe el mismo día, no antes.
  const early = r.status === "confirmed" && dayOf(r) > isoDay();
  const options = (actions[r.status] ?? []).filter(([s]) => !early || s === "cancelled");
  return (
    <article
      className={cx(
        "grid gap-x-5 gap-y-3 rounded-card border border-line bg-surface p-4 md:grid-cols-[5.5rem_minmax(0,1fr)_auto] md:items-center",
        r.status === "pending" && "border-amber-400",
      )}
    >
      <p className="flex items-center justify-between gap-3 text-2xl font-bold tabular-nums md:block">
        {time(r.reserved_for)}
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
        {mine.some((a) => a.tables.length > 0) && (
          <label className="mt-2 inline-flex items-center gap-2">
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
              className="min-h-11 rounded-control border border-line bg-surface px-3 font-semibold"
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
                        {taken.has(t.table_id) && ", ocupada"}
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
            onClick={() =>
              void run(async () => {
                await client.put("/api/reservations/{id}/status", { status }, { params });
                await onChange();
              })
            }
          >
            {label}
          </Button>
        ))}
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

/** Reserva de alguien que llama o pasa por el local. Queda confirmada. */
function NewReservation({
  client,
  filter,
  areas: all,
  onDone,
}: {
  client: ApiClient;
  filter: PlaceFilterState;
  areas: Area[];
  onDone: (r: Reservation) => Promise<void>;
}) {
  const [place, setPlace] = useState(filter.current);
  const areas = all.filter((a) => a.location_id === place);
  const [date, setDate] = useState(() => isoDay());
  const [slot, setSlot] = useState("");
  const [party, setParty] = useState(2);
  const [table, setTable] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const { busy, error, run } = useAction();
  const day = useAsync(
    () =>
      client.get("/api/reservations/availability", {
        query: { date, ...(place && { location: place }) },
      }),
    [client, date, place],
  );
  const chosen = day.data?.slots.find((s) => s.starts_at === slot);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await onDone(
        await client.post("/api/reservations", {
          reserved_for: slot,
          party_size: party,
          notes: notes.trim(),
          customer_name: name.trim(),
          customer_phone: normalizePhone(phone),
          table_id: table || null,
          location_id: place,
        }),
      );
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <PlaceField
        places={filter.places}
        value={place}
        onChange={(id) => {
          setPlace(id);
          setSlot("");
          setTable("");
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">Personas</span>
        <Stepper
          label="Personas"
          value={party}
          min={1}
          max={day.data?.max_party_size ?? 10}
          onChange={setParty}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Día"
          type="date"
          required
          min={isoDay()}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setSlot("");
            setTable("");
          }}
        />
        <SelectField
          label="Hora"
          required
          value={slot}
          onChange={(e) => {
            setSlot(e.target.value);
            setTable("");
          }}
        >
          <option value="">{day.data?.slots.length === 0 ? "Sin turnos" : "Elige"}</option>
          {day.data?.slots.map((s) => (
            <option key={s.starts_at} value={s.starts_at} disabled={s.available < party}>
              {time(s.starts_at)}
              {s.available < party ? ", lleno" : ""}
            </option>
          ))}
        </SelectField>
      </div>
      {chosen && areas.some((a) => a.tables.length > 0) && (
        <SelectField label="Mesa" value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">Asignar después</option>
          {areas.map((a) => (
            <optgroup key={a.area_id} label={a.name}>
              {a.tables
                .filter(
                  (t) =>
                    t.is_active && t.seats >= party && !chosen.taken_tables.includes(t.table_id),
                )
                .map((t) => (
                  <option key={t.table_id} value={t.table_id}>
                    {t.label}, {t.seats} puestos
                  </option>
                ))}
            </optgroup>
          ))}
        </SelectField>
      )}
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
      <TextField
        label="Nota (opcional)"
        maxLength={300}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={!slot}>
        Anotar reserva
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
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setF(await client.put("/api/reservations/settings", f));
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
