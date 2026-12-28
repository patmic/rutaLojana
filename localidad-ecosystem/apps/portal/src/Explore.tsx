import {
  openState,
  sendDemand,
  type SiteRating,
  type SiteSummary,
  type WalkRoute,
} from "@localidad/api-sdk";
import { BusinessIcon, cx, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { RouteMap, toneNow, type MapPin, type RouteMapHandle } from "@localidad/map-kit";
import { useDesktop } from "@localidad/site-kit";
import { Map as MapIcon, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Brand } from "./App";
import { RouteBar } from "./RouteBar";
import { SiteCard } from "./SiteCard";
import { buildWalks, type Stop, type Walk } from "./walk";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Palabras que la gente busca y el nombre del negocio no trae. */
const kinds: Record<string, string> = {
  "template-gastronomia": "comida típica restaurante almuerzo cecina repe",
  "template-parrilla": "parrilla carne asado parrillada",
  "template-cafeteria": "café cafetería desayuno tamal humita bolón",
  "template-mirador": "bar vista coctel música noche mirador",
  "template-dulceria": "dulce postre helado pan pastel",
  "template-mesa": "restaurante elegante cena vino",
};
const isOpen = (s: SiteSummary) => !!openState(s.opening_hours)?.open;

const matches = (s: SiteSummary, words: string) => {
  // Lo propio de comida solo describe a quien recibe pedidos o reservas.
  const food = s.modules.includes("orders") || s.modules.includes("reservations");
  const text = plain(
    [
      s.display_name,
      s.category,
      s.subtitle,
      s.address,
      (food && kinds[s.template_id]) || "",
      ...s.locations.map((l) => `${l.name} ${l.address}`),
    ].join(" "),
  );
  return words.split(/\s+/).every((w) => text.includes(w));
};

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Sites = ReturnType<typeof useAsync<SiteSummary[]>>;

export function Explore({
  sites,
  routes,
  ratings,
  nav,
  visible,
}: {
  sites: Sites;
  routes: ReturnType<typeof useAsync<WalkRoute[]>>;
  ratings?: SiteRating[];
  nav: ReactNode;
  visible: boolean;
}) {
  const desktop = useDesktop();
  const [search, setSearch] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<"map" | "list">("map");
  const [noMap, setNoMap] = useState(false);
  const [tone] = useState(toneNow);
  // Sin una elegida, la primera.
  const [routeId, setRouteId] = useState(savedRoute);
  const map = useRef<RouteMapHandle>(null);

  const walks = useMemo(
    () => buildWalks(routes.data ?? [], sites.data ?? []),
    [routes.data, sites.data],
  );
  const words = plain(search.trim());
  // Quien busca, busca en toda la ciudad.
  const walk = words ? undefined : (walks.find((w) => w.id === routeId) ?? walks[0]);
  const found = useMemo((): Stop[] => {
    const all: Stop[] =
      walk?.stops ?? (sites.data ?? []).map((site) => ({ site, number: 0, meters: 0 }));
    return all.filter((s) => (!openOnly || isOpen(s.site)) && (!words || matches(s.site, words)));
  }, [walk, sites.data, words, openOnly]);
  const pins = useMemo(() => toPins(walk, found), [walk, found]);
  useCountSearch(words, sites.data && found.length);

  const chooseRoute = (id: string) => {
    setRouteId(id);
    setSelected(undefined);
    setSearch("");
    try {
      localStorage.setItem(ROUTE_KEY, id);
    } catch {
      // Sin almacenamiento: la próxima vez empieza en la primera.
    }
  };
  const select = (id: string) => {
    setSelected(id);
    // En computadora no hay fichas que se deslicen: la cámara va directo.
    if (desktop && walk) {
      const i = walk.stops.findIndex((s) => s.site.tenant_id === id);
      map.current?.walk(i, i, 0);
    }
  };
  // En computadora, detenerse en una ficha lleva el mapa a ese negocio.
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const point = (id: string) => (pause.current = setTimeout(() => select(id), 350));
  useEffect(() => {
    if (!desktop || !selected) return;
    document.querySelector(`[data-row="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [desktop, selected]);

  const list = desktop || view === "list" || noMap;
  const ready = sites.data && (routes.data || routes.error);
  const results = (
    <Results sites={sites} found={found} searching={!!search || openOnly}>
      {(s) => (
        <div
          onMouseEnter={() => desktop && point(s.site.tenant_id)}
          onMouseLeave={() => clearTimeout(pause.current)}
        >
          <SiteCard
            site={s.site}
            stop={walk && s}
            ratings={ratings}
            selected={s.site.tenant_id === selected}
          />
        </div>
      )}
    </Results>
  );
  const bar = walks.length > 0 && (
    <RouteBar walks={walks} current={words ? undefined : walk?.id} onChange={chooseRoute} />
  );
  const openCount = (walk ? walk.stops.map((s) => s.site) : (sites.data ?? [])).filter(
    isOpen,
  ).length;
  const openToggle = (
    <button
      type="button"
      aria-pressed={openOnly}
      onClick={() => {
        setOpenOnly(!openOnly);
        setSelected(undefined);
      }}
      className={cx(
        "flex min-h-11 items-center gap-2 justify-self-start rounded-full px-4 text-sm font-semibold transition-[transform,background-color] duration-150 ease-ui active:scale-[0.97]",
        openOnly ? "bg-primary text-on-primary" : "border border-line bg-surface text-ink",
      )}
    >
      <span aria-hidden="true" className="size-2.5 rounded-full bg-green-500" />
      Abiertos ahora <span className="tabular-nums opacity-75">{openCount}</span>
    </button>
  );
  const searchBox = (
    <label className="relative block min-w-0">
      <span className="sr-only">Buscar un negocio o un antojo</span>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-primary"
      />
      <input
        ref={input}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setSelected(undefined);
        }}
        placeholder="¿Qué buscas en Loja?"
        className="min-h-(--rl-control) w-full rounded-full border border-line bg-surface pl-13 pr-12 text-lg placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {search && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => setSearch("")}
          className="absolute right-1 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      )}
    </label>
  );

  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[29rem_1fr]">
      <div
        className={cx(
          "z-20 grid gap-3 lg:h-dvh lg:grid-rows-[auto_auto_auto_1fr] lg:overflow-hidden lg:border-r lg:border-line lg:bg-background",
          list && !desktop
            ? "min-h-dvh content-start bg-background pb-32"
            : "pointer-events-none fixed inset-x-0 top-0 lg:pointer-events-auto lg:static",
        )}
      >
        <h1 className="sr-only">Las rutas de Loja y sus negocios</h1>
        <div className="hidden items-center justify-between px-5 pt-5 lg:flex">
          <Brand />
        </div>
        <div className="hidden px-5 lg:block">{nav}</div>
        {desktop ? (
          <div className="grid gap-3 px-5">
            {searchBox}
            {openToggle}
          </div>
        ) : (
          <div className="pointer-events-auto grid grid-cols-1 gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {list && searchBox}
            {bar}
            {list ? (
              openToggle
            ) : (
              <div className="flex items-center gap-2.5">
                <img src="/icono.svg" alt="Ruta Lojana" className="h-14 w-auto drop-shadow-md" />
                <button
                  type="button"
                  onClick={() => {
                    // Dentro del toque: así el celular abre el teclado de una vez.
                    flushSync(() => setView("list"));
                    input.current?.focus();
                  }}
                  className="flex min-h-12 items-center gap-2 justify-self-start rounded-full bg-surface px-4.5 font-semibold shadow-float transition-transform duration-150 ease-ui active:scale-[0.97]"
                >
                  <Search aria-hidden="true" className="size-5 text-primary" /> Buscar
                </button>
              </div>
            )}
          </div>
        )}
        {list && (
          <div className="px-4 lg:min-h-0 lg:overflow-y-auto lg:px-5 lg:pb-6">{results}</div>
        )}
      </div>

      <div className={cx("fixed inset-0 lg:static lg:h-dvh", list && !desktop && "invisible")}>
        <div className="relative size-full">
          {!noMap && (
            <RouteMap
              ref={map}
              pins={ready ? pins : noPins}
              route={ready ? walk?.map : undefined}
              selected={selected}
              onSelect={select}
              tone={tone}
              padding={
                desktop
                  ? { top: 90, bottom: 24, left: 0, right: 0 }
                  : { top: 96, bottom: 276, left: 0, right: 44 }
              }
              onUnavailable={() => setNoMap(true)}
            />
          )}
          {desktop && (
            <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex justify-center gap-3">
              <div className="pointer-events-auto min-w-0">{bar}</div>
            </div>
          )}
        </div>
      </div>

      {!desktop && !noMap && visible && (
        <div
          className={cx(
            "fixed inset-x-0 z-20",
            list
              ? "bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
              : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
          )}
        >
          {list && (
            <button
              type="button"
              onClick={() => setView("map")}
              className="mx-auto mb-3 flex min-h-12 items-center gap-2 rounded-full bg-surface px-5 font-semibold shadow-float transition-transform duration-150 ease-ui active:scale-[0.97]"
            >
              <MapIcon aria-hidden="true" className="size-5" /> Ver el mapa
            </button>
          )}
          {!list && (
            <Carousel
              key={walk?.id ?? "todas"}
              sites={sites}
              found={found}
              ratings={ratings}
              walk={walk}
              map={map}
              selected={selected}
              onSelect={setSelected}
            />
          )}
        </div>
      )}
    </div>
  );
}

const ROUTE_KEY = "rl:ruta";
function savedRoute(): string | null {
  try {
    return localStorage.getItem(ROUTE_KEY);
  } catch {
    return null;
  }
}

const noPins: MapPin[] = [];

function toPins(walk: Walk | undefined, found: Stop[]): MapPin[] {
  const shown = new Set(found.map((s) => s.site.tenant_id));
  // En una ruta, lo que no pasa el filtro se atenúa pero no se mueve de su lugar.
  return (walk?.stops ?? found).flatMap(({ site: s, number }) => {
    if (s.latitude === null || s.longitude === null) return [];
    const state = openState(s.opening_hours);
    return [
      {
        id: s.tenant_id,
        latitude: s.latitude,
        longitude: s.longitude,
        label: s.display_name,
        color: s.color,
        icon: <BusinessIcon template={s.template_id} />,
        number: number || undefined,
        dim: walk ? !shown.has(s.tenant_id) : !!state && !state.open,
        featured: s.promoted,
      },
    ];
  });
}

function Results({
  sites,
  found,
  searching,
  children,
}: {
  sites: Sites;
  found: Stop[];
  searching: boolean;
  children: (s: Stop) => ReactNode;
}) {
  if (sites.error && !sites.data) return <LoadError error={sites.error} retry={sites.reload} />;
  if (!sites.data)
    return (
      <div className="grid gap-3">
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
      </div>
    );
  if (found.length === 0)
    return (
      <Empty title={searching ? "No encontramos nada así" : "Todavía no hay negocios"}>
        {searching ? "Prueba con otra palabra o quita el filtro." : "Vuelve pronto."}
      </Empty>
    );
  return (
    <ul className="grid gap-3">
      {found.map((s) => (
        <li key={s.site.tenant_id} data-row={s.site.tenant_id}>
          {children(s)}
        </li>
      ))}
    </ul>
  );
}

/** Fichas que se pasan con el dedo: al pasarlas, el mapa camina la ruta. */
function Carousel({
  sites,
  found,
  ratings,
  walk,
  map,
  selected,
  onSelect,
}: {
  sites: Sites;
  found: Stop[];
  ratings?: SiteRating[];
  walk?: Walk;
  map: RefObject<RouteMapHandle | null>;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const row = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const shown = useRef<string>(undefined);

  // Al tocar un punto del mapa, su ficha pasa al centro.
  useEffect(() => {
    if (!selected || selected === shown.current) return;
    shown.current = selected;
    const el = row.current?.querySelector<HTMLElement>(`[data-id="${selected}"]`);
    if (!el) return;
    const left = el.offsetLeft - (row.current!.clientWidth - el.offsetWidth) / 2;
    if (Math.abs(row.current!.scrollLeft - left) < 2 && walk) {
      const i = walk.stops.findIndex((s) => s.site.tenant_id === selected);
      map.current?.walk(i, i, 0);
    }
    row.current!.scrollTo({ left, behavior: calm() ? "auto" : "smooth" });
  }, [selected, walk, map]);

  if (!sites.data && !sites.error)
    return (
      <div className="mx-[7vw] mb-3 rounded-card bg-surface p-3 shadow-float">
        <Skeleton className="h-42" />
      </div>
    );
  if (!sites.data || found.length === 0)
    return (
      <div className="mx-4 mb-3 rounded-card bg-surface p-3 shadow-float">
        <Results sites={sites} found={found} searching>
          {() => null}
        </Results>
      </div>
    );

  const follow = () => {
    frame.current = 0;
    const ul = row.current;
    if (!ul) return;
    const cards = ul.children as HTMLCollectionOf<HTMLElement>;
    const step = cards.length > 1 ? cards[1]!.offsetLeft - cards[0]!.offsetLeft : 1;
    const x = Math.min(found.length - 1, Math.max(0, ul.scrollLeft / step));
    const i = Math.floor(x + 0.001);
    const here = found[i]!;
    const near = found[Math.round(x)]!.site.tenant_id;
    if (walk) {
      const next = found[i + 1] ?? here;
      map.current?.walk(here.number - 1, next.number - 1, Math.max(0, x - i));
    }
    if (near !== shown.current && (walk || Math.abs(x - Math.round(x)) < 0.02)) {
      shown.current = near;
      onSelect(near);
    }
  };

  return (
    <ul
      ref={row}
      onScroll={() => (frame.current ||= requestAnimationFrame(follow))}
      className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7vw] pb-3 [scrollbar-width:none]"
    >
      {found.map((s) => (
        <li
          key={s.site.tenant_id}
          data-id={s.site.tenant_id}
          className="w-[86vw] max-w-md shrink-0 snap-center"
        >
          <SiteCard site={s.site} stop={walk && s} ratings={ratings} selected />
        </li>
      ))}
    </ul>
  );
}

/** Lo que la gente busca, y sobre todo lo que no encuentra. Sin datos de nadie. */
function useCountSearch(words: string, results: number | undefined) {
  useEffect(() => {
    if (words.length < 3 || results === undefined) return;
    const timer = setTimeout(() => sendDemand(results ? "search" : "search_empty", words), 1500);
    return () => clearTimeout(timer);
  }, [words, results]);
}
