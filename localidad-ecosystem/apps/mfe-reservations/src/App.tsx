import { duration, type Reservation, type ReservationStatus } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  cx,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  Stepper,
  TextArea,
  useAction,
  useAsync,
  type Tone,
} from "@localidad/design-system";
import { MotionProvider, Reveal } from "@localidad/motion-kit";
import { useClient, useLive, useSession, type MfeProps } from "@localidad/site-kit";
import { useMemo, useState } from "react";
import "./styles.css";

const statusText: Record<ReservationStatus, [string, Tone]> = {
  pending: ["Por confirmar", "warn"],
  confirmed: ["Confirmada", "good"],
  seated: ["En el local", "good"],
  completed: ["Terminada", "neutral"],
  cancelled: ["Cancelada", "neutral"],
  no_show: ["No asistió", "neutral"],
};

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export default function App({ session }: MfeProps) {
  const { customer } = useSession(session);
  const client = useClient(session, "mfe-reservations");
  const days = useMemo(
    () =>
      Array.from({ length: 21 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return d;
      }),
    [],
  );
  const [date, setDate] = useState(iso(days[0]!));
  const [people, setPeople] = useState(2);
  const [slot, setSlot] = useState<string>();
  const [notes, setNotes] = useState("");
  const [done, setDone] = useState<Reservation>();
  const { busy, error, run, setError } = useAction();

  const day = useAsync(
    () => client.get("/api/reservations/availability", { query: { date } }),
    [client, date],
  );
  const mine = useAsync(
    () => (customer ? client.get("/api/reservations/mine") : Promise.resolve([])),
    [client, customer?.access_token],
  );
  // Los cupos cambian mientras otras personas reservan.
  useLive(client, "/api/reservations/stream", () => {
    void day.reload();
    void mine.reload();
  });

  const zone = day.data?.timezone ?? "America/Guayaquil";
  const time = (s: string) =>
    new Date(s).toLocaleTimeString("es-EC", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  const longDate = (s: string) =>
    new Date(s).toLocaleDateString("es-EC", {
      timeZone: zone,
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  const selected = day.data?.slots.find((s) => s.starts_at === slot);
  const enough = !!selected && selected.available >= people;

  const reserve = async () => {
    if (!selected) return;
    if (!(await session.requireCustomer("Entra para confirmar tu reserva."))) return;
    await run(async () => {
      setDone(
        await client.post("/api/reservations", {
          reserved_for: selected.starts_at,
          party_size: people,
          notes: notes.trim(),
        }),
      );
      setSlot(undefined);
      setNotes("");
      await mine.reload();
    });
    void day.reload();
  };

  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-6">
        <Card className="grid grid-cols-1 gap-5">
          <div>
            <h3 className="mb-2 font-bold">Día</h3>
            <div
              role="group"
              aria-label="Día"
              className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
            >
              {days.map((d) => (
                <button
                  key={iso(d)}
                  type="button"
                  aria-pressed={iso(d) === date}
                  aria-label={d.toLocaleDateString("es-EC", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                  onClick={() => {
                    setDate(iso(d));
                    setSlot(undefined);
                    setDone(undefined);
                    setError(undefined);
                  }}
                  className={cx(
                    "grid min-w-14 shrink-0 justify-items-center rounded-control border px-2 py-2",
                    iso(d) === date ? "border-primary bg-primary text-on-primary" : "border-line",
                  )}
                >
                  <span className="text-sm">
                    {d.toLocaleDateString("es-EC", { weekday: "short" })}
                  </span>
                  <span className="text-xl font-bold tabular-nums">{d.getDate()}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">Personas</h3>
            <Stepper
              label="Personas"
              value={people}
              min={1}
              max={day.data?.max_party_size ?? 10}
              onChange={setPeople}
            />
          </div>
          <div>
            <h3 className="font-bold">Hora</h3>
            <p className="mb-2 text-muted">
              {!!day.data?.min_notice_minutes &&
                `Reserva con al menos ${duration(day.data.min_notice_minutes)} de anticipación.`}
            </p>
            {day.error && !day.data ? (
              <LoadError error={day.error} retry={day.reload} />
            ) : !day.data ? (
              <Skeleton className="h-12" />
            ) : day.data.slots.length === 0 ? (
              <Empty title="No hay turnos este día">Prueba con otra fecha.</Empty>
            ) : (
              <div role="group" aria-label="Hora" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {day.data.slots.map((s) => (
                  <button
                    key={s.starts_at}
                    type="button"
                    disabled={s.available < people}
                    aria-pressed={slot === s.starts_at}
                    onClick={() => {
                      setSlot(s.starts_at);
                      setDone(undefined);
                      setError(undefined);
                    }}
                    className={cx(
                      "grid min-h-14 content-center justify-items-center rounded-control border disabled:opacity-45",
                      slot === s.starts_at
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line",
                    )}
                  >
                    <span className="text-lg font-bold tabular-nums">{time(s.starts_at)}</span>
                    <span className="text-sm">
                      {s.available === 0 ? "Lleno" : `${s.available} cupos`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {selected && (
            <TextArea
              label="Notas para el negocio (opcional)"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}
          {error && <Notice tone="bad">{error}</Notice>}
          {done && (
            <Notice tone="good">
              Listo, pediste mesa para {done.party_size} el {longDate(done.reserved_for)} a las{" "}
              {time(done.reserved_for)}. El negocio la confirmará.
            </Notice>
          )}
          <Button busy={busy} disabled={!enough} onClick={() => void reserve()}>
            {selected ? `Reservar a las ${time(selected.starts_at)}` : "Elige una hora"}
          </Button>
        </Card>

        {customer && !!mine.data?.length && (
          <div>
            <h3 className="mb-3 text-xl font-bold">Mis reservas</h3>
            <ul className="grid gap-3">
              {mine.data.map((r, i) => {
                const [text, tone] = statusText[r.status];
                const canCancel =
                  (r.status === "pending" || r.status === "confirmed") &&
                  new Date(r.reserved_for) > new Date();
                return (
                  <li key={r.reservation_id}>
                    <Reveal index={i}>
                      <Card className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold first-letter:uppercase">
                            {longDate(r.reserved_for)}, {time(r.reserved_for)}
                          </p>
                          <p className="text-muted">
                            {r.party_size === 1 ? "1 persona" : `${r.party_size} personas`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={tone}>{text}</Badge>
                          {canCancel && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  await client.post(
                                    "/api/reservations/mine/{id}/cancel",
                                    undefined,
                                    { params: { id: r.reservation_id } },
                                  );
                                  await mine.reload();
                                })
                              }
                            >
                              Cancelar
                            </Button>
                          )}
                        </div>
                      </Card>
                    </Reveal>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </MotionProvider>
  );
}
