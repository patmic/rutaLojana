import type { SiteRating, SiteSummary } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Empty,
  LoadError,
  RouteBadge,
  RouteIcon,
  Skeleton,
  Stars,
  type useAsync,
} from "@localidad/design-system";
import { CalendarCheck, Check, ChevronRight, Pencil, Plus, Search, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { OpenNow, ratingOf, StopNumber } from "./SiteCard";
import type { Mine } from "./useMine";
import { badgeOf, byText, metersText, MY_WALK, timeText, type Stop, type Walk } from "./walk";

export type RoutesView = "paradas" | "rutas" | "crear";

interface Props {
  sites: ReturnType<typeof useAsync<SiteSummary[]>>;
  walks: Walk[];
  walk?: Walk;
  found: Stop[];
  selected?: string;
  mine: Mine;
  ratings?: SiteRating[];
  view: RoutesView;
  onView: (v: RoutesView) => void;
  search: string;
  onSearch: (s: string) => void;
  openOnly: boolean;
  onOpenOnly: (on: boolean) => void;
  /** Solo los que reciben reservas. */
  bookable: boolean;
  onBookable: (on: boolean) => void;
  onWalk: (id: string) => void;
  onSelect: (id: string) => void;
  /** En el celular, la ruta elegida ya se lee arriba de la hoja. */
  compact: boolean;
  myStops: string[];
  onSaveMine: (ids: string[]) => void;
}

const summary = (w: Walk) =>
  `${w.stops.length} paradas, ${metersText(w.meters)}, ${timeText(w.seconds)} ${byText[w.by]}`;

/** Las rutas y sus paradas. Aquí se elige, se busca y se arma una propia. */
export function Routes(p: Props) {
  if (p.view === "crear")
    return (
      <Builder
        sites={p.sites.data ?? []}
        initial={p.myStops}
        onCancel={() => p.onView("rutas")}
        onSave={p.onSaveMine}
      />
    );
  if (p.view === "rutas") return <RouteList {...p} />;
  return <Stops {...p} />;
}

function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (s: string) => void;
  label: string;
}) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="min-h-13 w-full rounded-full border border-line bg-surface pl-12 pr-12 text-base placeholder:text-muted focus-visible:-outline-offset-2 focus-visible:outline-2 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => onChange("")}
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      )}
    </label>
  );
}

/** Un filtro de la lista: marcado, se toca otra vez para verlos todos. */
function Filter({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cx(
        "flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold",
        on ? "bg-ink text-background" : "border border-line bg-surface",
      )}
    >
      {on && <Check aria-hidden="true" className="size-4" />} {children}
    </button>
  );
}

