import {
  openState,
  sendDemand,
  type SiteRating,
  type SiteSummary,
  type WalkRoute,
} from "@localidad/api-sdk";
import { cx, Empty, LoadError, Skeleton, toast, type useAsync } from "@localidad/design-system";
import { inkOn, RouteMap, type MapPin, type RouteMapHandle } from "@localidad/map-kit";
import { read, useDesktop, write, type Account } from "@localidad/site-kit";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Activity } from "./Activity";
import { AccountLink, Brand, Tabs } from "./App";
import { MapBar } from "./MapBar";
import { openHref, prepareOpening, shortName } from "./open";
import { SidePanel, type PanelMode } from "./Panel";
import { Rewards } from "./Rewards";
import type { PanelPage } from "./route";
import { Routes, type RoutesView } from "./Routes";
import { SiteCard, SiteIcon } from "./SiteCard";
import { SiteFrames } from "./SiteFrame";
import { useTone } from "./tone";
import { useMine, type Mine } from "./useMine";
import { buildWalks, MY_WALK, myWalk, type Stop, type Walk } from "./walk";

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

const ROUTE_KEY = "rl:ruta";
const MINE_KEY = "rl:mi-ruta";
const PANEL_KEY = "rl:panel";
/** La parada y el recorrido duran lo que dura la pestaña: una visita nueva empieza en la primera. */
const STOP_KEY = "rl:parada";
const GUIDE_KEY = "rl:recorrido";
const visit = () => sessionStorage;
/** Ancho del panel, en rem. */
const PANEL_REM = 25;

/**
 * El mapa, siempre a la vista, con el panel al lado y las paradas abajo. Nunca se
 * desmonta: entrar a un negocio y volver lo deja tal como estaba.
 */
