import type { ApiClient, Area } from "@localidad/api-sdk";
import { Button, Sheet, toast, useAsync } from "@localidad/design-system";
import { placeKey, readTable, Scanner, type SiteSession } from "@localidad/site-kit";
import { TablePicker, type TableChoice } from "@localidad/viewer-kit";
import { Armchair, ScanQrCode } from "lucide-react";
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
  session,
  open,
  tables,
  current,
  onClose,
  onPick,
}: {
  session: SiteSession;
  open: boolean;
  tables: Tables;
  current: string | null;
  onClose: () => void;
  onPick: (label: string | null) => void;
}) {
  return (
    <Sheet open={open} title="¿Dónde te sientas?" autosave onClose={onClose} wide>
      {open && <Picker session={session} tables={tables} current={current} onPick={onPick} />}
    </Sheet>
  );
}

function Picker({
  session,
  tables,
  current,
  onPick,
}: {
  session: SiteSession;
  tables: Tables;
  current: string | null;
  onPick: (label: string | null) => void;
}) {
  const [value, setValue] = useState<TableChoice | undefined>(() => {
    const t = tables.reserved(current) ? undefined : find(tables.areas, current);
    return t && { id: t.table_id, label: t.label };
  });
  // Ya está ahí: leer el letrero de la mesa es más rápido que buscarla en el recorrido.
  const [way, setWay] = useState<"ask" | "scan" | "look">("ask");
  const scanned = (value: string) => {
    const found = readTable(value, session.tenantId);
    if (!found) return;
    const at = session.places.find((p) => placeKey(p.id) === found.place);
    // El letrero sabe también en qué local está.
    if (at) session.choosePlace(at.id);
    onPick(found.table);
    toast(`Estás en ${found.table}`);
  };
  if (way === "scan")
    return (
      <Scanner
        read={(v) => (readTable(v, session.tenantId) ? v : null)}
        aim="Apunta al código de tu mesa"
        wrong="Ese código no es de una mesa de este negocio"
        type="Buscar mi mesa de otra forma"
        onCode={scanned}
        onClose={() => setWay("look")}
      />
    );
  if (way === "ask")
    return (
      <div className="grid gap-3 pb-1">
        <p className="text-lg leading-snug">
          Escanea el código que está en tu mesa y listo. Si no lo encuentras, búscala en el local.
        </p>
        <Button className="min-h-16 text-lg" onClick={() => setWay("scan")}>
          <ScanQrCode aria-hidden="true" className="size-6" /> Escanear el código de mi mesa
        </Button>
        <Button variant="secondary" className="min-h-14" onClick={() => setWay("look")}>
          <Armchair aria-hidden="true" className="size-5" /> Buscar mi mesa en el local
        </Button>
        <Button variant="ghost" onClick={() => onPick(null)}>
          Todavía no me siento
        </Button>
      </div>
    );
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
