import type { Session, TenantDetail } from "@localidad/api-sdk";
import { Button, cx, SelectField, Sheet } from "@localidad/design-system";
import { placeKey, placesOf, read, Store, write, type Place } from "@localidad/site-kit";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { isoDay } from "./shared";

export const tenantPlaces = (t: TenantDetail): Place[] => placesOf(t);

const ALL = "todos";

/** El local elegido es uno para todo el panel: cambiarlo en una pantalla lo cambia en todas. */
class PlaceStore extends Store {
  get = (key: string) => read<string>(key);
  set(key: string, value: string) {
    write(key, value);
    this.emit();
  }
}
const store = new PlaceStore();

/** Mientras carga el negocio. */
const nowhere: Place = {
  id: null,
  name: "",
  address: "",
  phone: null,
  latitude: null,
  longitude: null,
  opening_hours: {},
};

/** El día de trabajo termina a las 5 de la mañana: a medianoche no se interrumpe a nadie. */
const workday = () => isoDay(Date.now() - 5 * 3_600_000);

/**
 * El local que atiende este equipo. Se recuerda: la tableta de cada uno queda en el suyo.
 * Quien trabaja en algunos locales solo elige entre esos; el servidor tampoco le da más.
 */
export function usePlaceFilter(tenant: TenantDetail | undefined, user: Session) {
  useSyncExternalStore(store.subscribe, store.getVersion);
  const key = `rl:panel-local:${tenant?.tenant_id}`;
  const dayKey = `rl:panel-dia:${tenant?.tenant_id}:${user.email}`;
  const all = tenant ? tenantPlaces(tenant) : [nowhere];
  const own = all.filter((p) => !user.places?.length || user.places.includes(placeKey(p.id)));
  const places = own.length ? own : all.slice(0, 1);
  const chosen = store.get(key);
  const saved = chosen ?? ALL;
  const many = places.length > 1;
  const at = many && places.some((p) => placeKey(p.id) === saved) ? saved : ALL;
  return {
    places,
    many,
    at,
    /** Todavía no ha elegido ninguno en este equipo. */
    unset: !chosen,
    /** El único que le toca, si el negocio tiene más. */
    only: !many && all.length > 1 ? places[0]!.name : undefined,
    /** El local elegido, o el primero de los suyos si se ven todos. */
    current: (places.find((p) => placeKey(p.id) === at) ?? places[0]!).id,
    /** Con todos a la vez, cada cosa dice de qué local es. */
    nameOf: (x: { location_id: string | null }) =>
      many && at === ALL ? places.find((p) => p.id === x.location_id)?.name : undefined,
    set: (v: string) => {
      write(dayKey, workday());
      store.set(key, v);
    },
    /** Quien trabaja en varios lo confirma una vez al día: pudieron cambiarlo desde ayer. */
    asksToday: () => !!user.job && many && store.get(dayKey) !== workday(),
    shows: (x: { location_id: string | null }) => at === ALL || placeKey(x.location_id) === at,
  };
}
export type PlaceFilterState = ReturnType<typeof usePlaceFilter>;

