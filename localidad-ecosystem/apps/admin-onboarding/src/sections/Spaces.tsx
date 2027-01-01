import {
  assetUrl,
  smallUrl,
  type ApiClient,
  type Area,
  type DiningTable,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Switch,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { Panorama, type Spot } from "@localidad/viewer-kit";
import { MapPinPlus, Pencil, Plus, QrCode } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type { Place } from "@localidad/site-kit";
import { MediaField } from "../media";
import { PlaceField, tenantPlaces } from "../places";
import { TableCodes } from "../TableCodes";
import { DeleteButton, Panel, type SectionProps } from "../shared";

type Placing = { yaw: number; pitch: number };
type Editing =
  | { kind: "codes"; item?: undefined }
  | { kind: "area"; item?: Area }
  | { kind: "table"; area: Area; item?: DiningTable; at?: Placing };

/** Zonas del local y sus mesas. En el 360, un toque ubica cada mesa. */
export function Spaces({
  client,
  tenant,
  areas,
}: Pick<SectionProps, "client" | "tenant"> & {
  areas: ReturnType<typeof useAsync<Area[]>>;
}) {
  const [editing, setEditing] = useState<Editing>();
  const close = () => setEditing(undefined);
  const done = async (text: string) => {
    close();
    toast(text);
    await areas.reload();
  };
  if (areas.error && !areas.data) return <LoadError error={areas.error} retry={areas.reload} />;
  if (!areas.data) return <Skeleton className="h-60" />;
  const list = areas.data;
  const places = tenantPlaces(tenant);
  return (
    <div className="grid grid-cols-1 gap-5">
      {list.length === 0 && (
        <Empty title="Aún no tienes mesas">
          Crea una zona, por ejemplo “Salón” o “Terraza”, y agrega sus mesas. Tus clientes las
          eligen al reservar.
        </Empty>
      )}
      {list.map((a) => (
        <AreaPanel
          key={a.area_id}
          area={a}
          place={places.length > 1 ? places.find((p) => p.id === a.location_id)?.name : undefined}
          onEdit={setEditing}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={list.length ? "secondary" : "primary"}
          onClick={() => setEditing({ kind: "area" })}
        >
          <Plus aria-hidden="true" className="size-5" /> Agregar zona
        </Button>
        <Button safe variant="secondary" onClick={() => setEditing({ kind: "codes" })}>
          <QrCode aria-hidden="true" className="size-5" /> Imprimir QR
        </Button>
      </div>
      <Sheet open={editing?.kind === "codes"} title="QR para imprimir" onClose={close} wide>
        {editing?.kind === "codes" && (
          <TableCodes
            tenant={tenant.tenant_id}
            name={tenant.display_name}
            areas={list}
            places={places}
          />
        )}
      </Sheet>
      <Sheet
        open={editing?.kind === "area"}
        title={editing?.item ? "Editar zona" : "Nueva zona"}
        onClose={close}
      >
        {editing?.kind === "area" && (
          <AreaForm
            client={client}
            item={editing.item}
            places={places}
            next={list.length}
            onDone={done}
          />
        )}
      </Sheet>
      <Sheet
        open={editing?.kind === "table"}
        title={editing?.item ? "Editar mesa" : "Nueva mesa"}
        onClose={close}
      >
        {editing?.kind === "table" && (
          <TableForm
            client={client}
            area={editing.area}
            areas={list}
            item={editing.item}
            at={editing.at}
            onDone={done}
          />
        )}
      </Sheet>
    </div>
  );
}

function AreaPanel({
  area,
  place,
  onEdit,
}: {
  area: Area;
  place?: string;
  onEdit: (e: Editing) => void;
}) {
  /** Mesa que se está ubicando: una que ya existe, o "new". */
  const [placing, setPlacing] = useState<DiningTable | "new">();
  const spots = useMemo<Spot[]>(
    () =>
      area.tables.flatMap((t) =>
        t.yaw === null || t.pitch === null
          ? []
          : [
              {
                id: t.table_id,
                yaw: t.yaw,
                pitch: t.pitch,
                state: t.is_active ? "free" : "selected",
                label: `Editar ${t.label}`,
                content: t.label,
              },
            ],
      ),
    [area.tables],
  );
  return (
    <Panel
      title={area.name}
      hint={`${place ? `${place}: ` : ""}${area.tables.length} mesas, ${area.tables.reduce((n, t) => n + t.seats, 0)} puestos`}
      actions={
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Editar la zona ${area.name}`}
          onClick={() => onEdit({ kind: "area", item: area })}
        >
          <Pencil aria-hidden="true" className="size-4" /> Editar zona
        </Button>
      }
    >
      {area.panorama_url ? (
        <>
          <Panorama
            src={assetUrl(area.panorama_url)}
            poster={smallUrl(area.panorama_url)}
            initialYaw={area.initial_yaw}
            spots={spots}
            credit={area.credit || undefined}
            onSpot={(id) =>
              onEdit({ kind: "table", area, item: area.tables.find((t) => t.table_id === id)! })
            }
            onPoint={
              placing
                ? (at) => {
                    onEdit({
                      kind: "table",
                      area,
                      at,
                      item: placing === "new" ? undefined : placing,
                    });
                    setPlacing(undefined);
                  }
                : undefined
            }
            className="h-[26rem] rounded-control"
          />
          {placing ? (
            <Notice tone="primary">
              Toca el lugar de {placing === "new" ? "la mesa nueva" : placing.label} en la foto.{" "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => setPlacing(undefined)}
              >
                Dejarlo
              </button>
            </Notice>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setPlacing("new")}>
                <MapPinPlus aria-hidden="true" className="size-5" /> Ubicar una mesa en la foto
              </Button>
              <Button variant="secondary" onClick={() => onEdit({ kind: "table", area })}>
                Agregar sin ubicar
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => onEdit({ kind: "table", area })}>
            <Plus aria-hidden="true" className="size-5" /> Agregar mesa
          </Button>
          <p className="text-muted">
            Con una foto de 360 de esta zona, tus clientes tocan su mesa dentro del local.
          </p>
        </div>
      )}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {area.tables.map((t) => (
          <li
            key={t.table_id}
            className="flex items-center gap-2 rounded-control border border-line px-3 py-2"
          >
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => onEdit({ kind: "table", area, item: t })}
            >
              <span className="block font-semibold">{t.label}</span>
              <span className="block truncate text-sm text-muted">
                {t.seats} puestos{t.note && `, ${t.note.toLowerCase()}`}
              </span>
            </button>
            {!t.is_active && <Badge>Apagada</Badge>}
            {area.panorama_url && t.is_active && t.yaw === null && (
              <Button variant="secondary" size="sm" onClick={() => setPlacing(t)}>
                Ubicar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AreaForm({
  client,
  item,
  places,
  next,
  onDone,
}: {
  client: ApiClient;
  item?: Area;
  places: Place[];
  next: number;
  onDone: (text: string) => Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [place, setPlace] = useState(item?.location_id ?? null);
  const [panorama, setPanorama] = useState(item?.panorama_url ?? null);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: name.trim(),
      panorama_url: panorama,
      credit: panorama === item?.panorama_url ? item?.credit : "",
      initial_yaw: panorama === item?.panorama_url ? item?.initial_yaw : 0,
      position: item?.position ?? next,
      location_id: place,
    };
    void run(async () => {
      if (item)
        await client.put("/api/reservations/areas/{id}", body, { params: { id: item.area_id } });
      else await client.post("/api/reservations/areas", body);
      await onDone("Zona guardada");
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        placeholder="Salón, Terraza, Segundo piso"
        required
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <PlaceField places={places} value={place} onChange={setPlace} />
      <MediaField
        client={client}
        kind="panorama"
        label="Foto de 360 (opcional)"
        value={panorama}
        onChange={setPanorama}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar zona
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/reservations/areas/{id}", {
                  params: { id: item.area_id },
                });
                await onDone("Zona borrada");
              })
            }
          >
            Borrar zona y mesas
          </DeleteButton>
        )}
      </div>
    </form>
  );
}

function TableForm({
  client,
  area,
  areas,
  item,
  at,
  onDone,
}: {
  client: ApiClient;
  area: Area;
  areas: Area[];
  item?: DiningTable;
  at?: Placing;
  onDone: (text: string) => Promise<void>;
}) {
  // Cada local cuenta sus mesas desde la 1.
  const count = areas
    .filter((a) => a.location_id === area.location_id)
    .reduce((n, a) => n + a.tables.length, 0);
  const [label, setLabel] = useState(item?.label ?? `Mesa ${count + 1}`);
  const [seats, setSeats] = useState(String(item?.seats ?? 4));
  const [note, setNote] = useState(item?.note ?? "");
  const [active, setActive] = useState(item?.is_active ?? true);
  const [spot, setSpot] = useState<Placing | null>(
    at ??
      (item && item.yaw !== null && item.pitch !== null
        ? { yaw: item.yaw, pitch: item.pitch }
        : null),
  );
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      area_id: area.area_id,
      label: label.trim(),
      seats: Number(seats),
      note: note.trim(),
      yaw: spot?.yaw ?? null,
      pitch: spot?.pitch ?? null,
      is_active: active,
      position: item?.position ?? area.tables.length,
    };
    void run(async () => {
      if (item)
        await client.put("/api/reservations/tables/{id}", body, { params: { id: item.table_id } });
      else await client.post("/api/reservations/tables", body);
      await onDone("Mesa guardada");
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Nombre"
          required
          maxLength={20}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <TextField
          label="Puestos"
          type="number"
          required
          min={1}
          max={50}
          value={seats}
          onChange={(e) => setSeats(e.target.value)}
        />
      </div>
      <TextField
        label="Detalle (opcional)"
        placeholder="Junto a la ventana"
        maxLength={60}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Switch label="Se puede reservar" checked={active} onChange={setActive} />
      {spot && (
        <p className="flex items-center justify-between gap-3">
          Ubicada en la foto de 360.
          <Button variant="ghost" size="sm" onClick={() => setSpot(null)}>
            Quitar de la foto
          </Button>
        </p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar mesa
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/reservations/tables/{id}", {
                  params: { id: item.table_id },
                });
                await onDone("Mesa borrada");
              })
            }
          />
        )}
      </div>
    </form>
  );
}
