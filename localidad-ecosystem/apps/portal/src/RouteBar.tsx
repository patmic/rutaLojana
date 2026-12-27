import { cx } from "@localidad/design-system";
import { useEffect, useRef } from "react";
import { metersText, type Walk } from "./walk";

/** Las rutas de la ciudad. La elegida se abre y dice cuántas paradas tiene. */
export function RouteBar({
  walks,
  current,
  onChange,
}: {
  walks: Walk[];
  /** Sin valor: se está buscando en toda la ciudad. */
  current?: string;
  onChange: (id: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el) row.current!.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  }, [current]);
  return (
    <div
      ref={row}
      role="group"
      aria-label="Rutas"
      className="relative flex overflow-x-auto sm:gap-1 rounded-2xl bg-[#0f1d1a] p-1.5 text-white shadow-float [scrollbar-width:none]"
    >
      {walks.map((w) => {
        const active = w.id === current;
        return (
          <button
            key={w.id}
            type="button"
            aria-pressed={active}
            aria-label={`${w.name}: ${w.stops.length} paradas, ${metersText(w.meters)} a pie`}
            onClick={() => onChange(w.id)}
            className={cx(
              "grid min-h-14 shrink-0 grow content-center justify-items-center rounded-xl px-2.5 sm:px-4 transition-[transform,background-color,box-shadow] duration-150 ease-ui active:scale-[0.97]",
              active ? "bg-white/15 ring-2 ring-inset ring-[#ff5b3d]" : "hover:bg-white/8",
            )}
          >
            <span className="font-heading font-bold sm:text-lg leading-tight">{w.name}</span>
            {active && (
              <span className="whitespace-nowrap text-sm leading-tight">
                {w.stops.length} paradas
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
