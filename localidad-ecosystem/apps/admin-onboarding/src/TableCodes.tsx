import { siteUrl, type Area } from "@localidad/api-sdk";
import { Button } from "@localidad/design-system";
import { Printer } from "lucide-react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { renderSVG } from "uqr";

/** Letreros con el QR de cada mesa, listos para imprimir y recortar. */
export function TableCodes({
  tenant,
  name,
  areas,
}: {
  tenant: string;
  name: string;
  areas: Area[];
}) {
  const cards = useMemo(() => {
    const site = new URL(siteUrl({ tenant_id: tenant }), location.href);
    const tables = areas.flatMap((a) => a.tables.filter((t) => t.is_active).map((t) => t.label));
    return [null, ...tables].map((label) => {
      const url = new URL(site);
      if (label) url.searchParams.set("mesa", label);
      return { label, svg: renderSVG(url.href, { border: 0 }) };
    });
  }, [tenant, areas]);
  const sheet = (
    <div className="codes">
      {cards.map(({ label, svg }) => (
        <article key={label ?? "carta"} className="code">
          <p className="code-name">{name}</p>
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
        Al escanear el de una mesa, el pedido llega con su número. Imprime la hoja, recorta y
        pégalos.
      </p>
      <Button safe className="justify-self-start" onClick={() => print()}>
        <Printer aria-hidden="true" className="size-5" /> Imprimir {cards.length} letreros
      </Button>
      {sheet}
      {/* Al imprimir solo sale esta copia, fuera de la ventana. */}
      {createPortal(<div className="print-only">{sheet}</div>, document.body)}
    </div>
  );
}
