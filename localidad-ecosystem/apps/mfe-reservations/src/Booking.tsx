import { openState, type ApiClient, type Reservation, type Slot } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  Stepper,
  TextArea,
  useAction,
  useAsync,
} from "@localidad/design-system";
import {
  cut,
  longDate,
  wasCut,
  people as peopleText,
  time,
  type SiteSession,
  newKey,
} from "@localidad/site-kit";
import { TablePicker, type TableChoice } from "@localidad/viewer-kit";
import { MapPin } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const DAY = 86_400_000;
/** Fecha "AAAA-MM-DD" en Loja, sin importar la zona del celular. */
const isoDay = (at: number) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
const noon = (iso: string) => new Date(`${iso}T12:00:00-05:00`).toISOString();

type Step = "time" | "table" | "confirm";

/** Una pregunta a la vez. Lo ya respondido queda arriba y se puede cambiar. */
export function Booking({
  session,
  client,
  version,
  fixedPlace,
  onDone,
}: {
  session: SiteSession;
  client: ApiClient;
  /** Cambia cuando alguien reserva o cancela. */
  version: number;
  /** Se reserva para un pedido, que ya tiene su local. */
  fixedPlace?: boolean;
  onDone: (r: Reservation) => void;
}) {
  const [step, setStep] = useState<Step>("time");
  const [people, setPeople] = useState(2);
  const [date, setDate] = useState(() => isoDay(Date.now()));
  const [slotStart, setSlotStart] = useState<string>();
  const [table, setTable] = useState<TableChoice>();
  const [notes, setNotes] = useState("");
  const { busy, error, run, setError } = useAction();

  const { place } = session;
  const day = useAsync(async () => {
    const found = await client.get("/api/reservations/availability", {
      query: { date, ...(place.id && { location: place.id }) },
    });
    if (!place.id) return found;
    // Los turnos son del negocio: en otro local, solo mientras está abierto.
    const open = (at: string) => openState(place.opening_hours, new Date(at))?.open ?? true;
    return { ...found, slots: found.slots.filter((s) => open(s.starts_at)) };
  }, [client, date, place]);
  const spaces = useAsync(
    async () =>
      (await client.get("/api/reservations/spaces")).filter((a) => a.location_id === place.id),
    [client, place],
  );
  useEffect(() => {
    if (version > 0) void day.reload();
  }, [version, day.reload]);

  // Si hoy ya no hay horas, se empieza por el primer día que sí tenga.
  const searching = useRef(true);
  useEffect(() => {
    if (!searching.current || !day.data) return;
    const next = new Date(noon(date)).getTime() + DAY;
    const last = Date.now() + Math.min(day.data.max_days_ahead, 7) * DAY;
    if (day.data.slots.some((s) => s.available >= people) || next > last) searching.current = false;
    else setDate(isoDay(next));
  }, [day.data]);

  const hasTables = !!spaces.data?.some((a) => a.tables.length > 0);
  const slot = day.data?.slots.find((s) => s.starts_at === slotStart);
  // Alguien pudo ganar la mesa o el turno mientras se decidía.
  // Tras un corte, quien la tiene puede ser esta misma reserva: se deja repetir, y el servidor dice.
  const [unsure, setUnsure] = useState(false);
  const taken = !unsure && !!table?.id && !!slot?.taken_tables.includes(table.id);
  const full = !unsure && !!slot && slot.available < people;

  const go = (next: Step) => {
    setError(undefined);
    setUnsure(false);
    setStep(next);
  };
  const top = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    top.current?.scrollIntoView({ block: "nearest" });
    top.current?.focus({ preventScroll: true });
  }, [step]);

  const key = useRef<{ body: string; key: string }>(undefined);
  const reserve = async () => {
    if (!slot) return go("time");
    if (!(await session.requireCustomer("Entra para confirmar tu reserva."))) return;
    let made: Reservation | undefined;
    await run(async () => {
      const body = {
        reserved_for: slot.starts_at,
        party_size: people,
        notes: notes.trim(),
        table_id: table?.id ?? null,
        location_id: place.id,
      };
      // La misma reserva repetida tras un corte es una sola; otra hora ya es otra.
      const written = JSON.stringify(body);
      if (key.current?.body !== written) key.current = { body: written, key: newKey() };
      made = await client
        .post("/api/reservations", { ...body, request_key: key.current.key })
        .catch((e: unknown) => {
          setUnsure(wasCut(e));
          throw cut(e);
        });
    });
    if (made) onDone(made);
    else void day.reload();
  };

  const order: Step[] = ["time", ...(hasTables ? ["table" as const] : []), "confirm"];
  const at = order.indexOf(step);
  const answered = (s: Step) => order.indexOf(s) < at;

  return (
    <div className="grid grid-cols-1 gap-6">
      {session.manyPlaces && !fixedPlace && (
        <button
          type="button"
          onClick={() => session.ask("place")}
          className="press flex min-h-14 items-center gap-3 rounded-control border border-line bg-surface px-4 text-left"
        >
          <MapPin aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate text-[1.05rem] font-semibold">
            En {place.name}
          </span>
          <span className="font-semibold underline">Cambiar</span>
        </button>
      )}
      {answered("time") && slot && (
        <ul className="divide-y divide-line border-y border-line">
          <Answer onChange={() => go("time")}>
            {peopleText(people)}, {dayLabel(date)} a las {time(slot.starts_at)}
          </Answer>
          {answered("table") && hasTables && (
            <Answer onChange={() => go("table")}>{table?.label ?? "Cualquier mesa"}</Answer>
          )}
        </ul>
      )}
      <div ref={top} tabIndex={-1} className="scroll-mt-24 outline-none">
        {step === "time" && (
          <div className="grid grid-cols-1 gap-5">
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
              <p className="text-[1.1rem] font-semibold">¿Cuántos van?</p>
              <Stepper
                label="Personas"
                value={people}
                min={1}
                max={day.data?.max_party_size ?? 10}
                onChange={(n) => {
                  setPeople(n);
                  setTable(undefined);
                }}
              />
            </div>
            <Days
              value={date}
              count={(day.data?.max_days_ahead ?? 14) + 1}
              onChange={(d) => {
                searching.current = false;
                setDate(d);
                setSlotStart(undefined);
                setTable(undefined);
              }}
            />
            {day.error && !day.data ? (
              <LoadError error={day.error} retry={day.reload} />
            ) : !day.data ? (
              <Skeleton className="h-40" />
            ) : (
              <Times
                slots={day.data.slots}
                people={people}
                value={slotStart}
                onOtherDay={() => {
                  setDate(isoDay(new Date(noon(date)).getTime() + DAY));
                  setSlotStart(undefined);
                }}
                onChange={(s) => {
                  setSlotStart(s.starts_at);
                  setTable(undefined);
                  go(hasTables ? "table" : "confirm");
                }}
              />
            )}
          </div>
        )}
        {step === "table" && slot && (
          <Question title="¿Qué mesa prefieres?">
            <TablePicker
              areas={spaces.data!}
              people={people}
              taken={slot.taken_tables}
              value={taken ? undefined : table}
              onChange={setTable}
              onNext={(t) => {
                setTable(t);
                go("confirm");
              }}
            />
          </Question>
        )}
        {step === "confirm" && slot && (
          <Question title="¿Todo bien?">
            <p className="mb-5 text-xl leading-snug">
              {hasTables ? "Mesa" : "Reserva"} para <strong>{peopleText(people)}</strong> el{" "}
              <strong>{longDate(slot.starts_at)}</strong> a las{" "}
              <strong>{time(slot.starts_at)}</strong>
              {session.manyPlaces && (
                <>
                  {" "}
                  en <strong>{place.name}</strong>
                </>
              )}
              {table?.id && (
                <>
                  , en <strong>{table.label}</strong>
                </>
              )}
              .
            </p>
            <TextArea
              label="Algo que deban saber (opcional)"
              placeholder={
                hasTables
                  ? "Vamos con un bebé, es un cumpleaños…"
                  : "Qué necesitas, para ir preparados…"
              }
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="mt-6 grid gap-3">
              {(taken || full) && !error && (
                <Notice tone="warn">
                  {taken
                    ? "Alguien acaba de reservar esa mesa. Elige otra."
                    : "Esa hora se acaba de llenar. Elige otra."}
                </Notice>
              )}
              {error && <Notice tone="bad">{error}</Notice>}
              {taken || full ? (
                <Button
                  className="press min-h-14 text-[1.1rem]"
                  onClick={() => go(full ? "time" : "table")}
                >
                  {full ? "Elegir otra hora" : "Elegir otra mesa"}
                </Button>
              ) : (
                <Button
                  busy={busy}
                  className="press min-h-14 text-[1.1rem]"
                  onClick={() => void reserve()}
                >
                  {hasTables ? "Reservar mi mesa" : "Confirmar mi reserva"}
                </Button>
              )}
              <p className="text-center text-muted">No se paga nada por reservar.</p>
            </div>
          </Question>
        )}
      </div>
    </div>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="transition-[opacity,transform] duration-300 ease-ui starting:translate-y-3 starting:opacity-0 motion-reduce:starting:translate-y-0">
      <h3 className="mb-4 text-[clamp(1.7rem,7.5vw,2.25rem)] leading-none">{title}</h3>
      {children}
    </div>
  );
}

