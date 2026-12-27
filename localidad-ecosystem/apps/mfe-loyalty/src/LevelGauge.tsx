import type { LoyaltyLevel } from "@localidad/api-sdk";
import { StampIcon } from "@localidad/design-system";
import { levelOf } from "@localidad/site-kit";
import type { ReactNode } from "react";

const SWEEP = 250;
const R = 92;
const point = (deg: number, r: number) => {
  const a = ((deg - 90 - SWEEP / 2) * Math.PI) / 180;
  return [150 + r * Math.cos(a), 116 + r * Math.sin(a)] as const;
};
const [x0, y0] = point(0, R);
const [x1, y1] = point(SWEEP, R);
const ARC = `M${x0} ${y0}A${R} ${R} 0 1 1 ${x1} ${y1}`;

/** Tarjeta del cliente: cuántas estrellas tiene, su nivel y lo que sigue. */
export function LevelGauge({
  levels,
  balance,
  earned,
  message,
}: {
  levels: LoyaltyLevel[];
  balance: number;
  earned: number;
  message: ReactNode;
}) {
  const { index, level, next } = levelOf(levels, earned);
  // Los tramos miden lo mismo, aunque pidan distintas estrellas.
  const steps = Math.max(1, levels.length - 1);
  const inside = next ? (earned - level!.from) / (next.from - level!.from) : 0;
  const share = Math.min(1, (index + inside) / steps);
  return (
    <div className="grid grid-cols-1 rounded-[1.8rem] bg-primary px-5 pb-6 pt-7 text-on-primary">
      <div className="relative mx-auto w-full max-w-sm">
        <svg
          viewBox="0 0 300 205"
          role="img"
          aria-label={`${balance} estrellas. Nivel ${level!.name}, con ${earned} ganadas en total`}
          className="w-full"
        >
          <path
            d={ARC}
            fill="none"
            stroke="currentColor"
            strokeOpacity=".2"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d={ARC}
            fill="none"
            pathLength={100}
            stroke="#f5c451"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${share * 100} 200`}
            opacity={share ? 1 : 0}
            className="gauge-fill"
          />
          {levels.map((l, i) => {
            const deg = (SWEEP * i) / steps;
            const [cx, cy] = point(deg, R);
            const [tx, ty] = point(deg, R + 20);
            const middle = Math.abs(cx - 150) < 12;
            return (
              <g key={l.name} fill="currentColor">
                <circle
                  cx={cx}
                  cy={cy}
                  r="6.5"
                  fill={i <= index ? "#f5c451" : "var(--rl-primary)"}
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <text
                  x={middle ? 150 : tx}
                  y={middle ? 12 : ty + 14}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight={i === index ? 700 : 400}
                  opacity={i === index ? 1 : 0.8}
                >
                  {l.name}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="absolute inset-x-0 top-[34%] grid justify-items-center text-center">
          <p className="flex items-center gap-2 font-heading text-6xl font-bold leading-none tabular-nums">
            {balance}
            <StampIcon icon="estrella" className="size-10 text-[#f5c451]" />
          </p>
          <p className="mt-2 text-sm">{balance === 1 ? "estrella" : "estrellas"}</p>
        </div>
      </div>
      <p
        aria-live="polite"
        className="mt-1 text-balance text-center text-xl font-semibold leading-snug"
      >
        {message}
      </p>
      {next && (
        <p className="mt-1 text-center opacity-80">
          A {next.from - earned} del nivel {next.name}
        </p>
      )}
    </div>
  );
}
