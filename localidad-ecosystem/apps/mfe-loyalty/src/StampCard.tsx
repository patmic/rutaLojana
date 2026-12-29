import type { LoyaltyIcon, LoyaltyLevel } from "@localidad/api-sdk";
import { stampColumns, StampIcon } from "@localidad/design-system";
import { levelOf } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";

/** Con metas muy largas, los dibujos no caben: se muestra una barra. */
const MAX_DRAWN = 20;

/** Un boleto con sus estrellas. Cada una nueva se llena de abajo hacia arriba. */
export function StampCard({
  icon,
  balance,
  goal,
  message,
  levels,
  earned,
  onLevels,
}: {
  icon: LoyaltyIcon;
  balance: number;
  goal: number | null;
  message: string;
  levels: LoyaltyLevel[];
  /** Estrellas ganadas en total. Sin valor: todavía no entra con su cuenta. */
  earned: number | undefined;
  onLevels: () => void;
}) {
  // Desde qué estrella se anima: al abrir, todos; después, solo los nuevos.
  const from = useRef(0);
  const start = Math.min(from.current, balance);
  useEffect(() => {
    from.current = balance;
  }, [balance]);
  const { level, next } = levelOf(levels, earned ?? 0);
  const filled = goal === null ? balance : Math.min(balance, goal);

  return (
    <div
      className="ticket relative grid gap-4 bg-primary p-5 text-on-primary"
      style={{ "--stamp-detail": "var(--rl-primary)" } as CSSProperties}
    >
      <div className="flex items-end justify-between gap-4">
        <p className="whitespace-nowrap font-heading text-[3.75rem] leading-[0.8] tabular-nums">
          {balance}
          {goal !== null && <span className="text-[1.4rem] opacity-75"> / {goal}</span>}
        </p>
        <p
          aria-live="polite"
          className="max-w-[11.5rem] text-balance text-right font-semibold leading-tight"
        >
          {message}
        </p>
      </div>
      {goal !== null && goal <= MAX_DRAWN ? (
        <ul
          aria-label={`${balance} de ${goal} estrellas`}
          className="grid max-w-md gap-x-3 gap-y-2.5"
          style={{ gridTemplateColumns: `repeat(${stampColumns(goal)}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: goal }, (_, i) => (
            <li
              key={i}
              aria-hidden="true"
              className="relative mx-auto aspect-square w-full max-w-13"
            >
              <StampIcon icon={icon} className="size-full opacity-25" />
              <span
                className="stamp-fill absolute inset-0"
                data-on={i < filled || undefined}
                style={{ transitionDelay: `${Math.max(0, i - start) * 90}ms` }}
              >
                <StampIcon icon={icon} className="size-full" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        goal !== null && (
          <div className="h-4 overflow-hidden rounded-full bg-on-primary/25">
            <div
              className="h-full origin-left rounded-full bg-on-primary transition-transform duration-700 ease-ui"
              style={{ transform: `scaleX(${filled / goal})` }}
            />
          </div>
        )
      )}
      {level && (
        <button
          type="button"
          onClick={onLevels}
          className="ticket-stub -mx-5 -mb-5 flex min-h-13 items-center justify-between gap-4 border-t-2 border-dashed border-on-primary/40 px-5 text-left text-[0.95rem]"
        >
          <span>
            Nivel <strong>{level.name}</strong>
          </span>
          <span className="flex items-center gap-1 opacity-85">
            {next ? `${next.name} en ${next.from - (earned ?? 0)}` : "El más alto"}
            <ChevronRight aria-hidden="true" className="size-5" />
          </span>
        </button>
      )}
    </div>
  );
}