/** De qué local es, cuando se ven todos juntos. */
export function PlaceTag({ name, className }: { name?: string; className?: string }) {
  if (!name) return null;
  return (
    <span
      className={cx(
        "inline-flex max-w-full items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-xs font-bold leading-none text-surface",
        className,
      )}
    >
      <MapPin aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

const optionsOf = (filter: PlaceFilterState) => [
  { key: ALL, name: "Todos los locales" },
  ...filter.places.map((p) => ({ key: placeKey(p.id), name: p.name })),
];

/** Dónde se está trabajando, siempre a la vista. Null si el negocio tiene un solo local. */
export const placeNow = (filter: PlaceFilterState) =>
  filter.only ??
  (filter.many ? optionsOf(filter).find((o) => o.key === filter.at)!.name : undefined);

/** La cápsula del encabezado del celular: dice el local y, si hay de dónde escoger, lo cambia. */
export function PlaceCapsule({ filter, onPick }: { filter: PlaceFilterState; onPick: () => void }) {
  const name = placeNow(filter);
  if (!name) return null;
  const inside = (
    <>
      <MapPin aria-hidden="true" className="size-4 shrink-0" />
      <span className="truncate">{name}</span>
    </>
  );
  const look = cx(
    "flex min-h-11 min-w-0 items-center gap-1.5 rounded-full px-3.5 text-base font-bold leading-tight",
    filter.at === ALL && filter.many
      ? "border border-ink bg-surface text-ink"
      : "bg-ink text-surface",
  );
  if (!filter.many) return <p className={look}>{inside}</p>;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={`Trabajas en ${name}. Cambiar de local`}
      className={cx(look, "transition-transform duration-150 ease-ui active:scale-95")}
    >
      {inside}
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </button>
  );
}

/**
 * Elegir el local. Se abre sola la primera vez de cada día, con el de ayer marcado: seguir en
 * el mismo es un toque, y quien rota no pasa el turno mirando las mesas de otro.
 */
export function PlaceSheet({
  filter,
  open,
  onClose,
}: {
  filter: PlaceFilterState;
  open: boolean;
  onClose: () => void;
}) {
  const [today, setToday] = useState(filter.asksToday);
  const ask = filter.asksToday;
  // Una app guardada desde ayer sigue abierta donde se quedó.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && ask() && setToday(true);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [ask]);
  const choose = (key: string) => {
    filter.set(key);
    setToday(false);
    onClose();
  };
  if (!filter.many) return null;
  const marked = filter.unset ? undefined : filter.at;
  return (
    <Sheet
      autosave
      open={open || today}
      title={today ? "¿En qué local estás hoy?" : "¿Dónde estás trabajando?"}
      // Cerrarla es seguir donde estaba.
      onClose={() => choose(filter.at)}
    >
      <div className="grid gap-3">
        <p className="text-muted">
          Verás solo las mesas, los pedidos y las reservas de ese local. Puedes cambiarlo arriba
          cuando quieras.
        </p>
        {optionsOf(filter)
          // Uno por uno primero; verlos todos es la excepción.
          .sort((a, b) => Number(a.key === ALL) - Number(b.key === ALL))
          .map((o) => (
            <Button
              key={o.key}
              safe
              variant={o.key === marked ? "primary" : "secondary"}
              aria-pressed={o.key === marked}
              onClick={() => choose(o.key)}
              className="min-h-14 w-full justify-start text-left text-lg"
            >
              {o.key === marked ? (
                <Check aria-hidden="true" className="size-6 shrink-0" />
              ) : (
                <MapPin aria-hidden="true" className="size-6 shrink-0" />
              )}
              {o.name}
            </Button>
          ))}
      </div>
    </Sheet>
  );
}

/** En computadora, los locales a un clic. En el celular los reemplaza la cápsula de arriba. */
export function PlaceFilter({ filter }: { filter: PlaceFilterState }) {
  if (filter.only)
    return <PlaceTag name={filter.only} className="justify-self-start text-sm max-lg:hidden" />;
  if (!filter.many) return null;
  const options = optionsOf(filter);
  return (
    <div
      role="group"
      aria-label="Local que atiende este equipo"
      className="flex flex-wrap gap-2 max-lg:hidden"
    >
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={o.key === filter.at}
          onClick={() => filter.set(o.key)}
          className={cx(
            "min-h-11 rounded-full border px-4 font-semibold transition-transform duration-150 ease-ui active:scale-95",
            o.key === filter.at
              ? "border-primary bg-primary text-on-primary"
              : "border-line bg-surface",
          )}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function PlaceField({
  places,
  value,
  onChange,
}: {
  places: Place[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  if (places.length < 2) return null;
  return (
    <SelectField
      label="Local"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      {places.map((p) => (
        <option key={p.id ?? ""} value={p.id ?? ""}>
          {p.name}
        </option>
      ))}
    </SelectField>
  );
}
