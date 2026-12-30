import type { Area, DiningTable, Order, Reservation } from "@localidad/api-sdk";
import { Button, Notice } from "@localidad/design-system";
import { people } from "@localidad/site-kit";
import { floorOf } from "./floor";
import { useNow } from "./live";

/** Con menos de esto antes de la siguiente reserva, el servidor no deja sentar. */
const MIN_STAY = 15 * 60_000;

/** Un grupo que busca mesa: una reserva o quien está esperando. */
export type Party = Pick<Reservation, "reservation_id" | "party_size" | "location_id">;

export interface Spot {
  table: DiningTable;
  area: string;
  /** Sin nadie sentado, sin pedidos abiertos y sin una reserva encima. */
  free: boolean;
}

/** Las mesas del local de ese grupo y cuáles puede usar ahora. Lo suyo no las ocupa. */
export function spotsFor(
  party: Party,
  areas: Area[],
  orders: Order[],
  reservations: Reservation[],
  now: number,
): Spot[] {
  const rooms = floorOf(
    areas.filter((a) => a.location_id === party.location_id),
    orders.filter((o) => o.reservation_id !== party.reservation_id),
    reservations.filter((r) => r.reservation_id !== party.reservation_id),
    now,
  );
  return rooms.flatMap((room) =>
    room.tables.flatMap((t) =>
      t.table
        ? {
            table: t.table,
            area: room.name,
            free:
              (t.state === "free" || t.state === "reserved") &&
              (!t.next || new Date(t.next.reserved_for).getTime() - now >= MIN_STAY),
          }
        : [],
    ),
  );
}

/** Las mesas libres: primero donde caben, de la más justa; después las chicas. */
export function PickTable({
  party,
  areas,
  orders,
  reservations,
  busy,
  error,
  onPick,
}: {
  party: Party;
  areas: Area[];
  orders: Order[];
  reservations: Reservation[];
  busy: boolean;
  error?: string;
  onPick: (table: DiningTable) => void;
}) {
  const now = useNow();
  const free = spotsFor(party, areas, orders, reservations, now).filter((s) => s.free);
  const fits = (s: Spot) => s.table.seats >= party.party_size;
  const sorted = [
    ...free.filter(fits).sort((a, b) => a.table.seats - b.table.seats),
    ...free.filter((s) => !fits(s)).sort((a, b) => b.table.seats - a.table.seats),
  ];
  return (
    <div className="grid gap-3">
      {error && <Notice tone="bad">{error}</Notice>}
      {sorted.length === 0 && <Notice tone="warn">No hay mesas libres ahora.</Notice>}
      {sorted.map((s) => (
        <Button
          key={s.table.table_id}
          variant={fits(s) ? "primary" : "secondary"}
          disabled={busy}
          onClick={() => onPick(s.table)}
          className="min-h-14 w-full flex-wrap justify-between text-lg"
        >
          <span>
            {s.table.label}, {s.area}
          </span>
          <span className="text-base">
            {people(s.table.seats)}
            {!fits(s) && ": faltarán sillas"}
          </span>
        </Button>
      ))}
    </div>
  );
}
