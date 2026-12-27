import type { LoyaltyIcon, LoyaltyLevel } from "@localidad/api-sdk";
import { stampColumns, StampIcon } from "@localidad/design-system";
import { levelOf } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";

/** Con metas muy largas, los dibujos no caben: se muestra una barra. */
const MAX_DRAWN = 20;

/** Tarjeta de estrellas. Cada estrella nueva se llena de abajo hacia arriba. */
export function StampCard({
  name,
  icon,
  balance,
  goal,
  message,
  levels,
  earned,
  onLevels,
}: {
  name: string;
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
      className="grid gap-6 rounded-card bg-primary p-6 text-on-primary"
      style={{ "--stamp-detail": "var(--rl-primary)" } as CSSProperties}
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-heading text-2xl font-bold leading-tight">{name}</p>
        <p className="shrink-0 text-xl font-bold tabular-nums">
          {balance}
          {goal !== null && ` de ${goal}`}
        </p>
      </div>
      {goal !== null && goal <= MAX_DRAWN ? (
        <ul
          aria-label={`${balance} de ${goal} estrellas`}
          className="grid max-w-md gap-3"
          style={{ gridTemplateColumns: `repeat(${stampColumns(goal)}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: goal }, (_, i) => (
            <li key={i} aria-hidden="true" className="relative aspect-square max-w-20">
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
      <p aria-live="polite" className="text-lg font-semibold">
        {message}
      </p>
      {level && (
        <button
          type="button"
          onClick={onLevels}
          className="-mb-3 -mt-1 flex min-h-14 items-center justify-between gap-4 border-t border-on-primary/25 pt-2 text-left"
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
