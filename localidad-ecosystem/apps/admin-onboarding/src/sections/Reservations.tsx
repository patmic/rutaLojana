import {
  duration,
  whatsappUrl,
  type ApiClient,
  type Reservation,
  type ReservationSettings,
  type ReservationStatus,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Skeleton,
  Switch,
  Tabs,
  TextField,
  useAction,
  useAsync,
  useReadOnly,
  type Tone,
} from "@localidad/design-system";
import { useLive } from "@localidad/site-kit";
import { MessageCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { dateTime, type SectionProps } from "../shared";

const statusText: Record<ReservationStatus, [string, Tone]> = {
  pending: ["Por confirmar", "warn"],
  confirmed: ["Confirmada", "good"],
  seated: ["En el local", "primary"],
  completed: ["Terminada", "neutral"],
  cancelled: ["Cancelada", "neutral"],
  no_show: ["No asistió", "neutral"],
};
const actions: Partial<Record<ReservationStatus, [ReservationStatus, string][]>> = {
  pending: [
    ["confirmed", "Confirmar"],
    ["cancelled", "Cancelar"],
  ],
  confirmed: [
    ["seated", "Ya llegó"],
    ["no_show", "No asistió"],
    ["cancelled", "Cancelar"],
  ],
  seated: [["completed", "Terminar"]],
};

export function Reservations({ client, tenant }: SectionProps) {
  const [tab, setTab] = useState<"next" | "past" | "hours">("next");
  const list = useAsync(
    () => client.get("/api/reservations", { query: tab === "past" ? { past: "true" } : {} }),
    [client, tab === "past"],
  );
  const settings = useAsync(() => client.get("/api/reservations/settings"), [client]);
  useLive(client, "/api/reservations/stream", () => void list.reload());
  return (
    <div className="grid grid-cols-1 gap-4">
      <Tabs
        label="Reservas"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "next", label: "Próximas" },
          { key: "past", label: "Pasadas" },
          { key: "hours", label: "Horario y cupos" },
        ]}
      />
      {tab === "hours" ? (
        settings.error && !settings.data ? (
          <LoadError error={settings.error} retry={settings.reload} />
        ) : settings.data ? (
          <SettingsForm client={client} value={settings.data} />
        ) : (
          <Skeleton className="h-60" />
        )
      ) : list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : list.data.length === 0 ? (
        <Empty title={tab === "next" ? "No hay reservas próximas" : "No hay reservas pasadas"} />
      ) : (
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {list.data.map((r) => (
            <li key={r.reservation_id}>
              <ReservationCard
                r={r}
                client={client}
                business={tenant.display_name}
                zone={settings.data?.timezone}
                onChange={list.reload}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReservationCard({
  r,
  client,
  business,
  zone,
  onChange,
}: {
  r: Reservation;
  client: ApiClient;
  business: string;
  zone?: string;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [text, tone] = statusText[r.status];
  const when = dateTime(r.reserved_for, zone);
  return (
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{when}</h2>
        <Badge tone={tone}>{text}</Badge>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p>
          <strong>{r.customer_name}</strong>,{" "}
          {r.party_size === 1 ? "1 persona" : `${r.party_size} personas`}
        </p>
        <a
          className={buttonClass("secondary", "md", "px-3")}
          target="_blank"
          rel="noreferrer"
          aria-label={`Escribir a ${r.customer_name} por WhatsApp`}
          href={whatsappUrl(
            r.customer_phone,
            `Hola ${r.customer_name}, te escribimos de ${business} por tu reserva del ${when}.`,
          )}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </a>
      </div>
      {r.notes && <p className="rounded-control bg-ink/5 px-3 py-2">{r.notes}</p>}
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {actions[r.status]?.map(([status, label], i) => (
          <Button
            key={status}
            variant={i === 0 ? "primary" : "ghost"}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await client.put(
                  "/api/reservations/{id}/status",
                  { status },
                  { params: { id: r.reservation_id } },
                );
                await onChange();
              })
            }
          >
            {label}
          </Button>
        ))}
      </div>
    </Card>
  );
}

const notices = [0, 30, 60, 120, 180, 360, 720, 1440, 2880];

const days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

function SettingsForm({ client, value }: { client: ApiClient; value: ReservationSettings }) {
  const readOnly = useReadOnly();
  const [f, setF] = useState(value);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const change = (next: Partial<ReservationSettings>) => {
    setF((x) => ({ ...x, ...next }));
    setSaved(false);
  };
  const setDay = (key: string, hours?: string[]) => {
    const { [key]: _, ...rest } = f.opening_hours;
    change({ opening_hours: hours ? { ...rest, [key]: hours } : rest });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setF(await client.put("/api/reservations/settings", f));
      setSaved(true);
    });
  };
  const number = (key: "capacity_per_slot" | "max_party_size" | "slot_minutes") => ({
    type: "number",
    required: true,
    value: f[key] || "",
    onChange: (e: { target: { value: string } }) => change({ [key]: Number(e.target.value) }),
  });
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Personas por turno" min={1} {...number("capacity_per_slot")} />
          <TextField label="Máximo por reserva" min={1} {...number("max_party_size")} />
          <TextField label="Minutos por turno" min={15} step={5} {...number("slot_minutes")} />
          <SelectField
            label="Anticipación mínima"
            hint="Vale para los clientes."
            fieldClass="sm:col-span-3"
            value={f.min_notice_minutes}
            onChange={(e) => change({ min_notice_minutes: Number(e.target.value) })}
          >
            {[...new Set([...notices, f.min_notice_minutes])]
              .sort((a, b) => a - b)
              .map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? "Sin mínimo" : duration(m)}
                </option>
              ))}
          </SelectField>
        </div>
        <ul className="divide-y divide-line">
          {days.map((day, i) => {
            const key = String(i + 1);
            const hours = f.opening_hours[key];
            return (
              <li key={key} className="grid gap-2 py-2 sm:grid-cols-[12rem_1fr] sm:items-center">
                <Switch
                  label={day}
                  checked={!!hours}
                  onChange={(on) => setDay(key, on ? ["12:00", "21:00"] : undefined)}
                />
                {hours && (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      disabled={readOnly}
                      required
                      aria-label={`${day}, abre`}
                      value={hours[0]}
                      onChange={(e) => setDay(key, [e.target.value, hours[1]!])}
                      className="min-h-11 rounded-control border border-line px-3 text-base"
                    />
                    <span>a</span>
                    <input
                      type="time"
                      disabled={readOnly}
                      required
                      aria-label={`${day}, cierra`}
                      value={hours[1]}
                      onChange={(e) => setDay(key, [hours[0]!, e.target.value])}
                      className="min-h-11 rounded-control border border-line px-3 text-base"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error && <Notice tone="bad">{error}</Notice>}
        {saved && <Notice tone="good">Horario guardado.</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar horario
        </Button>
      </form>
    </Card>
  );
}