function Answer({ onChange, children }: { onChange: () => void; children: ReactNode }) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-3">
      <span className="text-lg font-semibold first-letter:uppercase">{children}</span>
      <Button variant="ghost" size="sm" className="-mr-3 underline" onClick={onChange}>
        Cambiar
      </Button>
    </li>
  );
}

function dayLabel(date: string) {
  if (date === isoDay(Date.now())) return "hoy";
  if (date === isoDay(Date.now() + DAY)) return "mañana";
  return longDate(noon(date));
}

function Days({
  value,
  count,
  onChange,
}: {
  value: string;
  count: number;
  onChange: (d: string) => void;
}) {
  const days = useMemo(
    () => Array.from({ length: Math.min(count, 60) }, (_, i) => isoDay(Date.now() + i * DAY)),
    [count],
  );
  const part = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Date(noon(d)).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil", ...o });
  return (
    <div
      role="group"
      aria-label="Día"
      className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
    >
      {days.map((d, i) => (
        <button
          key={d}
          type="button"
          aria-pressed={d === value}
          aria-label={longDate(noon(d))}
          onClick={() => onChange(d)}
          className={cx(
            "press grid min-h-19 min-w-16 shrink-0 snap-start scroll-ml-4 content-center justify-items-center rounded-[min(var(--rl-radius),1rem)] border transition-[scale,background-color,border-color] duration-200",
            d === value ? "border-primary bg-primary text-on-primary" : "border-line bg-surface",
          )}
        >
          <span className="font-semibold first-letter:uppercase">
            {i === 0 ? "Hoy" : i === 1 ? "Mañana" : part(d, { weekday: "short" }).replace(".", "")}
          </span>
          <span className="font-heading text-[1.7rem] leading-none tabular-nums">
            {part(d, { day: "numeric" })}
          </span>
          <span className="text-sm">{part(d, { month: "short" }).replace(".", "")}</span>
        </button>
      ))}
    </div>
  );
}