function Stops({
  sites,
  walks,
  walk,
  found,
  selected,
  mine,
  ratings,
  onView,
  search,
  onSearch,
  openOnly,
  onOpenOnly,
  bookable,
  onBookable,
  onSelect,
  compact,
}: Props) {
  const searching = !!search.trim();
  const booked = walk?.stops.filter((s) => mine.booked.has(s.site.tenant_id)).length ?? 0;
  const been = walk?.stops.filter((s) => mine.visited.has(s.site.tenant_id)).length ?? 0;
  return (
    <div className="grid grid-cols-1 gap-4">
      <SearchBox value={search} onChange={onSearch} label="Negocio o antojo" />
      {walk && !searching && !compact && (
        <div>
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-heading text-3xl leading-none">{walk.name}</h1>
            <button
              type="button"
              onClick={() => onView("rutas")}
              className="min-h-11 shrink-0 rounded-full border border-line bg-surface px-4 text-base font-semibold"
            >
              Cambiar ruta
            </button>
          </div>
          <p className="mt-1 text-muted">
            {summary(walk)}
            {walk.kind === "mia" && ". Distancia aproximada"}
            {been > 0 && `. Visitaste ${been} de ${walk.stops.length}`}
            {booked > 0 && `. ${booked === 1 ? "1 reserva" : `${booked} reservas`}`}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Filter on={openOnly} onChange={onOpenOnly}>
          Abiertos ahora
        </Filter>
        <Filter on={bookable} onChange={onBookable}>
          Con reservas
        </Filter>
      </div>
      {sites.error && !sites.data ? (
        <LoadError error={sites.error} retry={sites.reload} />
      ) : !sites.data ? (
        <Skeleton className="h-96" />
      ) : found.length === 0 ? (
        <Empty
          title={
            openOnly || bookable || searching
              ? "No encontramos nada así"
              : "Todavía no hay negocios"
          }
        >
          {openOnly || bookable || searching
            ? "Prueba con otra palabra o quita el filtro."
            : "Vuelve pronto."}
        </Empty>
      ) : (
        <ol className="overflow-hidden rounded-[1.35rem] bg-surface">
          {found.map((s) => {
            const id = s.site.tenant_id;
            const at = mine.booked.get(id);
            const route = badgeOf(walks, id, walk);
            const visited = mine.visited.has(id);
            const rating = ratingOf(ratings, id);
            return (
              <li key={id} data-row={id} className="border-b border-line last:border-0">
                <button
                  type="button"
                  aria-current={id === selected || undefined}
                  onClick={() => onSelect(id)}
                  className={cx(
                    "flex min-h-17 w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-150",
                    id === selected ? "bg-primary/12" : "hover:bg-ink/4",
                  )}
                >
                  <StopNumber stop={s} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <strong className="line-clamp-2 font-heading text-[1.2rem] leading-[1.05]">
                      {s.site.display_name}
                    </strong>
                    <span className="line-clamp-1 text-base text-muted">
                      {s.site.category || s.site.subtitle}
                    </span>
                    {rating && <Stars average={rating.average} count={rating.count} />}
                  </span>
                  {route && visited && (
                    <>
                      <RouteBadge route={route} visited />
                      <span className="sr-only">Visitado</span>
                    </>
                  )}
                  {at ? (
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                      <CalendarCheck aria-hidden="true" className="size-4" /> {at}
                    </span>
                  ) : (
                    <OpenNow site={s.site} brief />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** Una fila por ruta: su dibujo, su nombre y cuánto se camina. */
export function RouteRows({
  walks,
  walk,
  onWalk,
}: {
  walks: Walk[];
  walk?: Walk;
  onWalk: (id: string) => void;
}) {
  return walks.map((w) => (
    <li key={w.id} className="border-b border-line last:border-0">
      <button
        type="button"
        aria-current={w.id === walk?.id || undefined}
        onClick={() => onWalk(w.id)}
        className={cx(
          "flex min-h-17 w-full items-center gap-3 px-4 py-2 text-left",
          w.id === walk?.id ? "bg-primary/12" : "hover:bg-ink/4",
        )}
      >
        <RouteIcon route={w.id} className="size-7 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 leading-tight">
          <strong className="block font-heading text-lg font-bold">{w.name}</strong>
          <span className="text-base text-muted">{summary(w)}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
      </button>
    </li>
  ));
}

function RouteList({ walks, walk, onWalk, onView }: Props) {
  const own = walks.find((w) => w.id === MY_WALK);
  const group = (title: string, list: Walk[], extra?: ReactNode) =>
    (list.length > 0 || extra) && (
      <section>
        <h2 className="mb-2 font-heading text-xl font-bold">{title}</h2>
        {list.length > 0 && (
          <ul className="overflow-hidden rounded-[1.35rem] bg-surface">
            <RouteRows walks={list} walk={walk} onWalk={onWalk} />
          </ul>
        )}
        {extra}
      </section>
    );
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-heading text-3xl leading-none">Elige una ruta</h1>
      {group(
        "Por la ciudad",
        walks.filter((w) => w.kind === "ciudad"),
      )}
      {group(
        "Por antojo",
        walks.filter((w) => w.kind === "antojo"),
      )}
      {group(
        "La tuya",
        own ? [own] : [],
        <Button variant="secondary" className="mt-3 w-full" onClick={() => onView("crear")}>
          {own ? (
            <Pencil aria-hidden="true" className="size-5" />
          ) : (
            <Plus aria-hidden="true" className="size-5" />
          )}
          {own ? "Cambiar mi ruta" : "Crear mi ruta"}
        </Button>,
      )}
    </div>
  );
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Builder({
  sites,
  initial,
  onCancel,
  onSave,
}: {
  sites: SiteSummary[];
  initial: string[];
  onCancel: () => void;
  onSave: (ids: string[]) => void;
}) {
  const [ids, setIds] = useState(initial);
  const [search, setSearch] = useState("");
  const words = plain(search.trim());
  const shown = sites.filter(
    (s) => s.latitude !== null && plain(`${s.display_name} ${s.category}`).includes(words),
  );
  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <h1 className="font-heading text-3xl leading-none">Arma tu ruta</h1>
        <p className="text-muted">
          Empieza en la primera que elijas. Las demás se ordenan para caminar menos.
        </p>
      </div>
      <SearchBox value={search} onChange={setSearch} label="Busca un negocio" />
      <ul className="overflow-hidden rounded-[1.35rem] bg-surface">
        {shown.map((s) => {
          const at = ids.indexOf(s.tenant_id);
          return (
            <li key={s.tenant_id} className="border-b border-line last:border-0">
              <button
                type="button"
                aria-pressed={at >= 0}
                onClick={() =>
                  setIds(at >= 0 ? ids.filter((id) => id !== s.tenant_id) : [...ids, s.tenant_id])
                }
                className={cx(
                  "flex min-h-17 w-full items-center gap-3 px-3 py-2 text-left",
                  at >= 0 ? "bg-primary/12" : "hover:bg-ink/4",
                )}
              >
                <StopNumber stop={{ site: s, number: 0, meters: 0, seconds: 0 }} />
                <span className="min-w-0 flex-1 leading-tight">
                  <strong className="line-clamp-2 font-heading text-[1.2rem] leading-[1.05]">
                    {s.display_name}
                  </strong>
                  <span className="line-clamp-1 text-base text-muted">{s.category}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    "grid size-8 shrink-0 place-items-center rounded-full",
                    at >= 0 ? "bg-primary text-on-primary" : "border-2 border-line",
                  )}
                >
                  {at >= 0 && <Check className="size-5" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 -mx-5 flex gap-2.5 border-t border-line bg-background px-5 py-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        {initial.length > 0 && ids.length === 0 ? (
          <Button variant="danger" className="flex-1" onClick={() => onSave([])}>
            Borrar mi ruta
          </Button>
        ) : (
          <Button className="flex-1" disabled={ids.length < 2} onClick={() => onSave(ids)}>
            {ids.length < 2 ? "Elige al menos dos" : `Guardar ${ids.length} paradas`}
          </Button>
        )}
      </div>
    </div>
  );
}
