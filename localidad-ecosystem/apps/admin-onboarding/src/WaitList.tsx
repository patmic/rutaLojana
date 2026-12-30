import type { ApiClient, Area, Reservation } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Notice,
  Sheet,
  Stepper,
  TextField,
  toast,
  useAction,
} from "@localidad/design-system";
import { normalizePhone, people, validPhone, newKey } from "@localidad/site-kit";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { LiveProps } from "./Business";
import { useNow } from "./live";
import { PickTable, spotsFor } from "./PickTable";
import { PlaceField, type PlaceFilterState } from "./places";
import { cut } from "./shared";
import { useSteady, useUndo } from "./undo";

/** Quien lleva más que esto ya no está en la puerta. */
const GONE = 6 * 60 * 60_000;

function since(iso: string, now: number) {
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}

/** La lista de espera: quien llegó sin reserva y todavía no tiene mesa. */
export function WaitList({
  client,
  filter,
  reservations,
  orders,
  areas,
}: {
  client: ApiClient;
  filter: PlaceFilterState;
  reservations: LiveProps["reservations"];
  orders: LiveProps["orders"];
  areas: Area[];
}) {
  const now = useNow();
  const [adding, setAdding] = useState(false);
  const [seating, setSeating] = useState<Reservation>();
  const { busy, error, run, setError } = useAction();
  const undo = useUndo();
  const steady = useSteady();
  const all = reservations.data ?? [];
  const waiting = all
    .filter(
      (r) =>
        r.status === "waiting" &&
        now - new Date(r.reserved_for).getTime() < GONE &&
        filter.shows(r),
    )
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));
  const set = (r: Reservation, status: Reservation["status"], table_id?: string) =>
    client.put(
      "/api/reservations/{id}/status",
      { status, ...(table_id && { table_id }) },
      { params: { id: r.reservation_id } },
    );
  const sit = (r: Reservation, table_id?: string) =>
    void run(async () => {
      await set(r, "seated", table_id);
      setSeating(undefined);
      await reservations.reload();
      steady.hold();
    });
  const leave = (r: Reservation) =>
    void run(async () => {
      await set(r, "cancelled");
      await reservations.reload();
      steady.hold();
      undo.show(`${r.customer_name} se fue`, () => {
        void set(r, "waiting")
          .then(reservations.reload)
          .catch((e: Error) => toast(e.message, "info"));
      });
    });
  return (
    <section
      aria-label="Esperando mesa"
      className={cx("grid gap-3", waiting.length > 0 && "basis-full")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {waiting.length > 0 && (
          <h2 className="text-xl font-bold">
            Esperando mesa{" "}
            <span className="text-base font-normal text-muted">
              {waiting.length === 1 ? "1 grupo" : `${waiting.length} grupos`}
            </span>
          </h2>
        )}
        <Button variant="secondary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" className="size-5" /> Anotar grupo
        </Button>
      </div>
      {error && !seating && <Notice tone="bad">{error}</Notice>}
      {waiting.length > 0 && (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
          {waiting.map((r) => (
            <li key={r.reservation_id} className="flex flex-wrap items-center gap-3 py-3">
              <p className="min-w-0 flex-1 text-lg">
                <strong>{r.customer_name}</strong>, {people(r.party_size)}
                <span className="block text-base text-muted">
                  {[since(r.reserved_for, now), r.location_name].filter(Boolean).join(", ")}
                </span>
              </p>
              <Button
                disabled={busy}
                onClick={() => {
                  if (!steady.ok()) return;
                  setError(undefined);
                  const tables = spotsFor(r, areas, orders.data ?? [], all, now);
                  if (tables.length) setSeating(r);
                  else sit(r);
                }}
              >
                Sentar
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => steady.ok() && leave(r)}>
                Se fue
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={!!seating}
        title="¿En qué mesa los sientas?"
        autosave
        onClose={() => setSeating(undefined)}
      >
        {seating && (
          <PickTable
            party={seating}
            areas={areas}
            orders={orders.data ?? []}
            reservations={all}
            busy={busy}
            error={error}
            onPick={(t) => sit(seating, t.table_id)}
          />
        )}
      </Sheet>
      <Sheet open={adding} title="Anotar un grupo" onClose={() => setAdding(false)}>
        {adding && (
          <NewGroup
            client={client}
            filter={filter}
            onDone={async () => {
              setAdding(false);
              await reservations.reload();
            }}
          />
        )}
      </Sheet>
      {undo.bar}
    </section>
  );
}

function NewGroup({
  client,
  filter,
  onDone,
}: {
  client: ApiClient;
  filter: PlaceFilterState;
  onDone: () => Promise<void>;
}) {
  const [key] = useState(() => newKey());
  const [place, setPlace] = useState(filter.current);
  const [party, setParty] = useState(2);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const { busy, error, run, setError } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const number = phone.trim() ? normalizePhone(phone) : "";
    if (number && !validPhone(number))
      return setError("Revisa el celular: le falta o le sobra un número.");
    void run(async () => {
      await client
        .post("/api/reservations/walk-in", {
          request_key: key,
          table_id: null,
          location_id: place,
          party_size: party,
          customer_name: name.trim(),
          customer_phone: number,
        })
        .catch((e: unknown) => {
          throw cut(e);
        });
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <PlaceField places={filter.places} value={place} onChange={setPlace} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">Personas</span>
        <Stepper label="Personas" value={party} min={1} max={50} onChange={setParty} />
      </div>
      <TextField
        label="Nombre (opcional)"
        maxLength={120}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label="Celular (opcional)"
        type="tel"
        placeholder="099 123 4567"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy}>
        Anotar grupo
      </Button>
    </form>
  );
}
