import { siteUrl, type Area } from "@localidad/api-sdk";
import { Button } from "@localidad/design-system";
import { placeKey, type Place } from "@localidad/site-kit";
import { Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { renderSVG } from "uqr";
import { PlaceField } from "./places";

/**
 * Letreros con el QR de cada mesa, listos para imprimir y recortar. Cada uno dice el
 * local y la mesa: quien lo escanea ve la carta de ahí y pide sin escribir nada.
 */
export function TableCodes({
  tenant,
  name,
  areas,
  places,
}: {
  tenant: string;
  name: string;
  areas: Area[];
  places: Place[];
}) {
  const [place, setPlace] = useState<string | null>(null);
  const many = places.length > 1;
  const local = many ? places.find((p) => p.id === place)?.name : undefined;
  const cards = useMemo(() => {
    const site = new URL(siteUrl({ tenant_id: tenant }), location.href);
    if (many) site.searchParams.set("local", placeKey(place));
    const tables = areas
      .filter((a) => a.location_id === place)
      .flatMap((a) => a.tables.filter((t) => t.is_active).map((t) => t.label));
    return [null, ...tables].map((label) => {
      const url = new URL(site);
      if (label) url.searchParams.set("mesa", label);
      return { label, svg: renderSVG(url.href, { border: 0 }) };
    });
  }, [tenant, areas, place, many]);
  const sheet = (
    <div className="codes">
      {cards.map(({ label, svg }) => (
        <article key={label ?? "carta"} className="code">
          <p className="code-name">{name}</p>
          {local && <p>{local}</p>}
          <img src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt="" />
          <p className="code-label">{label ?? "Nuestra carta"}</p>
          <p>{label ? "Escanea, pide y junta premios" : "Mira, reserva y junta premios"}</p>
        </article>
      ))}
    </div>
  );
  return (
    <div className="grid gap-4">
      <p>
        Al escanear el de una mesa se abre la carta de ese local, con lo que hay en ese momento, y
        el pedido llega con su número de mesa. Imprime la hoja, recorta y pégalos.
      </p>
      <PlaceField places={places} value={place} onChange={setPlace} />
      {cards.length === 1 && (
        <p className="text-muted">
          Este local todavía no tiene mesas: por ahora solo sale el QR de la carta.
        </p>
      )}
      <Button safe className="justify-self-start" onClick={() => print()}>
        <Printer aria-hidden="true" className="size-5" /> Imprimir{" "}
        {cards.length === 1 ? "1 letrero" : `${cards.length} letreros`}
      </Button>
      {sheet}
      {/* Al imprimir solo sale esta copia, fuera de la ventana. */}
      {createPortal(<div className="print-only">{sheet}</div>, document.body)}
    </div>
  );
}
