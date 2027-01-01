import { assetUrl, smallUrl, type ApiClient, type Area } from "@localidad/api-sdk";
import { Button, Tabs, useAsync } from "@localidad/design-system";
import { MapPin, Rotate3d } from "lucide-react";
import { useMemo, useState } from "react";
import { Panorama, type Spot } from "./Panorama";

/**
 * Para acordarse del local al calificarlo: el 360 desde donde se sentó y, abajo, las demás
 * zonas. Está cerrado hasta que lo piden, y solo entonces se descarga. Sin fotos 360, no sale.
 */
export function PlaceRecall({
  client,
  location,
  table,
}: {
  client: ApiClient;
  /** null es el local principal. */
  location: string | null;
  table: string | null;
}) {
  const areas = useAsync(
    () =>
      client
        .get("/api/reservations/spaces")
        .then((all) => all.filter((a) => a.location_id === location && a.panorama_url))
        .catch((): Area[] => []),
    [client, location],
  );
  const [open, setOpen] = useState(false);
  if (!areas.data?.length) return null;
  const sat = areas.data.find((a) => a.tables.some((t) => t.label === table));
  if (!open)
    return (
      <Button variant="secondary" className="justify-self-start" onClick={() => setOpen(true)}>
        <Rotate3d aria-hidden="true" className="size-5" />
        {sat ? "Ver dónde te sentaste" : "Recordar el local"}
      </Button>
    );
  return <Tour areas={areas.data} start={sat ?? areas.data[0]!} table={table} />;
}

function Tour({ areas, start, table }: { areas: Area[]; start: Area; table: string | null }) {
  const [id, setId] = useState(start.area_id);
  const area = areas.find((a) => a.area_id === id)!;
  const seat = area.tables.find((t) => t.label === table);
  const spots = useMemo<Spot[]>(
    () =>
      seat && seat.yaw !== null && seat.pitch !== null
        ? [
            {
              id: seat.table_id,
              yaw: seat.yaw,
              pitch: seat.pitch,
              state: "selected",
              label: `${seat.label}, aquí te sentaste`,
              content: (
                <>
                  <MapPin aria-hidden="true" className="size-5" /> Aquí te sentaste
                </>
              ),
            },
          ]
        : [],
    [seat],
  );
  return (
    <section aria-label="El local en 360 grados" className="grid grid-cols-1 gap-3">
      <Panorama
        key={area.area_id}
        src={assetUrl(area.panorama_url!)}
        poster={smallUrl(area.panorama_url)}
        initialYaw={seat?.yaw ?? area.initial_yaw}
        spots={spots}
        onSpot={() => {}}
        credit={area.credit || undefined}
        className="h-[38svh] max-h-96 min-h-56 rounded-card"
      />
      {areas.length > 1 && (
        <Tabs
          label="Recorrer el local"
          tabs={areas.map((a) => ({ key: a.area_id, label: a.name }))}
          value={id}
          onChange={setId}
        />
      )}
    </section>
  );
}
