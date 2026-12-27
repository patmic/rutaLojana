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
  /** Sin valor: todos los negocios a la vez. */
  current?: string;
  onChange: (id: string | undefined) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el) row.current!.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  }, [current]);
  const options = [
    ...walks.map((w) => ({
      id: w.id as string | undefined,
      name: w.name,
      detail: `${w.stops.length} paradas, ${metersText(w.meters)}`,
    })),
    { id: undefined, name: "Todas", detail: "Todos los negocios" },
  ];
  return (
    <div
      ref={row}
      role="group"
      aria-label="Rutas"
      className="relative flex gap-1 overflow-x-auto rounded-2xl bg-[#0f1d1a] p-1.5 text-white shadow-float [scrollbar-width:none]"
    >
      {options.map((o) => {
        const active = o.id === current;
        return (
          <button
            key={o.id ?? "todas"}
            type="button"
            aria-pressed={active}
            aria-label={`${o.name}: ${o.detail}`}
            onClick={() => onChange(o.id)}
            className={cx(
              "grid min-h-14 shrink-0 grow content-center rounded-xl px-3.5 text-left transition-[transform,background-color,box-shadow] duration-150 ease-ui active:scale-[0.97]",
              active ? "bg-white/15 ring-2 ring-inset ring-[#ff5b3d]" : "hover:bg-white/8",
            )}
          >
            <span className="font-heading text-lg font-bold leading-tight">{o.name}</span>
            {active && <span className="whitespace-nowrap text-sm leading-tight">{o.detail}</span>}
          </button>
        );
      })}
    </div>
  );
}
