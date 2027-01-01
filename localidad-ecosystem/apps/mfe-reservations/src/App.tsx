import type { Reservation } from "@localidad/api-sdk";
import { Badge, Button, LoadError, Notice, useAction, useAsync } from "@localidad/design-system";
import { MotionProvider } from "@localidad/motion-kit";
import {
  isFulfilled,
  isUpcoming,
  longDate,
  people,
  reservationStatus,
  time,
  useClient,
  useLive,
  useSession,
  type MfeProps,
} from "@localidad/site-kit";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";
import { Booking } from "./Booking";
import { RateVisit } from "./RateVisit";
import "./styles.css";

export default function App({ session, onReserved }: MfeProps) {
  const { customer } = useSession(session);
  const client = useClient(session, "mfe-reservations");
  const mine = useAsync(
    () => (customer ? client.get("/api/reservations/mine") : Promise.resolve([])),
    [client, customer?.access_token],
  );
  const [version, setVersion] = useState(0);
  const [done, setDone] = useState<Reservation>();
  // Los cupos cambian mientras otras personas reservan.
  useLive(client, "/api/reservations/stream", () => {
    setVersion((v) => v + 1);
    void mine.reload();
  });
  const visited = mine.data
    ?.filter(isFulfilled)
    .sort((a, b) => b.reserved_for.localeCompare(a.reserved_for))[0];
  const upcoming = (mine.data ?? [])
    .filter(isUpcoming)
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));

  if (onReserved)
    return (
      <Booking session={session} client={client} version={version} fixedPlace onDone={onReserved} />
    );
  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-10">
        {visited && (
          <RateVisit
            key={customer?.access_token}
            business={session.site.display_name}
            client={client}
            visit={visited}
          />
        )}
        {done ? (
          <Confirmation
            reservation={done}
            onAnother={() => setDone(undefined)}
            onOrder={
              session.has("orders")
                ? () => {
                    session.useReservation(done);
                    location.hash = session.cart.length ? "pedido" : "carta";
                  }
                : undefined
            }
          />
        ) : (
          <Booking
            // Cada local tiene sus mesas y sus cupos.
            key={session.location}
            session={session}
            client={client}
            version={version}
            onDone={(r) => {
              setDone(r);
              scrollTo({ top: 0, behavior: "smooth" });
              void mine.reload();
            }}
          />
        )}
        {customer && mine.error && !mine.data && (
          <LoadError error={mine.error} retry={mine.reload} />
        )}
        {upcoming.length > 0 && (
          <section aria-labelledby="mis-reservas">
            <h3 id="mis-reservas" className="mb-3 text-xl font-bold">
              Mis reservas aquí
            </h3>
            <ul className="grid gap-3">
              {upcoming.map((r) => (
                <li key={r.reservation_id}>
                  <Mine
                    reservation={r}
                    onCancel={async () => {
                      await client.post("/api/reservations/mine/{id}/cancel", undefined, {
                        params: { id: r.reservation_id },
                      });
                      if (done?.reservation_id === r.reservation_id) setDone(undefined);
                      await mine.reload();
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </MotionProvider>
  );
}

function Confirmation({
  reservation: r,
  onAnother,
  onOrder,
}: {
  reservation: Reservation;
  onAnother: () => void;
  /** Dejar pedida la comida para esa hora. */
  onOrder?: () => void;
}) {
  return (
    <div role="status" className="grid gap-4 rounded-card bg-primary p-6 text-on-primary">
      <CalendarCheck aria-hidden="true" className="size-12" />
      <p className="font-heading text-3xl font-bold leading-tight">
        Listo, te esperan el {longDate(r.reserved_for)} a las {time(r.reserved_for)}
      </p>
      <p className="text-lg">
        {people(r.party_size)}
        {r.table_label && `, ${r.table_label}`}
        {r.location_name && `, ${r.location_name}`}. Te avisamos aquí cuando el negocio la confirme.
        Al llegar, muestra tu QR.
      </p>
      {onOrder && (
        <button
          type="button"
          onClick={onOrder}
          className="press min-h-14 rounded-control bg-on-primary px-5 text-[1.1rem] font-semibold text-primary"
        >
          Dejar mi pedido listo
        </button>
      )}
      <button
        type="button"
        onClick={onAnother}
        className="min-h-12 justify-self-start font-semibold underline underline-offset-4"
      >
        Hacer otra reserva
      </button>
    </div>
  );
}

function Mine({
  reservation: r,
  onCancel,
}: {
  reservation: Reservation;
  onCancel: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const [text, tone] = reservationStatus[r.status];
  return (
    <div className="grid gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold first-letter:uppercase">
            {longDate(r.reserved_for)}, {time(r.reserved_for)}
          </p>
          <p className="text-muted">
            {people(r.party_size)}
            {r.table_label && `, ${r.table_label}`}
            {r.location_name && `, ${r.location_name}`}
          </p>
        </div>
        <Badge tone={tone}>{text}</Badge>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="danger" busy={busy} onClick={() => void run(onCancel)}>
            Sí, cancelar
          </Button>
          <Button variant="secondary" onClick={() => setAsking(false)}>
            Conservarla
          </Button>
        </div>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="justify-self-start"
          onClick={() => setAsking(true)}
        >
          Cancelar reserva
        </Button>
      )}
    </div>
  );
}
