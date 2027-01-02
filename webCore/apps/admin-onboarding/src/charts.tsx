import { dayNames, type HourCount } from "@localidad/api-sdk";
import { cx } from "@localidad/design-system";
import { useState, type ReactNode } from "react";

const count = (n: ReactNode) => (typeof n === "number" ? n.toLocaleString("es-EC") : n);

/** Una cifra con su nombre. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="grid content-start gap-0.5 rounded-card border border-line bg-surface p-4">
      <p className="text-muted">{label}</p>
      <p className="text-3xl font-semibold leading-tight">{count(value)}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

const nice = (max: number) => {
  const step = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return ([1, 2, 5, 10].find((n) => n * step >= max) ?? 10) * step;
};
const shortDay = (day: string) =>
  new Date(`${day}T12:00:00-05:00`).toLocaleDateString("es-EC", {
    timeZone: "America/Guayaquil",
    day: "numeric",
    month: "short",
  });

/** Una columna por día. El valor de cada una se lee al pasar, tocar o enfocar. */
export function DayColumns({
  points,
  format,
  empty,
}: {
  points: { day: string; value: number }[];
  format: (n: number) => string;
  empty: string;
}) {
  const [active, setActive] = useState<number>();
  const max = Math.max(...points.map((p) => p.value), 0);
  if (max === 0) return <p className="py-8 text-center text-muted">{empty}</p>;
  const top = nice(max);
  const best = points.findIndex((p) => p.value === max);
  const shown = active ?? best;
  const point = points[shown]!;
  return (
    <figure className="grid gap-3">
      <figcaption className="flex items-baseline gap-2">
        <strong className="text-xl">{format(point.value)}</strong>
        <span className="text-muted">
          {shortDay(point.day)}
          {active === undefined && ", el mejor día"}
        </span>
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div
          aria-hidden="true"
          className="flex h-44 flex-col justify-between text-right text-xs tabular-nums text-muted"
        >
          <span className="-translate-y-1/2">{format(top)}</span>
          <span>{format(top / 2)}</span>
          <span className="translate-y-1/2">{format(0)}</span>
        </div>
        <div className="relative h-44">
          {[0, 50, 100].map((y) => (
            <span
              key={y}
              aria-hidden="true"
              className="absolute inset-x-0 h-px bg-line"
              style={{ top: `${y}%` }}
            />
          ))}
          <ul
            className="absolute inset-0 flex items-stretch"
            onPointerLeave={() => setActive(undefined)}
          >
            {points.map((p, i) => (
              <li key={p.day} className="flex min-w-0 flex-1 items-end justify-center">
                <button
                  type="button"
                  aria-label={`${shortDay(p.day)}: ${format(p.value)}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(undefined)}
                  onClick={() => setActive(i)}
                  className="flex h-full w-full cursor-default items-end justify-center px-px"
                >
                  <span
                    className={cx(
                      "w-full max-w-6 rounded-t-[4px] bg-primary transition-opacity duration-150",
                      active !== undefined && active !== i && "opacity-45",
                    )}
                    style={{ height: p.value ? `max(3px, ${(p.value / top) * 100}%)` : 0 }}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <span />
        <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted">
          <span>{shortDay(points[0]!.day)}</span>
          <span>{shortDay(points.at(-1)!.day)}</span>
        </div>
      </div>
    </figure>
  );
}

/** Mapa de calor por día y hora: más oscuro, más gente. */
export function HourMap({
  hours,
  unit,
  empty,
}: {
  hours: HourCount[];
  /** "visitas", "pedidos". */
  unit: string;
  empty: string;
}) {
  const [active, setActive] = useState<HourCount>();
  if (hours.length === 0) return <p className="py-8 text-center text-muted">{empty}</p>;
  const max = Math.max(...hours.map((h) => h.total));
  const from = Math.min(...hours.map((h) => h.hour), 8);
  const to = Math.max(...hours.map((h) => h.hour), 20);
  const range = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const at = (weekday: number, hour: number) =>
    hours.find((h) => h.weekday === weekday && h.hour === hour)?.total ?? 0;
  const top = active ?? hours.reduce((a, b) => (b.total > a.total ? b : a));
  const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return (
    <figure className="grid gap-3">
      <figcaption className="flex items-baseline gap-2">
        <strong className="text-xl">
          {count(top.total)} {unit}
        </strong>
        <span className="text-muted">
          {dayNames[top.weekday - 1]!.toLowerCase()} de {clock(top.hour)} a {clock(top.hour + 1)}
          {!active && ", la hora más fuerte"}
        </span>
      </figcaption>
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-xs text-muted">
        <thead>
          <tr>
            <th className="w-9">
              <span className="sr-only">Día</span>
            </th>
            {range.map((h) => (
              <th key={h} scope="col" className="font-normal tabular-nums">
                {h % 3 === 0 ? h : <span className="sr-only">{h}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody onPointerLeave={() => setActive(undefined)}>
          {dayNames.map((name, i) => (
            <tr key={name}>
              <th scope="row" className="text-left font-normal">
                {name.slice(0, 3)}
              </th>
              {range.map((hour) => {
                const total = at(i + 1, hour);
                return (
                  <td
                    key={hour}
                    onPointerEnter={() => setActive({ weekday: i + 1, hour, total })}
                    className="h-6 rounded-[4px]"
                    style={{
                      background: total
                        ? `color-mix(in oklab, var(--rl-primary) ${Math.round(14 + 86 * (total / max))}%, var(--rl-surface))`
                        : "color-mix(in srgb, var(--rl-text) 4%, var(--rl-surface))",
                    }}
                  >
                    <span className="sr-only">{total}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Lista ordenada con una barra detrás de cada valor. */
export function Ranking({
  rows,
  empty,
}: {
  rows: { name: string; value: number; label?: string; note?: string }[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-center text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="grid grid-cols-1 gap-3">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-1 gap-1">
          <p className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">
              {r.name}
              {r.note && <span className="text-muted">, {r.note}</span>}
            </span>
            <strong className="shrink-0 tabular-nums">{r.label ?? count(r.value)}</strong>
          </p>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-r-[4px] bg-ink/5">
            <span
              className="block h-full rounded-r-[4px] bg-primary"
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

export type Days = "7" | "30" | "90";

export function Period({ value, onChange }: { value: Days; onChange: (d: Days) => void }) {
  const options: [Days, string][] = [
    ["7", "7 días"],
    ["30", "30 días"],
    ["90", "90 días"],
  ];
  return (
    <div role="group" aria-label="Período" className="flex rounded-control border border-line p-1">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={cx(
            "min-h-10 flex-1 whitespace-nowrap rounded-[calc(var(--radius-control)-0.25rem)] px-4 font-semibold transition-colors duration-150",
            key === value ? "bg-primary text-on-primary" : "hover:bg-ink/5",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
