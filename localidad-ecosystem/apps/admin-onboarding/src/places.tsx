import type { TenantDetail } from "@localidad/api-sdk";
import { cx, SelectField } from "@localidad/design-system";
import { placeKey, placesOf, read, write, type Place } from "@localidad/site-kit";
import { useState } from "react";

export const tenantPlaces = (t: TenantDetail): Place[] => placesOf(t);

const ALL = "todos";

/** El local que atiende este equipo. Se recuerda: la tableta de cada uno queda en el suyo. */
export function usePlaceFilter(tenant: TenantDetail) {
  const key = `rl:panel-local:${tenant.tenant_id}`;
  const places = tenantPlaces(tenant);
  const [saved, setSaved] = useState(() => read<string>(key) ?? ALL);
  const many = places.length > 1;
  const at = many && places.some((p) => placeKey(p.id) === saved) ? saved : ALL;
  return {
    places,
    many,
    at,
    /** El local elegido, o el principal si se ven todos. */
    current: places.find((p) => placeKey(p.id) === at)?.id ?? null,
    set: (v: string) => {
      setSaved(v);
      write(key, v);
    },
    shows: (x: { location_id: string | null }) => at === ALL || placeKey(x.location_id) === at,
  };
}
export type PlaceFilterState = ReturnType<typeof usePlaceFilter>;

export function PlaceFilter({ filter }: { filter: PlaceFilterState }) {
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