export function Atlas({
  account,
  sites,
  routes,
  ratings,
  page,
  param,
  view,
}: {
  account: Account;
  sites: Sites;
  routes: ReturnType<typeof useAsync<WalkRoute[]>>;
  ratings?: SiteRating[];
  page: PanelPage;
  param: string;
  view: string;
}) {
  const desktop = useDesktop();
  const map = useRef<RouteMapHandle>(null);
  const [seeingAll, setSeeingAll] = useState(false);
  const [noMap, setNoMap] = useState(false);
  const [tone, toggleTone] = useTone();
  const [search, setSearch] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [myStops, setMyStops] = useState(() => read<string[]>(MINE_KEY) ?? []);
  const [routeId, setRouteId] = useState(() => read<string>(ROUTE_KEY));
  const [stopId, setStopId] = useState(() => read<string>(STOP_KEY, visit));
  const [hit, setHit] = useState<string>();
  const [guiding, setGuiding] = useState(() => read<boolean>(GUIDE_KEY, visit) ?? false);
  const [routesView, setRoutesView] = useState<RoutesView>("paradas");
  const [mode, setMode] = useState<PanelMode>(() => read<PanelMode>(PANEL_KEY) ?? "open");
  // En el celular, la lista de rutas es una hoja que se abre sobre el mapa.
  const [sheet, setSheet] = useState(false);
  const [peek, setPeek] = useState(false);
  const mine = useMine(account, `${page}/${param}`);

  useEffect(() => write(STOP_KEY, stopId, visit), [stopId]);
  useEffect(() => write(GUIDE_KEY, guiding, visit), [guiding]);
  useEffect(() => write(PANEL_KEY, mode === "hidden" ? mode : "open"), [mode]);

  const walks = useMemo(() => {
    const all = sites.data ?? [];
    return [...buildWalks(routes.data ?? [], all), ...myWalk(myStops, all)];
  }, [routes.data, sites.data, myStops]);
  const ready = !!sites.data && !!(routes.data || routes.error);
  const words = plain(search.trim());
  // Quien busca, busca en toda la ciudad.
  const walk = words || !ready ? undefined : (walks.find((w) => w.id === routeId) ?? walks[0]);
  const found = useMemo((): Stop[] => {
    const all: Stop[] =
      walk?.stops ?? (sites.data ?? []).map((site) => ({ site, number: 0, meters: 0 }));
    const kept = all.filter(
      (s) => (!openOnly || isOpen(s.site)) && (!words || matches(s.site, words)),
    );
    if (!words) return kept;
    // Primero los que llevan la palabra en su nombre.
    const named = (s: Stop) => (plain(s.site.display_name).includes(words) ? 0 : 1);
    return kept.sort((a, b) => named(a) - named(b));
  }, [walk, sites.data, words, openOnly]);
  const pins = useMemo(() => (ready ? toPins(walk, found) : noPins), [ready, walk, found]);
  useCountSearch(words, sites.data && found.length);

  // En una ruta siempre hay una parada elegida: al abrir, la primera.
  const wanted = walk ? stopId : hit;
  const selected =
    found.find((s) => s.site.tenant_id === wanted)?.site.tenant_id ??
    (walk ? found[0]?.site.tenant_id : undefined);
  const at = Math.max(0, walk?.stops.findIndex((s) => s.site.tenant_id === selected) ?? 0);
  const open = (id: string, replace = false) => {
    const site = sites.data?.find((s) => s.tenant_id === id);
    if (!site) return;
    prepareOpening(site);
    if (mode === "hidden") setMode("open");
    if (replace) location.replace(openHref(site));
    else location.hash = openHref(site);
  };
  const select = (id: string) => {
    if (walk) setStopId(id);
    else setHit(id);
    // Con un negocio abierto al lado, el panel y el mapa hablan siempre del mismo.
    if (desktop && page === "n" && id !== param) open(id, true);
  };
  const chooseWalk = (id: string) => {
    setRouteId(id);
    write(ROUTE_KEY, id);
    setStopId(null);
    setSearch("");
    setGuiding(false);
    setRoutesView("paradas");
  };
  const saveMine = (ids: string[]) => {
    setMyStops(ids);
    write(MINE_KEY, ids.length ? ids : null);
    if (ids.length) chooseWalk(MY_WALK);
    else setRoutesView("rutas");
  };
  const start = () => {
    setOpenOnly(false);
    setGuiding(true);
    setSheet(false);
    // En computadora caben los dos: el negocio en el panel y el camino en el mapa.
    if (desktop && selected) open(selected);
  };
  // Para volver de un negocio a la sección desde la que se abrió.
  const from = useRef<Exclude<PanelPage, "n">>("mapa");
  if (page !== "n") from.current = page;
  // Al tocar una parada, su fila queda a la vista en la lista.
  useEffect(() => {
    document
      .querySelector(`[data-row="${CSS.escape(selected ?? "")}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [selected]);

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const panel = desktop && mode !== "hidden" ? PANEL_REM * rem : 0;
  const padding = useMemo(
    () =>
      desktop
        ? { top: guiding ? 170 : 110, bottom: 310, left: panel, right: 0 }
        : { top: guiding ? 180 : 150, bottom: 345, left: 0, right: 0 },
    [desktop, panel, guiding],
  );

  const showRoutes = (v: RoutesView) => {
    setRoutesView(v);
    setSearch("");
    if (page !== "mapa") location.hash = "#/mapa";
    if (desktop) {
      if (mode === "hidden") setMode("open");
    } else setSheet(true);
  };

  const list = (
    <Routes
      sites={sites}
      walks={walks}
      walk={walk}
      found={found}
      selected={selected}
      mine={mine}
      view={routesView}
      onView={setRoutesView}
      search={search}
      onSearch={setSearch}
      openOnly={openOnly}
      onOpenOnly={setOpenOnly}
      onWalk={chooseWalk}
      onSelect={(id) => {
        if (id === selected && desktop) return open(id);
        select(id);
        setSheet(false);
      }}
      myStops={myStops}
      onSaveMine={saveMine}
    />
  );
  // La página que sigue se prepara antes: la parada elegida, o la próxima si ya se
  // está dentro de un negocio o caminando la ruta.
  const upcoming =
    walk && (page === "n" || (guiding && desktop)) ? walk.stops[at + 1]?.site.tenant_id : selected;
  const frames = (
    <SiteFrames
      active={page === "n" ? param : undefined}
      view={page === "n" ? view : ""}
      next={upcoming}
      patience={1600}
      sites={sites.data}
    />
  );
  const content =
    page === "pedidos" ? (
      <Activity account={account} sites={sites.data ?? []} />
    ) : page === "premios" ? (
      <Rewards account={account} sites={sites.data ?? []} />
    ) : (
      list
    );
  const backLink = (
    <a
      href={`#/${from.current}`}
      className="flex min-h-12 items-center shrink-0 gap-2 rounded-xl px-2 text-base font-semibold hover:bg-ink/5"
    >
      <ArrowLeft aria-hidden="true" className="size-5" />
      Volver
    </a>
  );
  // El nombre va en la esquina, donde siempre se ve y no tapa la página del negocio.
  const lastSite = useRef<string>(undefined);
  if (page === "n") lastSite.current = param;
  const here = sites.data?.find((s) => s.tenant_id === lastSite.current);
  const siteName = here && (
    <strong
      key={here.tenant_id}
      title={here.display_name}
      className="ml-3 min-w-0 transition-opacity duration-300 starting:opacity-0 rounded-2xl px-3.5 py-1.5 font-heading text-base font-bold leading-[1.15]"
      style={{ background: here.color, color: inkOn(here.color) }}
    >
      <span className="line-clamp-2 text-balance break-words text-center">{shortName(here)}</span>
    </strong>
  );
  const name = account.customer?.name.split(" ")[0];
  const scroller = "min-h-0 flex-1 overflow-y-auto overscroll-contain";
  const wide = desktop && mode === "wide";
  // En el celular, lo que no es la ruta se abre encima.
  const over = !desktop && (sheet || page !== "mapa");

  return (
    <div
      className="fixed inset-0 overflow-hidden [--rl-map-credits:1rem] lg:[--rl-map-credits:3.5rem]"
      style={
        {
          "--panel-size": `${PANEL_REM}rem`,
          "--panel": peek ? "var(--panel-size)" : `${panel}px`,
        } as CSSProperties
      }
    >
      <div inert={wide || over} className="absolute inset-0">
        {!noMap && (
          <RouteMap
            ref={map}
            pins={pins}
            route={walk?.map}
            selected={selected}
            onSelect={(id) => (id === selected ? open(id) : select(id))}
            tone={tone}
            padding={padding}
            onOverview={setSeeingAll}
            onUnavailable={() => setNoMap(true)}
            onLocateError={() =>
              toast("No pudimos ver tu ubicación. Revisa el permiso del navegador.", "info")
            }
          />
        )}
        <div className="map-free pointer-events-none absolute right-0 top-0 z-10 grid grid-cols-1 gap-2.5 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] left-(--panel) lg:p-4">
          {/* Al caminar, el celular deja solo los pasos y el mapa. */}
          {!desktop && !guiding && (
            <div className="flex items-center justify-between">
              <Brand className="pointer-events-auto rounded-full bg-surface py-1 pl-2 pr-4 !text-lg shadow-float" />
              <div className="pointer-events-auto flex gap-2">
                <button
                  type="button"
                  aria-label="Buscar un negocio"
                  onClick={openSearch}
                  className="grid size-12 place-items-center rounded-full bg-surface shadow-float transition-transform duration-150 ease-ui active:scale-[0.97]"
                >
                  <Search aria-hidden="true" className="size-5" />
                </button>
                <AccountLink name={name} className="min-h-12 bg-surface shadow-float" />
              </div>
            </div>
          )}
          <MapBar
            walk={walk}
            at={at}
            guiding={guiding}
            tone={tone}
            seeingAll={seeingAll}
            search={search.trim()}
            account={
              desktop && (
                <AccountLink
                  name={name}
                  className="pointer-events-auto min-h-12 bg-surface shadow-float"
                />
              )
            }
            onClearSearch={() => setSearch("")}
            onRoutes={() => (words ? openSearch() : showRoutes("rutas"))}
            onStart={start}
            onStop={() => setGuiding(false)}
            onStep={(i) => select(walk!.stops[i]!.site.tenant_id)}
            onTone={toggleTone}
            onOverview={() => map.current?.overview()}
            onLocate={() => map.current?.locate()}
          />
        </div>
        <div className="map-free pointer-events-none absolute bottom-[calc(4rem+env(safe-area-inset-bottom))] right-0 z-10 left-(--panel) lg:bottom-0">
          <Carousel
            key={walk?.map.id ?? "todas"}
            sites={sites}
            found={found}
            ratings={ratings}
            walk={walk}
            map={map}
            mine={mine}
            selected={selected}
            onSelect={select}
          />
        </div>
      </div>

      {desktop ? (
        <SidePanel
          mode={mode}
          onMode={setMode}
          onPeek={setPeek}
          header={
            page === "n" ? (
              <>
                {backLink}
                {siteName}
              </>
            ) : (
              <>
                <Brand />
                {wide && <AccountLink name={name} className="hover:bg-ink/5" />}
              </>
            )
          }
        >
          <div className="relative mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
            {page !== "n" && (
              <>
                <Tabs current={page} className="mx-5 mb-3 rounded-2xl bg-ink/6 p-1" />
                <main
                  key={page}
                  className={cx(scroller, "transition-opacity duration-200 starting:opacity-0")}
                >
                  <div className={cx("px-5 pb-8 pt-2", wide && "mx-auto max-w-3xl")}>{content}</div>
                </main>
              </>
            )}
            {/* Queda montado: al volver a un negocio, sigue como estaba. */}
            <div
              inert={page !== "n"}
              className={cx("absolute inset-0", page !== "n" && "invisible translate-x-full")}
            >
              {frames}
            </div>
          </div>
        </SidePanel>
      ) : (
        <>
          {over && page !== "n" && (
            <button
              type="button"
              aria-label="Volver al mapa"
              onClick={() => closeSheet()}
              className="absolute inset-0 z-20 bg-black/30"
            />
          )}
          {over && page !== "n" && (
            <main className="absolute inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] top-[18dvh] z-30 flex flex-col rounded-t-2xl bg-background shadow-float transition-[translate] duration-300 ease-[var(--rl-ease-drawer)] starting:translate-y-full motion-reduce:transition-none">
              <button
                type="button"
                onClick={closeSheet}
                className="mr-2 mt-1 flex min-h-12 items-center gap-2 self-end px-3 text-base font-semibold"
              >
                <X aria-hidden="true" className="size-5" /> Cerrar
              </button>
              <div className={scroller}>
                <div className="px-5 pb-8">{content}</div>
              </div>
            </main>
          )}
          {/* El negocio sube desde abajo y, al volver, baja: el mapa siempre estuvo ahí. */}
          <div
            inert={page !== "n"}
            className={cx(
              "absolute inset-0 z-40 flex flex-col bg-background pt-[env(safe-area-inset-top)] transition-[translate,visibility] duration-350 ease-[var(--rl-ease-drawer)] motion-reduce:transition-none",
              page !== "n" && "invisible translate-y-full",
            )}
          >
            <div className="flex min-h-13 items-center justify-between py-1 pl-2 pr-3">
              {backLink}
              {siteName}
            </div>
            <div className="relative min-h-0 flex-1">{frames}</div>
          </div>
          <Tabs
            current={page}
            className="absolute inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
          />
        </>
      )}
    </div>
  );

  function openSearch() {
    // Dentro del toque: así el celular abre el teclado de una vez.
    flushSync(() => {
      setRoutesView("paradas");
      if (!desktop) setSheet(true);
      else if (mode === "hidden") setMode("open");
      if (page !== "mapa") location.hash = "#/mapa";
    });
    document.querySelector<HTMLInputElement>("main input[type=search]")?.focus();
  }

  function closeSheet() {
    setSheet(false);
    if (page !== "mapa") location.hash = "#/mapa";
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
        label: shortName(s),
        color: s.color,
        icon: <SiteIcon site={s} />,
        number: number || undefined,
        dim: walk ? !shown.has(s.tenant_id) : !!state && !state.open,
        featured: s.promoted,
      },
    ];
  });
}

