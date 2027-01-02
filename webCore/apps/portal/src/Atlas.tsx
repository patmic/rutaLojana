import {
  openState,
  sendDemand,
  type SiteRating,
  type SiteSummary,
  type WalkRoute,
} from "@localidad/api-sdk";
import {
  cx,
  Empty,
  LoadError,
  RouteBadge,
  Skeleton,
  toast,
  type useAsync,
} from "@localidad/design-system";
import {
  CityMap,
  stirred,
  type MapHandle,
  type MapPin,
  type MapTone,
  type Travel,
} from "@localidad/map-kit";
import { read, useDesktop, useLite, write, type Account } from "@localidad/site-kit";
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Navigation,
  Play,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Activity } from "./Activity";
import { useAhead, useHint } from "./ahead";
import { AccountLink, Brand, Tabs } from "./App";
import { Dock, DOCK, type Detent } from "./Dock";
import { inside, openDoor } from "./Door";
import { GuideCard, ModeSwitch, ResumeCard } from "./Guidance";
import { EntranceSheet, MapBar, MapTools } from "./MapBar";
import { openHref, prepareOpening, shortName } from "./open";
import { changePanel, SidePanel, type PanelMode } from "./Panel";
import { PassDoor } from "./Pass";
import { Rewards } from "./Rewards";
import type { PanelPage } from "./route";
import { Routes, type RoutesView } from "./Routes";
import { guideUrl, ratingOf, SiteCard, SiteIcon } from "./SiteCard";
import { SiteFrames } from "./SiteFrame";
import { useTone } from "./tone";
import { useDrafts } from "./useDrafts";
import { useGuide } from "./useGuide";
import { useJourney, type Progress } from "./useJourney";
import { useMine, type Mine } from "./useMine";
import { useMode, useTravel } from "./useTravel";
import {
  badgeOf,
  buildWalks,
  byText,
  metersText,
  MY_WALK,
  myWalk,
  timeText,
  type Stop,
  type Walk,
} from "./walk";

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
const MAP_KEY = "rl:mapa3d";
const visit = () => sessionStorage;
/** El panel ocupa dos séptimos de la pantalla, y nunca menos que esto, en rem. */
const PANEL_MIN_REM = 25;
const panelWidth = () =>
  Math.round(
    Math.max(
      PANEL_MIN_REM * parseFloat(getComputedStyle(document.documentElement).fontSize),
      (innerWidth * 2) / 7,
    ),
  );
