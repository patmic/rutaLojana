import type { SiteSummary } from "@localidad/api-sdk";
import { cx, InDevelopment, RouteIcon, Sheet } from "@localidad/design-system";
import type { MapTone, Travel } from "@localidad/map-kit";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  LocateFixed,
  Moon,
  Pencil,
  Play,
  Plus,
  Route,
  Search,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ModeSwitch } from "./Guidance";
import { shortName } from "./open";
import { RouteRows } from "./Routes";
import { byText, metersText, MY_WALK, timeText, type Walk } from "./walk";

const dark = "pointer-events-auto rounded-[1.4rem] bg-[#17203a] text-white shadow-float";
const press = "transition-transform duration-150 ease-ui active:scale-[0.97]";

/** Un ícono. En computadora, su nombre sale al pasar el mouse. */
function Tool({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  /** Encendido: queda a la vista cómo apagarlo. */
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const open = "group-hover/tool:grid-cols-[1fr] group-focus-visible/tool:grid-cols-[1fr]";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "group/tool pointer-events-auto flex h-12 min-w-12 items-center justify-center rounded-full px-3.5 text-base font-semibold shadow-float",
        on ? "bg-[#17203a] text-white" : "bg-surface text-ink",
        press,
      )}
    >
      {children}
      <span
        aria-hidden="true"
        className={cx(
          "hidden transition-[grid-template-columns] duration-300 ease-ui motion-reduce:transition-none lg:grid",
          on ? "grid-cols-[1fr]" : `grid-cols-[0fr] ${open}`,
        )}
      >
        <span className="overflow-hidden whitespace-nowrap">
          <span className="pl-2">{label}</span>
        </span>
      </span>
    </button>
  );
}

/** Lo que flota arriba del mapa: la ruta elegida, o los pasos si ya se la camina. */
export function MapBar({
  walk,
  walks,
  at,
  guiding,
  by,
  onBy,
  tone,
  seeingAll,
  in3D,
  on3D,
  search,
  account,
  onClearSearch,
  onBackToSearch,
  onWalk,
  onCreate,
  onStart,
  onStop,
  onStep,
  onTone,
  onOverview,
  onLocate,
}: {
  walk?: Walk;
  walks: Walk[];
  /** Posición de la parada elegida en la ruta. */
  at: number;
  guiding: boolean;
  by: Travel;
  onBy: (by: Travel) => void;
  tone: MapTone;
  /** El mapa muestra la ruta completa. */
  seeingAll: boolean;
  /** En la versión ligera, si el mapa está en 3D. Sin valor no se ofrece cambiarlo. */
  in3D?: boolean;
  on3D: () => void;
  /** Lo que se está buscando en toda la ciudad. */
  search: string;
  /** La cuenta, en la esquina. */
  account?: ReactNode;
  onClearSearch: () => void;
  onBackToSearch: () => void;
  onWalk: (id: string) => void;
  onCreate: () => void;
  onStart: () => void;
  onStop: () => void;
  onStep: (i: number) => void;
  onTone: () => void;
  onOverview: () => void;
  onLocate: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2.5">
      {walk && guiding ? (
        <Guide walk={walk} at={at} onStop={onStop} onStep={onStep} />
      ) : (
        <RoutePicker
          walk={walk}
          walks={walks}
          search={search}
          onClearSearch={onClearSearch}
          onBackToSearch={onBackToSearch}
          onWalk={onWalk}
          onCreate={onCreate}
          onStart={onStart}
        />
      )}
      {walk && <ModeSwitch by={by} onBy={onBy} className="grid-flow-col" />}
      <div className="ml-auto flex flex-col items-end gap-2 lg:flex-row">
        {walk && (
          <Tool label={seeingAll ? "Regresar" : "Toda la ruta"} on={seeingAll} onClick={onOverview}>
            {seeingAll ? (
              <Undo2 aria-hidden="true" className="size-5 shrink-0" />
            ) : (
              <Route aria-hidden="true" className="size-5 shrink-0" />
            )}
          </Tool>
        )}
        {in3D !== undefined && (
          <Tool label={in3D ? "Volver al mapa 2D" : "Ver en 3D"} on={in3D} onClick={on3D}>
            <span aria-hidden="true">3D</span>
          </Tool>
        )}
        <Tool label="Dónde estoy" onClick={onLocate}>
          <LocateFixed aria-hidden="true" className="size-5 shrink-0" />
        </Tool>
        <Tool label={tone === "day" ? "Modo nocturno" : "Modo de día"} onClick={onTone}>
          {tone === "day" ? (
            <Moon aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <Sun aria-hidden="true" className="size-5 shrink-0" />
          )}
        </Tool>
        {account}
      </div>
    </div>
  );
}

