import type { ApiClient, Area } from "@localidad/api-sdk";
import { Sheet, useAsync } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { TablePicker, type TableChoice } from "@localidad/viewer-kit";
import { useState } from "react";

interface Tables {
  areas: Area[];
  taken: string[];
  inUse: string[];
  /** Si esa mesa está reservada ahora por otra persona. */
  reserved: (label: string | null) => boolean;
}

const find = (areas: Area[], label: string | null) =>
  areas.flatMap((a) => a.tables).find((t) => t.label === label);

/** Mesas del local y cómo están ahora. Null si el negocio no las registró. */
export function useTables(session: SiteSession, client: ApiClient) {
  const place = session.location;
  return useAsync<Tables | null>(async () => {
    if (!session.has("reservations")) return null;
    const areas = (await client.get("/api/reservations/spaces")).filter(
      (a) => a.location_id === place,
    );
    if (!areas.length) return null;
    const [now, orders] = await Promise.all([
      client.get("/api/reservations/now"),
      client.get("/api/orders/tables", { query: place ? { location: place } : {} }),
    ]);
    const taken = now.taken_tables;
    return {
      areas,
      taken,
      inUse: orders.tables,
      reserved: (label) => {
        const t = find(areas, label);
        return !!t && taken.includes(t.table_id);
      },
    };
  }, [session, client, place]);
}

/** La misma elección de mesa que en las reservas, para el pedido de ahora. */
export function TableSheet({
  open,
  tables,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  tables: Tables;
  current: string | null;
  onClose: () => void;
  onPick: (label: string | null) => void;
}) {
  return (
    <Sheet open={open} title="¿Dónde te sientas?" autosave onClose={onClose} wide>
      {open && <Picker tables={tables} current={current} onPick={onPick} />}
    </Sheet>
  );
}

function Picker({
  tables,
  current,
  onPick,
}: {
  tables: Tables;
  current: string | null;
  onPick: (label: string | null) => void;
}) {
  const [value, setValue] = useState<TableChoice | undefined>(() => {
    const t = tables.reserved(current) ? undefined : find(tables.areas, current);
    return t && { id: t.table_id, label: t.label };
  });
  return (
    <div className="grid grid-cols-1 gap-4">
      {tables.inUse.length > 0 && (
        <p className="text-muted">¿Vienes con alguien que ya pidió? Elige su misma mesa.</p>
      )}
      <TablePicker
        areas={tables.areas}
        people={1}
        taken={tables.taken}
        takenText="Reservada"
        inUse={tables.inUse}
        value={value}
        sticky
        skipText="Todavía no me siento"
        onChange={setValue}
        onNext={(t) => onPick(t?.label ?? null)}
      />
    </div>
  );
}