/** Las paradas, abajo del mapa. Al pasarlas, el mapa camina la ruta. */
function Carousel({
  sites,
  found,
  ratings,
  walk,
  map,
  mine,
  selected,
  onSelect,
}: {
  sites: Sites;
  found: Stop[];
  ratings?: SiteRating[];
  walk?: Walk;
  map: RefObject<RouteMapHandle | null>;
  mine: Mine;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const row = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const shown = useRef<string>(undefined);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Hacia dónde va la fila por su cuenta. Mientras no llegue, nada más se elige. */
  const heading = useRef<string>(undefined);
  const byHand = () => (heading.current = undefined);
  const at = found.findIndex((s) => s.site.tenant_id === selected);

  // La elegida pasa al centro, venga del mapa, de la lista o de una flecha.
  useEffect(() => {
    const ul = row.current;
    if (!ul || !selected || selected === shown.current) return;
    const first = shown.current === undefined;
    shown.current = selected;
    const el = ul.querySelector<HTMLElement>(`[data-id="${CSS.escape(selected)}"]`);
    if (!el) return;
    const left = el.offsetLeft - (ul.clientWidth - el.offsetWidth) / 2;
    if (walk && (first || Math.abs(ul.scrollLeft - left) < 2)) {
      const i = walk.stops.findIndex((s) => s.site.tenant_id === selected);
      map.current?.walk(i, i, 0);
    }
    heading.current = Math.abs(ul.scrollLeft - left) < 2 ? undefined : selected;
    ul.scrollTo({ left, behavior: first || calm() ? "instant" : "smooth" });
  }, [selected, walk, map]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(rest.current);
    },
    [],
  );

  const message = "pointer-events-auto mx-auto mb-4 w-[min(86vw,21rem)] rounded-2xl bg-surface p-3";
  if (sites.error && !sites.data)
    return (
      <div className={message}>
        <LoadError error={sites.error} retry={sites.reload} />
      </div>
    );
  if (!sites.data)
    return (
      <div className={message}>
        <Skeleton className="h-48" />
      </div>
    );
  if (found.length === 0)
    return (
      <div className={message}>
        <Empty title="No encontramos nada así">Prueba con otra palabra o quita el filtro.</Empty>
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
    if (walk) {
      const next = found[i + 1] ?? here;
      map.current?.walk(here.number - 1, next.number - 1, Math.max(0, x - i));
    }
    // Se elige al detenerse: de camino a una lejana se pasa por encima de otras.
    clearTimeout(rest.current);
    rest.current = setTimeout(() => {
      const near = found[Math.round(x)]!.site.tenant_id;
      if (heading.current && near !== heading.current) return;
      byHand();
      if (near === shown.current) return;
      shown.current = near;
      onSelect(near);
    }, 90);
  };
  const arrow =
    "pointer-events-auto absolute -top-8 z-10 hidden size-12 place-items-center rounded-full bg-surface shadow-float transition-transform duration-150 ease-ui active:scale-95 disabled:text-muted disabled:opacity-60 lg:grid";

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Parada anterior"
        disabled={at <= 0}
        onClick={() => onSelect(found[at - 1]!.site.tenant_id)}
        className={cx(arrow, "right-19")}
      >
        <ChevronLeft aria-hidden="true" className="size-6" />
      </button>
      <ul
        ref={row}
        onPointerDown={byHand}
        onTouchStart={byHand}
        onWheel={byHand}
        onScroll={() => (frame.current ||= requestAnimationFrame(follow))}
        className="pointer-events-auto relative flex snap-x snap-mandatory items-end gap-4 overflow-x-auto px-[calc(50%-var(--card)/2)] pb-4 pt-6 [--card:min(84vw,21rem)] [scrollbar-width:none]"
      >
        {found.map((s) => {
          const id = s.site.tenant_id;
          return (
            <li
              key={id}
              data-id={id}
              className={cx("w-(--card) shrink-0 snap-center", id === selected && "z-1")}
            >
              <SiteCard
                stop={s}
                selected={id === selected}
                booked={mine.booked.get(id)}
                rating={ratings?.find((r) => r.tenant_id === id)}
                card={mine.cards.get(id)}
                onSelect={() => onSelect(id)}
              />
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        aria-label="Parada siguiente"
        disabled={at >= found.length - 1}
        onClick={() => onSelect(found[at + 1]!.site.tenant_id)}
        className={cx(arrow, "right-4")}
      >
        <ChevronRight aria-hidden="true" className="size-6" />
      </button>
    </div>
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
