import { openState, sendDemand, type SiteSummary } from "@localidad/api-sdk";
import { BusinessIcon, cx, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { RouteMap, toneNow, type MapPin } from "@localidad/map-kit";
import { useDesktop } from "@localidad/site-kit";
import { List, Map as MapIcon, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Brand } from "./App";
import { SiteCard } from "./SiteCard";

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
type Filter = "open" | "promos" | "reservations" | "loyalty";
const filters: { key: Filter; label: string }[] = [
  { key: "open", label: "Abierto ahora" },
  { key: "reservations", label: "Reservar mesa" },
  { key: "loyalty", label: "Con premios" },
  { key: "promos", label: "Con promos" },
];

const matches = (s: SiteSummary, words: string, filter?: Filter) => {
  if (filter === "open" && !openState(s.opening_hours)?.open) return false;
  if (filter && filter !== "open" && !s.modules.includes(filter)) return false;
  if (!words) return true;
  const text = plain(
    [
      s.display_name,
      s.subtitle,
      s.address,
      kinds[s.template_id] ?? "",
      ...s.locations.map((l) => `${l.name} ${l.address}`),
    ].join(" "),
  );
  return words.split(/\s+/).every((w) => text.includes(w));
};

export function Explore({
  sites,
  nav,
  visible,
}: {
  sites: ReturnType<typeof useAsync<SiteSummary[]>>;
  nav: ReactNode;
  visible: boolean;
}) {
  const desktop = useDesktop();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>();
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<"map" | "list">("map");
  const [noMap, setNoMap] = useState(false);
  const words = plain(search.trim());
  const found = useMemo(
    () => (sites.data ?? []).filter((s) => matches(s, words, filter)),
    [sites.data, words, filter],
  );
  const pins = useMemo(() => toPins(found), [found]);
  useCountSearch(words, sites.data && found.length);
  // Al tocar un punto del mapa, su ficha queda a la vista en la lista.
  useEffect(() => {
    if (!desktop || !selected) return;
    document.querySelector(`[data-row="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [desktop, selected]);

  const list = desktop || view === "list" || noMap;
  const results = (
    <Results sites={sites} found={found} searching={!!search || !!filter}>
      {(s) => (
        <SiteCard
          site={s}
          selected={s.tenant_id === selected}
          onPoint={desktop ? () => setSelected(s.tenant_id) : undefined}
        />
      )}
    </Results>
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
        <h1 className="sr-only">Los negocios de Loja en un mapa</h1>
        <div className="hidden items-center justify-between px-5 pt-5 lg:flex">
          <Brand />
        </div>
        <div className="hidden px-5 lg:block">{nav}</div>
        <div className="pointer-events-auto grid gap-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:pt-0">
          <label className="relative mx-4 block lg:mx-5">
            <span className="sr-only">Buscar un negocio o un antojo</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-primary"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSelected(undefined);
              }}
              placeholder="¿Qué se te antoja?"
              className="min-h-(--rl-control) w-full rounded-full bg-surface pl-13 pr-12 text-lg shadow-float placeholder:text-muted lg:border lg:border-line lg:shadow-none [&::-webkit-search-cancel-button]:hidden"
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
          <div
            role="group"
            aria-label="Filtros"
            className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:flex-wrap lg:px-5"
          >
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => {
                  setFilter(filter === f.key ? undefined : f.key);
                  setSelected(undefined);
                }}
                className={cx(
                  "min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-[transform,background-color] duration-150 ease-ui active:scale-[0.97]",
                  filter === f.key
                    ? "bg-primary text-on-primary"
                    : "border border-line bg-surface text-ink",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        {list && (
          <div className="px-4 lg:min-h-0 lg:overflow-y-auto lg:px-5 lg:pb-6">{results}</div>
        )}
      </div>

      <div className={cx("fixed inset-0 lg:static lg:h-dvh", list && !desktop && "invisible")}>
        <div className="relative size-full">
          {!noMap && (
            <RouteMap
              pins={pins}
              selected={selected}
              onSelect={setSelected}
              tone={toneNow()}
              padding={
                desktop
                  ? { top: 0, bottom: 0, left: 0, right: 0 }
                  : { top: 130, bottom: 330, left: 0, right: 0 }
              }
              onUnavailable={() => setNoMap(true)}
            />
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
          <button
            type="button"
            onClick={() => setView(list ? "map" : "list")}
            className="mx-auto mb-3 flex min-h-12 items-center gap-2 rounded-full bg-surface px-5 font-semibold shadow-float transition-transform duration-150 ease-ui active:scale-[0.97]"
          >
            {list ? (
              <MapIcon aria-hidden="true" className="size-5" />
            ) : (
              <List aria-hidden="true" className="size-5" />
            )}
            {list ? "Ver el mapa" : "Ver la lista"}
          </button>
          {!list && (
            <Carousel sites={sites} found={found} selected={selected} onSelect={setSelected} />
          )}
        </div>
      )}
    </div>
  );
}

function toPins(sites: SiteSummary[]): MapPin[] {
  return sites.flatMap((s) => {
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
        dim: !!state && !state.open,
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
  sites: ReturnType<typeof useAsync<SiteSummary[]>>;
  found: SiteSummary[];
  searching: boolean;
  children: (s: SiteSummary) => ReactNode;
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
        <li key={s.tenant_id} data-row={s.tenant_id}>
          {children(s)}
        </li>
      ))}
    </ul>
  );
}

/** Fichas que se pasan con el dedo: la del centro es la que muestra el mapa. */
function Carousel({
  sites,
  found,
  selected,
  onSelect,
}: {
  sites: ReturnType<typeof useAsync<SiteSummary[]>>;
  found: SiteSummary[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const row = useRef<HTMLUListElement>(null);
  // Solo un gesto de la persona cambia la selección; si no, el mapa y la fila se
  // perseguirían entre sí.
  const byHand = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!selected || byHand.current) return;
    const el = row.current?.querySelector<HTMLElement>(`[data-id="${selected}"]`);
    if (el) {
      row.current!.scrollTo({
        left: el.offsetLeft - (row.current!.clientWidth - el.offsetWidth) / 2,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }
  }, [selected]);

  if (!sites.data && !sites.error)
    return (
      <div className="mx-[7vw] mb-3 rounded-card bg-surface p-3 shadow-float">
        <Skeleton className="h-42" />
      </div>
    );
  if (!sites.data || found.length === 0)
    return (
      <div className="mx-4 rounded-card bg-surface p-3 shadow-float">
        <Results sites={sites} found={found} searching>
          {() => null}
        </Results>
      </div>
    );

  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      if (!byHand.current) return;
      byHand.current = false;
      const { scrollLeft, clientWidth, children } = row.current!;
      const middle = scrollLeft + clientWidth / 2;
      const near = ([...children] as HTMLElement[]).reduce((a, b) =>
        Math.abs(b.offsetLeft + b.offsetWidth / 2 - middle) <
        Math.abs(a.offsetLeft + a.offsetWidth / 2 - middle)
          ? b
          : a,
      );
      onSelect(near.dataset.id!);
    }, 90);
  };

  return (
    <ul
      ref={row}
      onPointerDown={() => (byHand.current = true)}
      onWheel={() => (byHand.current = true)}
      onScroll={onScroll}
      className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7vw] pb-3 [scrollbar-width:none]"
    >
      {found.map((s) => (
        <li
          key={s.tenant_id}
          data-id={s.tenant_id}
          className="w-[86vw] max-w-md shrink-0 snap-center"
        >
          <SiteCard site={s} selected />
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
