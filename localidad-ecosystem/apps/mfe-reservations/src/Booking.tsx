import type { ApiClient, Reservation, Slot } from "@localidad/api-sdk";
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
import { longDate, people as peopleText, time, type SiteSession } from "@localidad/site-kit";
import { TablePicker, type TableChoice } from "@localidad/viewer-kit";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const DAY = 86_400_000;
/** Fecha "AAAA-MM-DD" en Loja, sin importar la zona del celular. */
const isoDay = (at: number) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
const noon = (iso: string) => new Date(`${iso}T12:00:00-05:00`).toISOString();

type Step = "people" | "time" | "table" | "confirm";

/** Una pregunta a la vez. Lo ya respondido queda arriba y se puede cambiar. */
export function Booking({
  session,
  client,
  version,
  onDone,
}: {
  session: SiteSession;
  client: ApiClient;
  /** Cambia cuando alguien reserva o cancela. */
  version: number;
  onDone: (r: Reservation) => void;
}) {
  const [step, setStep] = useState<Step>("people");
  const [people, setPeople] = useState(2);
  const [date, setDate] = useState(() => isoDay(Date.now()));
  const [slotStart, setSlotStart] = useState<string>();
  const [table, setTable] = useState<TableChoice>();
  const [notes, setNotes] = useState("");
  const { busy, error, run, setError } = useAction();

  const day = useAsync(
    () => client.get("/api/reservations/availability", { query: { date } }),
    [client, date],
  );
  const spaces = useAsync(() => client.get("/api/reservations/spaces"), [client]);
  useEffect(() => {
    if (version > 0) void day.reload();
  }, [version, day.reload]);

  const hasTables = !!spaces.data?.some((a) => a.tables.length > 0);
  const slot = day.data?.slots.find((s) => s.starts_at === slotStart);
  // Alguien pudo ganar la mesa o el turno mientras se decidía.
  const taken = !!table?.id && !!slot?.taken_tables.includes(table.id);
  const full = !!slot && slot.available < people;

  const go = (next: Step) => {
    setError(undefined);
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

  const reserve = async () => {
    if (!slot) return go("time");
    if (!(await session.requireCustomer("Entra para confirmar tu reserva."))) return;
    let made: Reservation | undefined;
    await run(async () => {
      made = await client.post("/api/reservations", {
        reserved_for: slot.starts_at,
        party_size: people,
        notes: notes.trim(),
        table_id: table?.id ?? null,
      });
    });
    if (made) onDone(made);
    else void day.reload();
  };

  const order: Step[] = ["people", "time", ...(hasTables ? ["table" as const] : []), "confirm"];
  const at = order.indexOf(step);
  const answered = (s: Step) => order.indexOf(s) < at;

  return (
    <div className="grid grid-cols-1 gap-6">
      {answered("people") && (
        <ul className="divide-y divide-line border-y border-line">
          <Answer onChange={() => go("people")}>
            {peopleText(people)}, {dayLabel(date)}
          </Answer>
          {answered("time") && slot && (
            <Answer onChange={() => go("time")}>A las {time(slot.starts_at)}</Answer>
          )}
          {answered("table") && hasTables && (
            <Answer onChange={() => go("table")}>{table?.label ?? "Cualquier mesa"}</Answer>
          )}
        </ul>
      )}
      <div ref={top} tabIndex={-1} className="scroll-mt-24 outline-none">
        {step === "people" && (
          <Question title="¿Cuántos van?">
            <div className="mb-8">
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
            <h3 className="mb-3 text-2xl font-bold">¿Qué día?</h3>
            <Days
              value={date}
              count={(day.data?.max_days_ahead ?? 14) + 1}
              onChange={(d) => {
                setDate(d);
                setSlotStart(undefined);
                setTable(undefined);
              }}
            />
            <Button className="mt-8 min-h-16 w-full text-lg" onClick={() => go("time")}>
              Ver las horas
            </Button>
          </Question>
        )}
        {step === "time" && (
          <Question title="¿A qué hora?">
            {day.error && !day.data ? (
              <LoadError error={day.error} retry={day.reload} />
            ) : !day.data ? (
              <Skeleton className="h-40" />
            ) : (
              <Times
                slots={day.data.slots}
                people={people}
                value={slotStart}
                onOtherDay={() => go("people")}
                onChange={(s) => {
                  setSlotStart(s.starts_at);
                  setTable(undefined);
                  go(hasTables ? "table" : "confirm");
                }}
              />
            )}
          </Question>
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
                <Button className="min-h-16 text-lg" onClick={() => go(full ? "time" : "table")}>
                  {full ? "Elegir otra hora" : "Elegir otra mesa"}
                </Button>
              ) : (
                <Button busy={busy} className="min-h-16 text-lg" onClick={() => void reserve()}>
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
      <h3 className="mb-4 text-2xl font-bold">{title}</h3>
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
      className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
    >
      {days.map((d, i) => (
        <button
          key={d}
          type="button"
          aria-pressed={d === value}
          aria-label={longDate(noon(d))}
          onClick={() => onChange(d)}
          className={cx(
            "grid min-h-22 min-w-20 shrink-0 content-center justify-items-center rounded-card border transition-[transform,background-color,border-color] duration-150 ease-ui active:scale-[0.96]",
            d === value ? "border-primary bg-primary text-on-primary" : "border-line bg-surface",
          )}
        >
          <span className="font-semibold first-letter:uppercase">
            {i === 0 ? "Hoy" : i === 1 ? "Mañana" : part(d, { weekday: "short" }).replace(".", "")}
          </span>
          <span className="text-2xl font-bold tabular-nums leading-tight">
            {part(d, { day: "numeric" })}
          </span>
          <span className="text-sm opacity-80">{part(d, { month: "short" }).replace(".", "")}</span>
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
          Elegir otro día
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
    <div className="grid gap-6">
      {parts.map(
        ([name, list]) =>
          list.length > 0 && (
            <div key={name} role="group" aria-label={name}>
              <p className="mb-2 font-semibold text-muted">{name}</p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {list.map((s) => {
                  const full = s.available < people;
                  return (
                    <button
                      key={s.starts_at}
                      type="button"
                      disabled={full}
                      aria-pressed={s.starts_at === value}
                      onClick={() => onChange(s)}
                      className={cx(
                        "grid min-h-16 content-center justify-items-center rounded-control border transition-[transform,background-color,border-color] duration-150 ease-ui active:scale-[0.96]",
                        s.starts_at === value
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface",
                        full && "border-dashed bg-transparent text-muted",
                      )}
                    >
                      <span
                        className={cx("text-xl font-bold tabular-nums", full && "line-through")}
                      >
                        {time(s.starts_at)}
                      </span>
                      {full && <span className="text-sm">Lleno</span>}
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