function Times({
  slots,
  people,
  value,
  onChange,
  onOtherDay,
}: {
  slots: Slot[];
  people: number;
  value: string | undefined;
  onChange: (s: Slot) => void;
  onOtherDay: () => void;
}) {
  const free = slots.filter((s) => s.available >= people);
  if (free.length === 0)
    return (
      <Empty title={slots.length ? "Ya no hay lugar ese día" : "Ese día no se reserva"}>
        <Button variant="secondary" className="mt-3" onClick={onOtherDay}>
          Ver el día siguiente
        </Button>
      </Empty>
    );
  const parts: [string, Slot[]][] = [
    ["En la mañana", slots.filter((s) => time(s.starts_at) < "12:00")],
    [
      "En la tarde",
      slots.filter((s) => time(s.starts_at) >= "12:00" && time(s.starts_at) < "18:00"),
    ],
    ["En la noche", slots.filter((s) => time(s.starts_at) >= "18:00")],
  ];
  return (
    <div className="grid gap-4">
      {parts.map(
        ([name, list]) =>
          list.length > 0 && (
            <div key={name} role="group" aria-label={name}>
              <p className="mb-1.5 text-[0.95rem] font-semibold text-muted">{name}</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {list.map((s) => {
                  const full = s.available < people;
                  return (
                    <button
                      key={s.starts_at}
                      type="button"
                      disabled={full}
                      aria-label={full ? `${time(s.starts_at)}, lleno` : undefined}
                      aria-pressed={s.starts_at === value}
                      onClick={() => onChange(s)}
                      className={cx(
                        "press grid min-h-12 content-center justify-items-center rounded-[min(var(--rl-radius),0.8rem)] border",
                        s.starts_at === value
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface",
                        full && "border-dashed bg-transparent text-muted",
                      )}
                    >
                      <span
                        className={cx(
                          "text-[1.05rem] font-bold tabular-nums",
                          full && "line-through",
                        )}
                      >
                        {time(s.starts_at)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ),
      )}
    </div>
  );
}