/** La ruta elegida. Su flecha despliega las demás ahí mismo, sobre el mapa. */
function RoutePicker({
  walk,
  walks,
  search,
  onClearSearch,
  onBackToSearch,
  onWalk,
  onCreate,
  onStart,
}: {
  walk?: Walk;
  walks: Walk[];
  search: string;
  onClearSearch: () => void;
  onBackToSearch: () => void;
  onWalk: (id: string) => void;
  onCreate: () => void;
  onStart: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const expanded = open && !search;
  // Se cierra al tocar fuera o con Escape.
  useEffect(() => {
    if (!expanded) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  const own = walks.find((w) => w.id === MY_WALK);
  // En el mismo orden que el panel: por la ciudad, por antojo y la tuya.
  const sorted = (["ciudad", "antojo", "mia"] as const).flatMap((kind) =>
    walks.filter((w) => w.kind === kind),
  );
  return (
    <div ref={box} className="relative min-w-0">
      <div className={cx(dark, "flex min-w-0 items-center gap-1 p-1.5")}>
        <button
          type="button"
          aria-expanded={search ? undefined : expanded}
          onClick={() => (search ? onBackToSearch() : setOpen(!open))}
          className={cx(
            "flex min-h-12 min-w-0 items-center gap-3 rounded-full pr-3 text-left hover:bg-white/8",
            walk ? "pl-0" : "pl-3",
            press,
          )}
        >
          {walk && (
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white">
              <RouteIcon route={walk.id} className="size-7" />
            </span>
          )}
          <span className="min-w-0 leading-tight">
            <strong className="block truncate font-heading text-lg font-bold">
              {walk?.name ?? (search ? `"${search}"` : "Toda la ciudad")}
            </strong>
            {walk && (
              <span className="block whitespace-nowrap text-sm text-white/80">
                {walk.stops.length} paradas, {metersText(walk.meters)}, {timeText(walk.seconds)}
              </span>
            )}
          </span>
          {search ? (
            <Search aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className={cx(
                "size-5 shrink-0 transition-[rotate] duration-300 ease-ui",
                expanded && "rotate-180",
              )}
            />
          )}
          <span className="sr-only">
            {search ? "Volver a la búsqueda" : expanded ? "Cerrar las rutas" : "Cambiar ruta"}
          </span>
        </button>
        {search && (
          <button
            type="button"
            onClick={onClearSearch}
            className={cx(
              "flex min-h-12 items-center gap-2 whitespace-nowrap rounded-full bg-white/10 px-4 text-base font-semibold",
              press,
            )}
          >
            <X aria-hidden="true" className="size-4" /> Quitar búsqueda
          </button>
        )}
        {walk && (
          <button
            type="button"
            onClick={onStart}
            className={cx(
              "flex min-h-12 items-center gap-2 whitespace-nowrap rounded-full bg-[#d23d1f] px-4 text-base font-semibold",
              press,
            )}
          >
            <Play aria-hidden="true" className="size-4" /> Iniciar ruta
          </button>
        )}
      </div>
      {expanded && (
        <ul
          aria-label="Rutas"
          className="pointer-events-auto absolute left-0 top-full mt-2 max-h-[calc(100dvh-7rem)] w-[26rem] overflow-y-auto overscroll-contain rounded-[1.35rem] bg-surface text-ink shadow-float transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
        >
          <RouteRows
            walks={sorted}
            walk={walk}
            onWalk={(id) => {
              setOpen(false);
              onWalk(id);
            }}
          />
          <li>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onCreate();
              }}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-base font-semibold hover:bg-ink/4"
            >
              {own ? (
                <Pencil aria-hidden="true" className="size-5" />
              ) : (
                <Plus aria-hidden="true" className="size-5" />
              )}
              {own ? "Cambiar mi ruta" : "Crear mi ruta"}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

function Guide({
  walk,
  at,
  onStop,
  onStep,
}: {
  walk: Walk;
  at: number;
  onStop: () => void;
  onStep: (i: number) => void;
}) {
  const stop = walk.stops[at]!;
  const { site } = stop;
  const [front, setFront] = useState(false);
  const last = at === walk.stops.length - 1;
  const button = cx(
    "flex min-h-12 items-center justify-center gap-2 rounded-full px-2.5 text-base sm:px-3.5 font-semibold",
    press,
  );
  return (
    <section aria-label="Recorrido" className={cx(dark, "w-full p-2 sm:w-[27rem]")}>
      <div className="flex items-start gap-2 pl-2">
        <div className="min-w-0 flex-1 py-1 leading-tight" aria-live="polite">
          <p className="text-sm text-white/80">
            Parada {at + 1} de {walk.stops.length}
            {at > 0 && `, a ${timeText(stop.seconds)} ${byText[walk.by]}`}
          </p>
          <p className="truncate font-heading text-xl font-bold">{shortName(site)}</p>
        </div>
        <button
          type="button"
          onClick={() => setFront(true)}
          className={cx(
            "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-base font-semibold hover:bg-white/10",
            press,
          )}
        >
          <Camera aria-hidden="true" className="size-5" /> Entrada
        </button>
        <button
          type="button"
          aria-label="Terminar el recorrido"
          onClick={onStop}
          className={cx(
            "grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10",
            press,
          )}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <progress
        aria-hidden="true"
        value={at + 1}
        max={walk.stops.length}
        className="mx-2 my-2 block h-1 w-[calc(100%-1rem)] appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-[#ff8a5c] [&::-webkit-progress-bar]:bg-white/20 [&::-webkit-progress-value]:bg-[#ff8a5c]"
      />
      <div className="flex gap-1.5">
        <button
          type="button"
          aria-label="Parada anterior"
          disabled={at === 0}
          onClick={() => onStep(at - 1)}
          className={cx(button, "bg-white/10 disabled:opacity-40")}
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => (last ? onStop() : onStep(at + 1))}
          className={cx(button, "flex-1 bg-[#d23d1f]")}
        >
          {last ? "Terminar" : "Siguiente"}
          {!last && <ArrowRight aria-hidden="true" className="size-5" />}
        </button>
      </div>
      <EntranceSheet site={site} open={front} onClose={() => setFront(false)} />
    </section>
  );
}

/** Cómo se ve la entrada del local, para reconocerla al llegar. */
export function EntranceSheet({
  site,
  open,
  onClose,
}: {
  site: SiteSummary;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} title="¿Cuál es la entrada?" onClose={onClose}>
      <div className="grid gap-4 pb-2 text-ink">
        <p className="text-lg">
          <strong>{site.display_name}</strong>
          {site.address && <span className="block text-muted">{site.address}</span>}
        </p>
        <InDevelopment title="Foto de la entrada" icon={<Camera />}>
          Aquí verás una foto actual de la fachada, para reconocer el local al llegar.
        </InDevelopment>
      </div>
    </Sheet>
  );
}

/** Las herramientas del mapa en el celular: una sola pieza a mano del pulgar. */
export function MapTools({
  walk,
  tone,
  seeingAll,
  in3D,
  on3D,
  onTone,
  onOverview,
  onLocate,
}: {
  walk: boolean;
  tone: MapTone;
  seeingAll: boolean;
  in3D?: boolean;
  on3D: () => void;
  onTone: () => void;
  onOverview: () => void;
  onLocate: () => void;
}) {
  const button = "press grid size-11 place-items-center [&_svg]:size-5.5";
  return (
    <div className="grid divide-y divide-line overflow-hidden rounded-full bg-surface text-ink shadow-float">
      {walk && (
        <button
          type="button"
          aria-pressed={seeingAll}
          aria-label={seeingAll ? "Regresar a la parada" : "Ver toda la ruta"}
          onClick={onOverview}
          className={cx(button, seeingAll && "bg-primary text-on-primary")}
        >
          {seeingAll ? <Undo2 aria-hidden="true" /> : <Route aria-hidden="true" />}
        </button>
      )}
      {in3D !== undefined && (
        <button
          type="button"
          aria-pressed={in3D}
          aria-label={in3D ? "Volver al mapa 2D" : "Ver en 3D"}
          onClick={on3D}
          className={cx(button, "font-bold", in3D && "bg-primary text-on-primary")}
        >
          <span aria-hidden="true">3D</span>
        </button>
      )}
      <button type="button" aria-label="Ver dónde estoy" onClick={onLocate} className={button}>
        <LocateFixed aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={tone === "day" ? "Modo nocturno" : "Modo de día"}
        onClick={onTone}
        className={button}
      >
        {tone === "day" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
      </button>
    </div>
  );
}
