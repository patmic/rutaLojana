import { dayNames, type OpeningHours } from "@localidad/api-sdk";
import { Button, Switch, useReadOnly } from "@localidad/design-system";
import { Plus, X } from "lucide-react";

/** Horario por día, con uno o varios tramos para quien cierra al mediodía. */
export function HoursEditor({
  value,
  onChange,
}: {
  value: OpeningHours;
  onChange: (hours: OpeningHours) => void;
}) {
  const readOnly = useReadOnly();
  const set = (day: string, ranges: string[][]) => {
    const { [day]: _, ...rest } = value;
    onChange(ranges.length ? { ...rest, [day]: ranges } : rest);
  };
  const first = Object.keys(value).sort()[0];
  const box =
    "min-h-11 min-w-0 rounded-control border border-line bg-surface px-2.5 text-base tabular-nums";
  return (
    <div className="grid gap-3">
      <ul className="divide-y divide-line">
        {dayNames.map((name, i) => {
          const day = String(i + 1);
          const ranges = value[day] ?? [];
          const change = (n: number, at: 0 | 1, time: string) =>
            set(
              day,
              ranges.map((r, k) => (k === n ? (at ? [r[0]!, time] : [time, r[1]!]) : r)),
            );
          return (
            <li
              key={day}
              className="grid grid-cols-1 gap-2 py-2 sm:grid-cols-[11rem_1fr] sm:items-start"
            >
              <Switch
                label={name}
                checked={ranges.length > 0}
                onChange={(on) => set(day, on ? [["09:00", "18:00"]] : [])}
              />
              {ranges.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {ranges.map((r, n) => (
                    <div key={n} className="flex items-center gap-2">
                      <input
                        type="time"
                        required
                        disabled={readOnly}
                        aria-label={`${name}, abre`}
                        value={r[0]}
                        onChange={(e) => change(n, 0, e.target.value)}
                        className={box}
                      />
                      a
                      <input
                        type="time"
                        required
                        disabled={readOnly}
                        aria-label={`${name}, cierra`}
                        value={r[1]}
                        onChange={(e) => change(n, 1, e.target.value)}
                        className={box}
                      />
                      {ranges.length > 1 && !readOnly && (
                        <button
                          type="button"
                          aria-label={`Quitar el tramo de ${r[0]} a ${r[1]} del ${name.toLowerCase()}`}
                          onClick={() =>
                            set(
                              day,
                              ranges.filter((_, k) => k !== n),
                            )
                          }
                          className="grid size-11 place-items-center rounded-full hover:bg-ink/5"
                        >
                          <X aria-hidden="true" className="size-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {ranges.length < 3 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => set(day, [...ranges, ["18:00", "21:00"]])}
                    >
                      <Plus aria-hidden="true" className="size-4" /> Otro tramo
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {first && (
        <Button
          variant="secondary"
          size="sm"
          className="justify-self-start"
          onClick={() =>
            onChange(Object.fromEntries(dayNames.map((_, i) => [String(i + 1), value[first]!])))
          }
        >
          Copiar el horario del {dayNames[Number(first) - 1]!.toLowerCase()} a toda la semana
        </Button>
      )}
    </div>
  );
}
