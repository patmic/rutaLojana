import {
  ApiClient,
  directionsUrl,
  runtimeConfig,
  siteUrl,
  type SiteSummary,
} from "@localidad/api-sdk";
import { buttonClass, cx, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import type { Telemetry } from "@localidad/telemetry-sdk";
import { MapPin, Navigation, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CityMap } from "./CityMap";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const offers: Record<string, string> = {
  catalog: "carta menú comida",
  promos: "promociones ofertas",
  reservations: "reservas mesa",
  orders: "pedidos",
};

export function Portal({ telemetry }: { telemetry: Telemetry }) {
  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: runtimeConfig().apiUrl,
        onRequest: (r) => telemetry.request("portal", r),
      }),
    [telemetry],
  );
  const sites = useAsync(() => api.get("/api/public/sites"), [api]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string>();

  const visible = useMemo(() => {
    const q = plain(search.trim());
    return (sites.data ?? []).filter(
      (s) =>
        !q ||
        plain(
          [s.display_name, s.subtitle, s.address, ...s.modules.map((m) => offers[m] ?? "")].join(
            " ",
          ),
        ).includes(q),
    );
  }, [sites.data, search]);

  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[minmax(24rem,30rem)_1fr] lg:grid-rows-[auto_1fr]">
      <header className="grid gap-4 p-4 lg:p-6">
        <p className="font-heading text-xl font-bold text-primary">Ruta Lojana</p>
        <h1 className="text-4xl font-bold leading-tight">Los negocios de Loja, en un mapa</h1>
        <label className="relative">
          <span className="sr-only">Buscar negocio</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 size-5 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Busca un negocio"
            className="min-h-11 w-full rounded-control border border-line bg-surface pl-11 pr-3 text-base"
          />
        </label>
      </header>
      <div className="h-[42dvh] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-auto">
        <CityMap sites={visible} selected={selected} onSelect={setSelected} />
      </div>
      <main className="p-4 lg:overflow-y-auto lg:px-6">
        {sites.error && !sites.data ? (
          <LoadError error={sites.error} retry={sites.reload} />
        ) : !sites.data ? (
          <div className="grid gap-3">
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
          </div>
        ) : visible.length === 0 ? (
          <Empty title="No encontramos negocios">
            {search ? "Prueba con otra palabra." : "Vuelve pronto."}
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {visible.map((s) => (
              <SiteCard
                key={s.tenant_id}
                site={s}
                selected={s.tenant_id === selected}
                onSelect={setSelected}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function SiteCard({
  site,
  selected,
  onSelect,
}: {
  site: SiteSummary;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const located = site.latitude !== null && site.longitude !== null;
  return (
    <li
      className={cx(
        "grid gap-3 rounded-card border bg-surface p-4",
        selected ? "border-ink" : "border-line",
      )}
    >
      <div className="flex gap-3">
        <span
          aria-hidden="true"
          className="mt-1.5 size-4 shrink-0 rounded-full"
          style={{ background: site.color }}
        />
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{site.display_name}</h2>
          {site.subtitle && <p>{site.subtitle}</p>}
          {site.address && <p className="text-muted">{site.address}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={siteUrl(site)} className={buttonClass()}>
          Entrar
        </a>
        {located && (
          <>
            <a
              href={directionsUrl({ latitude: site.latitude!, longitude: site.longitude! })}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary")}
            >
              <Navigation aria-hidden="true" className="size-4" /> Cómo llegar
            </a>
            <button
              type="button"
              className={buttonClass("ghost")}
              onClick={() => {
                onSelect(site.tenant_id);
                if (innerWidth < 1024) scrollTo({ top: 0 });
              }}
            >
              <MapPin aria-hidden="true" className="size-4" /> Ver en el mapa
            </button>
          </>
        )}
      </div>
    </li>
  );
}
