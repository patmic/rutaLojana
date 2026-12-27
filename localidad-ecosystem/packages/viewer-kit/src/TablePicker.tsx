import { assetUrl, smallUrl, type Area, type DiningTable } from "@localidad/api-sdk";
import { Button, cx, Tabs } from "@localidad/design-system";
import { Check, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Panorama, type Spot } from "./Panorama";

export interface TableChoice {
  id: string;
  label: string;
}

/** Se elige la mesa tocándola en el recorrido de 360 grados o en la lista. */
export function TablePicker({
  areas,
  people,
  taken,
  takenText = "Ocupada",
  inUse,
  value,
  sticky,
  skipText = "Cualquier mesa está bien",
  onChange,
  onNext,
}: {
  areas: Area[];
  people: number;
  taken: string[];
  takenText?: string;
  /** Nombres de mesas donde ya hay alguien. Se avisa, pero se pueden elegir. */
  inUse?: string[];
  value: TableChoice | undefined;
  /** Dentro de una hoja: el botón queda a la vista al elegir. */
  sticky?: boolean;
  skipText?: string;
  onChange: (t: TableChoice) => void;
  onNext: (t: TableChoice | undefined) => void;
}) {
  const withTables = areas.filter((a) => a.tables.length > 0);
  const [areaId, setAreaId] = useState(
    () =>
      withTables.find((a) => a.tables.some((t) => t.table_id === value?.id))?.area_id ??
      withTables[0]!.area_id,
  );
  const area = withTables.find((a) => a.area_id === areaId)!;
  const seats = (t: DiningTable) =>
    `${inUse?.includes(t.label) ? "En uso, " : ""}${t.seats} puestos`;
  const why = (t: DiningTable) =>
    taken.includes(t.table_id) ? takenText : t.seats < people ? "Muy pequeña" : null;

  const spots = useMemo<Spot[]>(
    () =>
      area.tables.flatMap((t) => {
        if (t.yaw === null || t.pitch === null) return [];
        const reason = why(t);
        return [
          {
            id: t.table_id,
            yaw: t.yaw,
            pitch: t.pitch,
            state: reason ? "off" : t.table_id === value?.id ? "selected" : "free",
            label: `${t.label}, ${seats(t)}, ${reason?.toLowerCase() ?? (inUse?.includes(t.label) ? "se puede elegir" : "libre")}`,
            content: (
              <>
                {t.table_id === value?.id && <Check aria-hidden="true" className="size-5" />}
                {t.label}
                <span className="inline-flex items-center gap-1 font-semibold opacity-90">
                  <Users aria-hidden="true" className="size-4" />
                  {t.seats}
                </span>
              </>
            ),
          },
        ];
      }),
    [area, taken, inUse, people, value?.id],
  );
  // Al abrir una zona se mira hacia una mesa que sí se puede elegir.
  const start = useMemo(
    () => spots.find((s) => s.state !== "off")?.yaw ?? area.initial_yaw,
    [area.area_id],
  );
  const pick = (id: string) => {
    const t = area.tables.find((x) => x.table_id === id)!;
    onChange({ id, label: t.label });
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      {withTables.length > 1 && (
        <Tabs
          label="Zonas del local"
          tabs={withTables.map((a) => ({ key: a.area_id, label: a.name }))}
          value={area.area_id}
          onChange={setAreaId}
        />
      )}
      {area.panorama_url && (
        <>
          <Panorama
            key={area.area_id}
            src={assetUrl(area.panorama_url)}
            poster={smallUrl(area.panorama_url)}
            initialYaw={start}
            spots={spots}
            focus={value?.id}
            onSpot={pick}
            credit={area.credit || undefined}
            className="-mx-4 h-[56svh] max-h-[34rem] min-h-80 sm:mx-0 sm:rounded-card"
          />
          <p className="-mt-2 text-muted">
            Arrastra para mirar el local y toca la mesa que quieras.
          </p>
        </>
      )}
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {area.tables.map((t) => {
          const reason = why(t);
          const on = t.table_id === value?.id;
          return (
            <li key={t.table_id}>
              <button
                type="button"
                disabled={!!reason}
                aria-pressed={on}
                onClick={() => pick(t.table_id)}
                className={cx(
                  "grid h-full min-h-20 w-full content-center gap-0.5 rounded-control border px-4 py-3 text-left transition-[transform,background-color,border-color] duration-150 ease-ui active:scale-[0.97]",
                  on
                    ? "border-primary bg-primary text-on-primary"
                    : reason
                      ? "border-dashed border-line text-muted"
                      : "border-line bg-surface",
                )}
              >
                <span className="text-lg font-bold leading-tight">{t.label}</span>
                <span className="text-sm">
                  {reason ?? `${seats(t)}${t.note ? `, ${t.note.toLowerCase()}` : ""}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div
        className={cx(
          "grid gap-2",
          sticky && value && "sticky bottom-0 -mx-4 bg-surface px-4 py-2",
        )}
      >
        {value && (
          <Button className="min-h-16 text-lg" onClick={() => onNext(value)}>
            Quiero {value.label}
          </Button>
        )}
        <Button variant={value ? "ghost" : "secondary"} onClick={() => onNext(undefined)}>
          {skipText}
        </Button>
      </div>
    </div>
  );
}