function usePanelWidth() {
  const [width, setWidth] = useState(panelWidth);
  useEffect(() => {
    const measure = () => setWidth(panelWidth());
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  return width;
}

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
  const map = useRef<MapHandle>(null);
  const [seeingAll, setSeeingAll] = useState(false);
  const lite = useLite();
  /** En la versión ligera el mapa va en 2D; el 3D se carga solo si lo piden. */
  const [in3D, setIn3D] = useState(() => read<boolean>(MAP_KEY, visit) ?? false);
  const toggle3D = () => {
    setSeeingAll(false);
    setIn3D(!in3D);
    write(MAP_KEY, !in3D, visit);
  };
  const [tone, toggleTone] = useTone();
  const [search, setSearch] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [bookable, setBookable] = useState(false);
  const [myStops, setMyStops] = useState(() => read<string[]>(MINE_KEY) ?? []);
  const [routeId, setRouteId] = useState(() => read<string>(ROUTE_KEY));
  const [stopId, setStopId] = useState(() => read<string>(STOP_KEY, visit));
  const [hit, setHit] = useState<string>();
  const [guiding, setGuiding] = useState(() => read<boolean>(GUIDE_KEY, visit) ?? false);
  const [routesView, setRoutesView] = useState<RoutesView>("paradas");
  const [mode, setMode] = useState<PanelMode>(() => read<PanelMode>(PANEL_KEY) ?? "open");
  /** En el celular, cuánto se ve de la hoja de abajo. */
  const [detent, setDetent] = useState<Detent>(() => (history.state?.list ? "full" : "card"));
  const [peek, setPeek] = useState(false);
  const mine = useMine(account, `${page}/${param}`);
  const drafts = useDrafts(`${page}/${param}`);

  useEffect(() => write(STOP_KEY, stopId, visit), [stopId]);
  useEffect(() => write(GUIDE_KEY, guiding, visit), [guiding]);
  useEffect(() => write(PANEL_KEY, mode === "hidden" ? mode : "open"), [mode]);

  const [by, setBy] = useMode();
  const plainWalks = useMemo(() => {
    const all = sites.data ?? [];
    return [...buildWalks(routes.data ?? [], all), ...myWalk(myStops, all)];
  }, [routes.data, sites.data, myStops]);
  const walks = useTravel(plainWalks, routeId ?? plainWalks[0]?.id, by, () => {
    if (by === "foot") return;
    setBy("foot");
    toast("No pudimos traer las calles para ir en vehículo. Revisa tu conexión.", "info");
  });
  const ready = !!sites.data && !!(routes.data || routes.error);
  const words = plain(search.trim());
  // Quien busca, busca en toda la ciudad.
  const walk = words || !ready ? undefined : (walks.find((w) => w.id === routeId) ?? walks[0]);
  const found = useMemo((): Stop[] => {
    const all: Stop[] =
      walk?.stops ?? (sites.data ?? []).map((site) => ({ site, number: 0, meters: 0, seconds: 0 }));
    const kept = all.filter(
      (s) =>
        (!openOnly || isOpen(s.site)) &&
        (!bookable || s.site.modules.includes("reservations")) &&
        (!words || matches(s.site, words)),
    );
    if (!words) return kept;
    // Primero los que llevan la palabra en su nombre.
    const named = (s: Stop) => (plain(s.site.display_name).includes(words) ? 0 : 1);
    return kept.sort((a, b) => named(a) - named(b));
  }, [walk, sites.data, words, openOnly, bookable]);
  const pins = useMemo(
    () => (ready ? toPins(walks, walk, found, mine.visited, tone) : noPins),
    [ready, walks, walk, found, mine.visited, tone],
  );
  useCountSearch(words, sites.data && found.length);

  // En una ruta siempre hay una parada elegida: al abrir, la primera.
  const wanted = walk ? stopId : hit;
  const selected =
    found.find((s) => s.site.tenant_id === wanted)?.site.tenant_id ??
    (walk ? found[0]?.site.tenant_id : undefined);
  const at = Math.max(0, walk?.stops.findIndex((s) => s.site.tenant_id === selected) ?? 0);
  /** Lo pidieron: el panel sale a mostrarlo, aunque estuviera escondido. */
  const show = () => {
    if (mode === "hidden") setMode("open");
  };
  const open = (id: string) => {
    show();
    bring(id);
  };
  /** Pone el negocio en el panel sin mostrarlo: escondido, sigue escondido. */
  const bring = (id: string, replace = false) => {
    const site = sites.data?.find((s) => s.tenant_id === id);
    if (!site) return;
    prepareOpening(site);
    if (replace) location.replace(openHref(site));
    else location.hash = openHref(site);
  };
  const select = (id: string) => {
    if (walk) setStopId(id);
    else setHit(id);
    // Con un negocio abierto al lado, el panel y el mapa hablan siempre del mismo.
    if (desktop && page === "n" && id !== param) bring(id, true);
  };
  const chooseWalk = (id: string) => {
    if (!desktop) setDetent("card");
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
  const stop = walk?.stops[at]?.site;
  const target = useMemo(
    () =>
      guiding && stop && stop.latitude !== null && stop.longitude !== null
        ? {
            id: stop.tenant_id,
            name: shortName(stop),
            at: [stop.longitude, stop.latitude] as [number, number],
          }
        : undefined,
    [guiding, stop],
  );
  const guide = useGuide(target, by);
  const journey = useJourney(
    account,
    walk && selected
      ? {
          route_id: walk.id,
          stops: walk.id === MY_WALK ? myStops : [],
          stop_id: selected,
          travel: by,
          active: guiding,
        }
      : undefined,
    (j) => {
      if (!j.active) setGuiding(false);
      else if (findOffer(j, plainWalks, sites.data ?? [])) resume(j);
    },
  );
  /** Sigue la ruta donde quedó en el otro equipo. */
  const resume = (j: Progress) => {
    if (j.route_id === MY_WALK) {
      setMyStops(j.stops);
      write(MINE_KEY, j.stops);
    }
    setRouteId(j.route_id);
    write(ROUTE_KEY, j.route_id);
    setStopId(j.stop_id);
    setBy(j.travel);
    setSearch("");
    setOpenOnly(false);
    setBookable(false);
    setGuiding(true);
  };
  const offered = journey.offer && findOffer(journey.offer, plainWalks, sites.data ?? []);
  const start = () => {
    setOpenOnly(false);
    setGuiding(true);
    setDetent("card");
    // En computadora caben los dos: el negocio en el panel y el camino en el mapa.
    if (desktop && selected) bring(selected);
  };
  // Para volver de un negocio a la sección desde la que se abrió.
  const from = useRef<Exclude<PanelPage, "n">>("mapa");
  if (page !== "n") from.current = page;
  // Al tocar una parada, su fila queda a la vista en la lista. Con la lista guardada no se mide
  // nada: se acomoda al subirla.
  const listed = desktop || detent === "full";
  useEffect(() => {
    if (!listed) return;
    const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(selected ?? "")}"]`);
    // Solo se mueve la lista; scrollIntoView movería también la pantalla.
    const scroller = row?.closest<HTMLElement>("[data-scroller]");
    if (!row || !scroller) return;
    const a = row.getBoundingClientRect();
    const b = scroller.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom)
      scroller.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  }, [selected, listed]);

  const panelSize = usePanelWidth();
  const panel = desktop && mode !== "hidden" ? panelSize : 0;
  const padding = useMemo(
    () =>
      desktop
        ? { top: guiding ? 250 : 110, bottom: 334, left: panel, right: 0 }
        : {
            top: DOCK.top + (guiding ? 96 : 24),
            bottom: DOCK.tabs + (detent === "min" ? DOCK.min : DOCK.card),
            left: 0,
            right: 0,
          },
    [desktop, panel, guiding, detent === "min"],
  );

  // «Ver los negocios» desde Reservas: la lista a la vista, solo con los que reciben reservas.
  useEffect(() => {
    if (page !== "mapa" || param !== "reservas") return;
    setBookable(true);
    setSearch("");
    setRoutesView("paradas");
    if (!desktop) setDetent("full");
    else if (mode === "hidden") setMode("open");
    // Sin `location.replace`: avisaría un "atrás" y en el celular bajaría la lista recién abierta.
    history.replaceState(history.state, "", "#/mapa");
    dispatchEvent(new HashChangeEvent("hashchange"));
  }, [page, param]);

  useBackLowers(!desktop && page === "mapa" && detent === "full", page === "mapa", (up) =>
    setDetent(up ? "full" : "card"),
  );

  /** Las rutas se abren y se cierran con el mismo botón: al cerrar, todo vuelve a su lugar. */
  const routesOpen =
    page === "mapa" &&
    routesView !== "paradas" &&
    !words &&
    (desktop ? mode !== "hidden" : detent === "full");
  const beforeRoutes = useRef<{ hash: string; mode: PanelMode; detent: Detent }>(undefined);
  /** El negocio al que se regresa: se muestra tal como quedó, sin llevarlo a otra sección. */
  const [resumed, setResumed] = useState<string>();
  useEffect(() => {
    if (page !== "n") setResumed(undefined);
  }, [page]);
  const toggleRoutes = () => {
    if (!routesOpen) {
      beforeRoutes.current = { hash: page === "mapa" ? "" : location.hash, mode, detent };
      return showRoutes("rutas");
    }
    const before = beforeRoutes.current;
    beforeRoutes.current = undefined;
    setRoutesView("paradas");
    if (!desktop) return setDetent(before?.detent ?? "card");
    if (before) setMode(before.mode);
    if (before?.hash) {
      setResumed(before.hash);
      location.hash = before.hash;
    }
  };
  const showRoutes = (v: RoutesView) => {
    setRoutesView(v);
    setSearch("");
    if (page !== "mapa") location.hash = "#/mapa";
    if (desktop) {
      if (mode === "hidden") setMode("open");
    } else setDetent("full");
  };

  const list = (
    <Routes
      sites={sites}
      walks={walks}
      walk={walk}
      found={found}
      selected={selected}
      mine={mine}
      ratings={ratings}
      view={routesView}
      onView={setRoutesView}
      search={search}
      onSearch={setSearch}
      openOnly={openOnly}
      onOpenOnly={setOpenOnly}
      bookable={bookable}
      onBookable={setBookable}
      onWalk={chooseWalk}
      compact={!desktop}
      onSelect={(id) => {
        if (id === selected && desktop) return open(id);
        select(id);
        setDetent("card");
      }}
      myStops={myStops}
      onSaveMine={saveMine}
    />
  );
  // Guardada, la lista se dibuja de nuevo solo si cambia lo que dice, y no al pasar cada ficha.
  const about = [sites.data, sites.error, walk, found, ratings, mine];
  const lastList = useRef({ list, about });
  if (listed || about.some((v, i) => v !== lastList.current.about[i]))
    lastList.current = { list, about };

  // Mientras la página vuelve a su ficha, todavía se tiene que ver.
  const [leaving, setLeaving] = useState<string>();
  useEffect(() => {
    if (desktop) return setLeaving(undefined);
    if (page === "n") return setLeaving(param);
    const timer = setTimeout(() => setLeaving(undefined), 560);
    return () => clearTimeout(timer);
  }, [desktop, page, param]);

  const [hint, look] = useHint();
  const ahead = useAhead({
    line: (walk?.stops ?? found).map((s) => s.site.tenant_id),
    here: page === "n" ? param : selected,
    inside: page === "n",
    hint: hint !== param ? hint : undefined,
    desktop,
    sites: sites.data,
  });
  const frames = (
    <SiteFrames
      active={page === "n" ? param : leaving}
      view={page === "n" && resumed !== openHref({ tenant_id: param }, view) ? view : undefined}
      ahead={ahead}
      room={desktop ? 128 : 0}
      sites={sites.data}
    />
  );
  const content =
    page === "pedidos" || page === "reservas" ? (
      <Activity key={page} kind={page} account={account} sites={sites.data ?? []} drafts={drafts} />
    ) : page === "premios" ? (
      <Rewards account={account} sites={sites.data ?? []} />
    ) : (
      lastList.current.list
    );
  const name = account.customer?.name.split(" ")[0];
  const scroller = "min-h-0 flex-1 overflow-y-auto overscroll-contain";
  const wide = desktop && mode === "wide";
  // Lo de la persona usa la misma hoja, abierta; bajarla devuelve al mapa.
  const shownDetent: Detent = page === "mapa" || page === "n" ? detent : "full";
  const moveDock = (d: Detent) => {
    setDetent(d);
    if (page !== "mapa" && page !== "n" && d !== "full") location.hash = "#/mapa";
  };
  useEffect(() => {
    if (page === "mapa") setDetent((d) => (from.current === "mapa" ? d : "card"));
  }, [page]);

  // La página del negocio trae su propio botón de volver.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === "rl:volver")
        location.hash = `#/${from.current}`;
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  // La ficha elegida es la puerta del negocio: de su foto sale y a ella vuelve.
  const layer = useRef<HTMLDivElement>(null);
  // Se deja medida apenas la ficha se detiene: así la apertura parte de su foto.
  useEffect(() => {
    // La versión ligera abre con un fundido: no le hace falta la medida.
    if (desktop || lite) return;
    const timer = setTimeout(openFrom, 560);
    addEventListener("resize", openFrom);
    return () => {
      clearTimeout(timer);
      removeEventListener("resize", openFrom);
    };
  }, [desktop, lite, selected, detent, page, sites.data]);
  const openFrom = () => {
    const photo = document.querySelector("article[data-selected] [data-photo]");
    const b = photo?.getBoundingClientRect();
    if (!b?.width || b.left < 0 || b.right > innerWidth) return;
    layer.current?.style.setProperty(
      "--from",
      `inset(${b.top}px ${innerWidth - b.right}px ${innerHeight - b.bottom}px ${b.left}px round 1.35rem)`,
    );
  };

  const carousel = (
    <Carousel
      key={walk ? `${walk.id}:${walk.map.points.join()}` : "todas"}
      sites={sites}
      found={found}
      ratings={ratings}
      walk={walk}
      walks={walks}
      map={map}
      mine={mine}
      walking={guiding}
      by={by}
      selected={selected}
      onSelect={select}
      onOpen={show}
    />
  );
  /** Lo que la guía tiene que decir, o la ruta que quedó empezada en otro equipo. */
  const notice = (className?: string) =>
    guide.guidance && target ? (
      <GuideCard
        guidance={guide.guidance}
        stop={target.name}
        by={by}
        voice={guide.voice}
        onVoice={guide.setVoice}
        onRetry={guide.retry}
        className={className}
      />
    ) : offered ? (
      <ResumeCard
        route={offered.walk.name}
        at={offered.at + 1}
        total={offered.walk.stops.length}
        onResume={() => void journey.accept()}
        onDismiss={journey.dismiss}
        className={className}
      />
    ) : null;
  return (
    <div
      data-guiding={guiding || undefined}
      onPointerOver={look}
      onPointerDown={look}
      className="fixed inset-0 overflow-clip [--rl-map-credits-left:4.25rem] [--rl-map-credits:0.75rem] lg:[--rl-map-credits:3.5rem]"
      style={
        {
          "--panel-size": `${panelSize}px`,
          "--panel": peek ? "var(--panel-size)" : `${panel}px`,
        } as CSSProperties
      }
    >
      <div inert={wide || (!desktop && page === "n")} className="absolute inset-0">
        <CityMap
          ref={map}
          flat={lite && !in3D}
          pins={pins}
          route={walk?.map}
          guide={guide.map}
          selected={selected}
          onSelect={(id) => (id === selected ? open(id) : select(id))}
          tone={tone}
          padding={padding}
          onOverview={setSeeingAll}
          onLocateError={(why) =>
            toast(
              why === "away"
                ? "Estás fuera de la parte de Loja que muestra este mapa."
                : "No pudimos ver tu ubicación. Revisa el permiso del navegador.",
              "info",
            )
          }
        />
        {desktop ? (
          <>
            <div className="map-free pointer-events-none absolute right-0 top-0 z-20 p-4 left-(--panel)">
              <MapBar
                walk={walk}
                walks={walks}
                at={at}
                guiding={guiding}
                by={by}
                onBy={setBy}
                tone={tone}
                seeingAll={seeingAll}
                in3D={lite ? in3D : undefined}
                on3D={toggle3D}
                search={search.trim()}
                account={
                  <AccountLink
                    name={name}
                    className="pointer-events-auto min-h-12 bg-surface shadow-float"
                  />
                }
                onClearSearch={() => setSearch("")}
                onBackToSearch={openSearch}
                onWalk={chooseWalk}
                onCreate={() => showRoutes("crear")}
                onStart={start}
                onStop={() => setGuiding(false)}
                onStep={(i) => select(walk!.stops[i]!.site.tenant_id)}
                onTone={toggleTone}
                onOverview={() => map.current?.overview()}
                onLocate={() => map.current?.locate()}
              />
              {notice("mt-2.5 w-full sm:w-[27rem]")}
            </div>
            <div className="map-free pointer-events-none absolute bottom-0 right-0 z-10 left-(--panel)">
              {carousel}
            </div>
          </>
        ) : (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-1 bg-linear-to-b from-background via-background/80 via-55% to-transparent pb-7 pl-3 pr-2 pt-[max(0.4rem,env(safe-area-inset-top))]">
              <Brand className="pointer-events-auto mr-auto min-h-12" />
              {inside && (
                <button
                  type="button"
                  aria-label="Abrir en el navegador"
                  onClick={openDoor}
                  className="press pointer-events-auto grid size-11 place-items-center rounded-full"
                >
                  <ExternalLink aria-hidden="true" className="size-5.5" />
                </button>
              )}
              <button
                type="button"
                aria-label="Buscar un negocio"
                onClick={openSearch}
                className="press pointer-events-auto grid size-11 place-items-center rounded-full"
              >
                <Search aria-hidden="true" className="size-6" />
              </button>
              <PassDoor name={name} />
            </div>
            {page === "mapa" && (
              <div
                className="pointer-events-none absolute inset-x-3 z-10"
                style={{ top: `calc(${DOCK.top}px + env(safe-area-inset-top))` }}
              >
                {notice()}
              </div>
            )}
            {walk && (
              <div
                className="above-dock absolute left-3 z-10"
                style={{
                  bottom: `calc(${DOCK.tabs + (detent === "min" ? DOCK.min : DOCK.card) + 12}px + env(safe-area-inset-bottom))`,
                }}
              >
                <ModeSwitch by={by} onBy={setBy} />
              </div>
            )}
            <div
              className="above-dock absolute right-3 z-10"
              style={{
                bottom: `calc(${DOCK.tabs + (detent === "min" ? DOCK.min : DOCK.card) + 12}px + env(safe-area-inset-bottom))`,
              }}
            >
              <MapTools
                walk={!!walk}
                tone={tone}
                seeingAll={seeingAll}
                in3D={lite ? in3D : undefined}
                on3D={toggle3D}
                onTone={toggleTone}
                onOverview={() => map.current?.overview()}
                onLocate={() => map.current?.locate()}
              />
            </div>
          </>
        )}
      </div>

      {desktop ? (
        <SidePanel
          mode={mode}
          onMode={(m) => changePanel(mode, m, mode !== "hidden" || peek, setMode)}
          onPeek={setPeek}
          bare={page === "n"}
          header={
            <>
              <Brand />
              {wide && <AccountLink name={name} className="hover:bg-ink/5" />}
            </>
          }
        >
          <div
            className={cx(
              "relative flex min-h-0 flex-1 flex-col overflow-hidden",
              page !== "n" && "mt-3",
            )}
          >
            {page !== "n" && (
              <>
                <Tabs
                  current={page}
                  routes
                  drafts={drafts.length > 0}
                  className="mx-5 mb-3 rounded-2xl bg-ink/6 p-1"
                />
                <main
                  data-scroller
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
          <Dock
            detent={shownDetent}
            onDetent={moveDock}
            progress={guiding && walk ? (at + 1) / walk.stops.length : undefined}
            header={
              page === "mapa" || page === "n" ? (
                <DockHeader
                  walk={walk}
                  at={at}
                  guiding={guiding}
                  search={search.trim()}
                  routesOpen={routesOpen}
                  onRoutes={() => (words ? openSearch() : toggleRoutes())}
                  onClearSearch={() => setSearch("")}
                  onStart={start}
                  onStop={() => setGuiding(false)}
                  onNext={() =>
                    at + 1 < walk!.stops.length
                      ? select(walk!.stops[at + 1]!.site.tenant_id)
                      : setGuiding(false)
                  }
                />
              ) : (
                <>
                  <h1 className="flex-1 text-[1.75rem] leading-none">
                    {page === "pedidos"
                      ? "Tus pedidos"
                      : page === "reservas"
                        ? "Tus reservas"
                        : "Tus premios"}
                  </h1>
                  <a
                    href="#/mapa"
                    aria-label="Volver al mapa"
                    className="press grid size-11 place-items-center rounded-full"
                  >
                    <X aria-hidden="true" className="size-6" />
                  </a>
                </>
              )
            }
            peek={carousel}
          >
            <main key={page === "n" ? from.current : page} className="px-4 pb-6 pt-1">
              {page === "n" ? lastList.current.list : content}
            </main>
          </Dock>
          <Tabs
            current={page}
            routes={false}
            drafts={drafts.length > 0}
            className="absolute inset-x-0 bottom-0 z-30 border-t border-line bg-background pb-[env(safe-area-inset-bottom)]"
          />
          <div
            ref={layer}
            inert={page !== "n"}
            data-closed={page !== "n" || undefined}
            className="site-layer absolute inset-0 z-40 bg-background"
          >
            {frames}
          </div>
        </>
      )}
    </div>
  );

  function openSearch() {
    // Dentro del toque: así el celular abre el teclado de una vez.
    flushSync(() => {
      setRoutesView("paradas");
      if (!desktop) setDetent("full");
      else if (mode === "hidden") setMode("open");
      if (page !== "mapa") location.hash = "#/mapa";
    });
    document.querySelector<HTMLInputElement>("main input[type=search]")?.focus();
  }
}

/**
 * En el celular, "atrás" baja la lista en vez de salir del mapa. La lista arriba es un paso más
 * del historial; si se baja de otra forma, ese paso se retira.
 */
function useBackLowers(up: boolean, here: boolean, move: (up: boolean) => void) {
  const was = useRef(up);
  useEffect(() => {
    if (up && !history.state?.list) history.pushState({ list: true }, "");
    // Si se fue a otra página, el paso queda: al regresar, la lista sigue como estaba.
    if (!up && was.current && here && history.state?.list) history.back();
    was.current = up;
  }, [up, here]);
  const react = useRef(move);
  react.current = move;
  useEffect(() => {
    const onPop = () => {
      if (["", "mapa"].includes(location.hash.split("/")[1] ?? ""))
        react.current(!!history.state?.list);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
}

const noPins: MapPin[] = [];

/** La ruta empezada en otro equipo, si todavía existe con esa parada. */
function findOffer(j: Progress, walks: Walk[], sites: SiteSummary[]) {
  const all = j.route_id === MY_WALK ? myWalk(j.stops, sites) : walks;
  const walk = all.find((w) => w.id === j.route_id);
  const at = walk?.stops.findIndex((s) => s.site.tenant_id === j.stop_id) ?? -1;
  return walk && at >= 0 ? { walk, at } : undefined;
}

function badgeFor(walks: Walk[], walk: Walk | undefined, id: string, visited: Set<string>) {
  const route = badgeOf(walks, id, walk);
  return route ? { route, visited: visited.has(id) } : undefined;
}

function toPins(
  walks: Walk[],
  walk: Walk | undefined,
  found: Stop[],
  visited: Set<string>,
  tone: MapTone,
): MapPin[] {
  const shown = new Set(found.map((s) => s.site.tenant_id));
  // En una ruta, lo que no pasa el filtro se atenúa pero no se mueve de su lugar.
  return (walk?.stops ?? found).flatMap(({ site: s, number }) => {
    if (s.latitude === null || s.longitude === null) return [];
    const state = openState(s.opening_hours);
    const route = badgeOf(walks, s.tenant_id, walk);
    const been = visited.has(s.tenant_id);
    return [
      {
        id: s.tenant_id,
        latitude: s.latitude,
        longitude: s.longitude,
        label: shortName(s),
        color: s.color,
        icon: <SiteIcon site={s} />,
        badge: route
          ? { icon: <RouteBadge route={route} visited={been} tone={tone} />, visited: been }
          : undefined,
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
  walks,
  map,
  mine,
  walking,
  by,
  selected,
  onSelect,
  onOpen,
}: {
  sites: Sites;
  found: Stop[];
  ratings?: SiteRating[];
  walk?: Walk;
  walks: Walk[];
  map: RefObject<MapHandle | null>;
  mine: Mine;
  walking: boolean;
  by: Travel;
  selected?: string;
  onSelect: (id: string) => void;
  /** Tocaron algo de una ficha que abre su negocio, y no solo la eligieron. */
  onOpen: () => void;
}) {
  const row = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const shown = useRef<string>(undefined);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Hacia dónde va la fila por su cuenta. Mientras no llegue, nada más se elige. */
  const heading = useRef<string>(undefined);
  /** La fila va a una parada lejana: el mapa ya salió directo hacia ella. */
  const direct = useRef(false);
  /** Por dónde iba la fila al salir de su último reposo: varios gestos seguidos son un solo viaje. */
  const began = useRef<number>(undefined);
  const byHand = () => {
    heading.current = undefined;
    direct.current = false;
  };
  // Las fichas no se vuelven a dibujar por recibir otra función: siempre llaman a la última.
  const choose = useRef(onSelect);
  choose.current = onSelect;
  const at = found.findIndex((s) => s.site.tenant_id === selected);

  // La elegida pasa al centro, venga del mapa, de la lista o de una flecha.
  useEffect(() => {
    const ul = row.current;
    if (!ul || !selected || selected === shown.current) return;
    const first = shown.current === undefined;
    const from = found.findIndex((s) => s.site.tenant_id === shown.current);
    shown.current = selected;
    const el = ul.querySelector<HTMLElement>(`[data-id="${CSS.escape(selected)}"]`);
    if (!el) return;
    const left = el.offsetLeft - (ul.clientWidth - el.offsetWidth) / 2;
    const there = Math.abs(ul.scrollLeft - left) < 2;
    const far =
      from >= 0 && Math.abs(found.findIndex((s) => s.site.tenant_id === selected) - from) > 1;
    if (walk && (first || there || far)) {
      const i = walk.stops.findIndex((s) => s.site.tenant_id === selected);
      map.current?.walk(i, i, 0);
    }
    heading.current = there ? undefined : selected;
    direct.current = far && !there;
    ul.scrollTo({ left, behavior: first || calm() ? "instant" : "smooth" });
  }, [selected, walk, map]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(rest.current);
    },
    [],
  );

  const message = "pointer-events-auto mx-3 mb-3 rounded-2xl bg-surface p-3 lg:mx-auto lg:w-90";
  if (sites.error && !sites.data)
    return (
      <div className={message}>
        <LoadError error={sites.error} retry={sites.reload} />
      </div>
    );
  if (!sites.data)
    return (
      <div className={message}>
        <Skeleton className="h-25 lg:h-40" />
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
    stirred();
    began.current ??= Math.round(x);
    // Lanzada más allá de la siguiente, el mapa espera a que la fila se frene y va directo:
    // girar por cada parada del camino lo traba.
    const thrown = Math.abs(x - began.current) > 1.1;
    const stroll = () => {
      const next = found[i + 1] ?? here;
      map.current?.walk(here.number - 1, next.number - 1, Math.max(0, x - i));
    };
    if (walk && !direct.current && !thrown) stroll();
    // Se elige al detenerse: de camino a una lejana se pasa por encima de otras.
    clearTimeout(rest.current);
    rest.current = setTimeout(() => {
      began.current = undefined;
      const near = found[Math.round(x)]!.site.tenant_id;
      if (heading.current && near !== heading.current) return;
      if (walk && thrown) stroll();
      byHand();
      if (near === shown.current) return;
      shown.current = near;
      onSelect(near);
    }, 90);
  };
  const here = found[at]?.site;
  const pill =
    "h-12 place-items-center rounded-full shadow-float transition-transform duration-150 ease-ui active:scale-95";
  const arrow = cx(pill, "grid w-12 bg-surface disabled:text-muted disabled:opacity-60");

  return (
    <div className="relative">
      <div className="pointer-events-auto absolute -top-10 right-4 z-10 hidden gap-2 lg:flex">
        <button
          type="button"
          aria-label="Parada anterior"
          disabled={at <= 0}
          onClick={() => onSelect(found[at - 1]!.site.tenant_id)}
          className={arrow}
        >
          <ChevronLeft aria-hidden="true" className="size-6" />
        </button>
        {here && here.latitude !== null && here.longitude !== null && (
          <a
            href={guideUrl({ latitude: here.latitude, longitude: here.longitude }, by)}
            target="_blank"
            rel="noreferrer"
            className={cx(
              pill,
              "flex items-center gap-2 whitespace-nowrap bg-surface px-4 text-base font-semibold",
            )}
          >
            <Navigation aria-hidden="true" className="size-4" /> Cómo llegar
            <span className="sr-only"> a {here.display_name}</span>
          </a>
        )}
        <button
          type="button"
          aria-label="Parada siguiente"
          disabled={at >= found.length - 1}
          onClick={() => onSelect(found[at + 1]!.site.tenant_id)}
          className={arrow}
        >
          <ChevronRight aria-hidden="true" className="size-6" />
        </button>
      </div>
      <ul
        ref={row}
        onClick={(e) => {
          const at = e.target as Element;
          if (at.closest('a[href^="#"], .stop-card[data-selected] button')) onOpen();
        }}
        onPointerDown={byHand}
        onTouchStart={byHand}
        onWheel={byHand}
        onScroll={() => (frame.current ||= requestAnimationFrame(follow))}
        className="pointer-events-auto relative flex touch-pan-x snap-x snap-mandatory items-end gap-2.5 overflow-x-auto px-[calc(50%-var(--card)/2)] pb-3 pt-1 [--card:calc(100vw-2.75rem)] [scrollbar-width:none] sm:[--card:22rem] lg:gap-4 lg:pb-4 lg:pt-6 lg:[--card:22.5rem]"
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
                walking={walking}
                by={walk?.by ?? by}
                booked={mine.booked.get(id)}
                rating={ratingOf(ratings, id)}
                card={mine.cards.get(id)}
                badge={badgeFor(walks, walk, id, mine.visited)}
                onSelect={() => choose.current(id)}
              />
            </li>
          );
        })}
      </ul>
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

/** Lo que dice la hoja del celular: la ruta, la búsqueda o la parada en la que se va. */
function DockHeader({
  walk,
  at,
  guiding,
  search,
  routesOpen,
  onRoutes,
  onClearSearch,
  onStart,
  onStop,
  onNext,
}: {
  walk?: Walk;
  at: number;
  guiding: boolean;
  search: string;
  routesOpen: boolean;
  onRoutes: () => void;
  onClearSearch: () => void;
  onStart: () => void;
  onStop: () => void;
  onNext: () => void;
}) {
  const [front, setFront] = useState(false);
  const round = "press grid size-11 shrink-0 place-items-center rounded-full";
  const main =
    "press flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#d23d1f] px-4 font-semibold text-white";
  if (walk && guiding) {
    const stop = walk.stops[at]!;
    const last = at === walk.stops.length - 1;
    return (
      <>
        <button
          type="button"
          aria-label="Terminar el recorrido"
          onClick={onStop}
          className={cx(round, "-ml-2.5")}
        >
          <X aria-hidden="true" className="size-6" />
        </button>
        <p className="min-w-0 flex-1 leading-tight" aria-live="polite">
          <strong className="block truncate font-heading text-[1.3rem] leading-none">
            <span className="sr-only">Parada </span>
            {at + 1} de {walk.stops.length}
          </strong>
          <span className="block truncate text-sm text-muted">
            {at > 0 ? `A ${timeText(stop.seconds)} ${byText[walk.by]}` : "Empieza aquí"}
          </span>
        </p>
        <button
          type="button"
          aria-label="Ver la entrada del local"
          onClick={() => setFront(true)}
          className={round}
        >
          <Camera aria-hidden="true" className="size-6" />
        </button>
        <button type="button" onClick={onNext} className={main}>
          {last ? "Terminar" : "Siguiente"}
          {!last && <ChevronRight aria-hidden="true" className="-mr-1.5 size-5" />}
        </button>
        <EntranceSheet site={stop.site} open={front} onClose={() => setFront(false)} />
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-expanded={routesOpen}
        onClick={onRoutes}
        className="press min-w-0 flex-1 text-left"
      >
        <span className="flex items-center gap-1">
          <strong className="truncate font-heading text-[1.55rem] leading-none">
            {walk?.name ?? (search ? `“${search}”` : "Toda la ciudad")}
          </strong>
          {search ? (
            <Search aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className={cx(
                "size-5 shrink-0 transition-[rotate] duration-300 ease-ui",
                routesOpen && "rotate-180",
              )}
            />
          )}
        </span>
        <span className="block truncate text-sm text-muted">
          {walk
            ? `${walk.stops.length} paradas, ${metersText(walk.meters)}, ${timeText(walk.seconds)} ${byText[walk.by]}`
            : "Toca para cambiar la búsqueda"}
        </span>
      </button>
      {search ? (
        <button
          type="button"
          onClick={onClearSearch}
          className={cx(main, "bg-ink text-background")}
        >
          <X aria-hidden="true" className="size-4.5" /> Quitar
        </button>
      ) : (
        walk && (
          <button type="button" onClick={onStart} className={main}>
            <Play aria-hidden="true" className="size-4 fill-current" /> Iniciar
          </button>
        )
      )}
    </>
  );
}
