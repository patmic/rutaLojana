import { directionsUrl } from "@localidad/api-sdk";
import { cx, InDevelopment, Sheet } from "@localidad/design-system";
import type { MapTone } from "@localidad/map-kit";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  LocateFixed,
  Moon,
  Navigation,
  Play,
  Route,
  Search,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { shortName } from "./open";
import { metersText, walkingTime, type Walk } from "./walk";

const dark = "pointer-events-auto rounded-2xl bg-[#0f1d1a] text-white shadow-float";
const press = "transition-transform duration-150 ease-ui active:scale-[0.97]";

function Tool({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "pointer-events-auto grid size-12 place-items-center rounded-full bg-surface text-ink shadow-float",
        press,
      )}
    >
      {children}
    </button>
  );
}

/** Lo que flota arriba del mapa: la ruta elegida, o los pasos si ya se la camina. */
export function MapBar({
  walk,
  at,
  guiding,
  tone,
  seeingAll,
  search,
  onClearSearch,
  onRoutes,
  onStart,
  onStop,
  onStep,
  onTone,
  onOverview,
  onLocate,
}: {
  walk?: Walk;
  /** Posición de la parada elegida en la ruta. */
  at: number;
  guiding: boolean;
  tone: MapTone;
  /** El mapa muestra la ruta completa. */
  seeingAll: boolean;
  /** Lo que se está buscando en toda la ciudad. */
  search: string;
  onClearSearch: () => void;
  onRoutes: () => void;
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
        <div className={cx(dark, "flex min-w-0 items-center gap-1 p-1.5")}>
          <button
            type="button"
            onClick={onRoutes}
            className={cx(
              "flex min-h-12 min-w-0 items-center gap-3 rounded-xl px-3 text-left hover:bg-white/8",
              press,
            )}
          >
            <span className="min-w-0 leading-tight">
              <strong className="block truncate font-heading text-lg font-bold">
                {walk?.name ?? (search ? `"${search}"` : "Toda la ciudad")}
              </strong>
              {walk && (
                <span className="block whitespace-nowrap text-sm text-white/80">
                  {walk.stops.length} paradas, {metersText(walk.meters)}
                </span>
              )}
            </span>
            {search ? (
              <Search aria-hidden="true" className="size-5 shrink-0" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
            )}
            <span className="sr-only">{search ? "Volver a la búsqueda" : "Cambiar ruta"}</span>
          </button>
          {search && (
            <button
              type="button"
              onClick={onClearSearch}
              className={cx(
                "flex min-h-12 items-center gap-2 whitespace-nowrap rounded-xl bg-white/10 px-4 text-base font-semibold",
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
                "flex min-h-12 items-center gap-2 whitespace-nowrap rounded-xl bg-[#cf2a17] px-4 text-base font-semibold",
                press,
              )}
            >
              <Play aria-hidden="true" className="size-4" /> Iniciar ruta
            </button>
          )}
        </div>
      )}
      <div className="ml-auto flex flex-col items-end gap-2 lg:flex-row">
        {walk && (
          <button
            type="button"
            aria-pressed={seeingAll}
            aria-label={seeingAll ? "Regresar" : "Ver toda la ruta"}
            title={seeingAll ? "Regresar" : "Ver toda la ruta"}
            onClick={onOverview}
            className={cx(
              "pointer-events-auto flex min-h-12 min-w-12 items-center justify-center gap-2 whitespace-nowrap rounded-full text-base font-semibold shadow-float lg:px-4",
              seeingAll ? "bg-[#0f1d1a] text-white" : "bg-surface text-ink",
              press,
            )}
          >
            {seeingAll ? (
              <Undo2 aria-hidden="true" className="size-5" />
            ) : (
              <Route aria-hidden="true" className="size-5" />
            )}
            <span className="hidden lg:inline">{seeingAll ? "Regresar" : "Toda la ruta"}</span>
          </button>
        )}
        <Tool label="Ver dónde estoy" onClick={onLocate}>
          <LocateFixed aria-hidden="true" className="size-5" />
        </Tool>
        <Tool label={tone === "day" ? "Modo nocturno" : "Modo de día"} onClick={onTone}>
          {tone === "day" ? (
            <Moon aria-hidden="true" className="size-5" />
          ) : (
            <Sun aria-hidden="true" className="size-5" />
          )}
        </Tool>
      </div>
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
    "flex min-h-12 items-center justify-center gap-2 rounded-xl px-2.5 text-base sm:px-3.5 font-semibold",
    press,
  );
  return (
    <section aria-label="Recorrido" className={cx(dark, "w-full p-2 sm:w-[27rem]")}>
      <div className="flex items-start gap-2 pl-2">
        <div className="min-w-0 flex-1 py-1 leading-tight" aria-live="polite">
          <p className="text-sm text-white/80">
            Parada {at + 1} de {walk.stops.length}
            {at > 0 && `, a ${walkingTime(stop.meters)} de la anterior`}
          </p>
          <p className="truncate font-heading text-xl font-bold">{shortName(site)}</p>
        </div>
        <button
          type="button"
          onClick={() => setFront(true)}
          className={cx(
            "flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-base font-semibold hover:bg-white/10",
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
            "grid size-11 shrink-0 place-items-center rounded-xl hover:bg-white/10",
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
        className="mx-2 my-2 block h-1 w-[calc(100%-1rem)] appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-[#ff5b3d] [&::-webkit-progress-bar]:bg-white/20 [&::-webkit-progress-value]:bg-[#ff5b3d]"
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
        <a
          href={`${directionsUrl({ latitude: site.latitude!, longitude: site.longitude! })}&travelmode=walking`}
          target="_blank"
          rel="noreferrer"
          className={cx(button, "flex-1 whitespace-nowrap bg-white/10")}
        >
          <Navigation aria-hidden="true" className="hidden size-4 sm:block" /> Cómo llegar
        </a>
        <button
          type="button"
          onClick={() => (last ? onStop() : onStep(at + 1))}
          className={cx(button, "flex-1 bg-[#cf2a17]")}
        >
          {last ? "Terminar" : "Siguiente"}
          {!last && <ArrowRight aria-hidden="true" className="size-5" />}
        </button>
      </div>
      <Sheet open={front} title="¿Cuál es la entrada?" onClose={() => setFront(false)}>
        <div className="grid gap-4 pb-2">
          <p className="text-lg">
            <strong>{site.display_name}</strong>
            {site.address && <span className="block text-muted">{site.address}</span>}
          </p>
          <InDevelopment title="Foto de la entrada" icon={<Camera />}>
            Aquí verás una foto actual de la fachada, para reconocer el local al llegar.
          </InDevelopment>
        </div>
      </Sheet>
    </section>
  );
}
