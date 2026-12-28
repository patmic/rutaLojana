import type { SiteSummary } from "@localidad/api-sdk";
import { Empty } from "@localidad/design-system";
import { inkOn } from "@localidad/map-kit";
import { useState } from "react";
import { frameUrl } from "./open";
import { Cover } from "./SiteCard";

/**
 * La página del negocio dentro del panel. Va en un marco porque trae su propio
 * tema y sus módulos, y así el mapa de al lado no se vuelve a cargar.
 */
export function SiteFrame({
  id,
  view,
  sites,
}: {
  id: string;
  view: string;
  sites?: SiteSummary[];
}) {
  const [ready, setReady] = useState(false);
  const site = sites?.find((s) => s.tenant_id === id);
  if (!sites) return null;
  if (!site)
    return (
      <div className="p-5">
        <Empty title="Este negocio no está disponible">
          <a href="#/mapa" className="font-semibold text-ink underline">
            Volver a la ruta
          </a>
        </Empty>
      </div>
    );
  return (
    <div className="relative min-h-0 flex-1" style={{ background: ready ? undefined : site.color }}>
      <iframe
        title={site.display_name}
        src={frameUrl(site, view)}
        allow="fullscreen; camera; geolocation; accelerometer; gyroscope"
        onLoad={() => setReady(true)}
        className="absolute inset-0 size-full"
      />
      {!ready && (
        <div className="absolute inset-0" style={{ color: inkOn(site.color) }} role="status">
          <Cover site={site} className="h-3/5" />
          <p className="p-5 font-heading text-3xl font-bold leading-tight">{site.display_name}</p>
          <span className="sr-only">Abriendo</span>
        </div>
      )}
    </div>
  );
}
