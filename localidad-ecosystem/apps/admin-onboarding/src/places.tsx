import type { Session, TenantDetail } from "@localidad/api-sdk";
import { cx, SelectField } from "@localidad/design-system";
import { placeKey, placesOf, read, write, type Place } from "@localidad/site-kit";
import { MapPin } from "lucide-react";
import { useState } from "react";

export const tenantPlaces = (t: TenantDetail): Place[] => placesOf(t);

const ALL = "todos";

/**
 * El local que atiende este equipo. Se recuerda: la tableta de cada uno queda en el suyo.
 * Quien trabaja en algunos locales solo elige entre esos; el servidor tampoco le da más.
 */
export function usePlaceFilter(tenant: TenantDetail, user: Session) {
  const key = `rl:panel-local:${tenant.tenant_id}`;
  const all = tenantPlaces(tenant);
  const own = all.filter((p) => !user.places?.length || user.places.includes(placeKey(p.id)));
  const places = own.length ? own : all.slice(0, 1);
  const [saved, setSaved] = useState(() => read<string>(key) ?? ALL);
  const many = places.length > 1;
  const at = many && places.some((p) => placeKey(p.id) === saved) ? saved : ALL;
  return {
    places,
    many,
    at,
    /** El único que le toca, si el negocio tiene más. */
    only: !many && all.length > 1 ? places[0]!.name : undefined,
    /** El local elegido, o el primero de los suyos si se ven todos. */
    current: (places.find((p) => placeKey(p.id) === at) ?? places[0]!).id,
    /** Con todos a la vez, cada cosa dice de qué local es. */
    nameOf: (x: { location_id: string | null }) =>
      many && at === ALL ? places.find((p) => p.id === x.location_id)?.name : undefined,
    set: (v: string) => {
      setSaved(v);
      write(key, v);
    },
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

export function PlaceFilter({ filter }: { filter: PlaceFilterState }) {
  if (filter.only) return <PlaceTag name={filter.only} className="justify-self-start text-sm" />;
  if (!filter.many) return null;
  const options = [
    { key: ALL, name: "Todos los locales" },
    ...filter.places.map((p) => ({ key: placeKey(p.id), name: p.name })),
  ];
  return (
    <div role="group" aria-label="Local que atiende este equipo" className="flex flex-wrap gap-2">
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
