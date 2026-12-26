import type { MonitoringStat } from "@localidad/api-sdk";

export type Health = "good" | "warn" | "bad" | "idle";

/** Más lento que esto (p95) se marca en amarillo. */
export const SLOW_MS = 1000;

export const healthText: Record<Health, string> = {
  good: "Bien",
  warn: "Atención",
  bad: "Falla",
  idle: "Sin uso",
};
const color: Record<Health, string> = {
  good: "var(--st-good)",
  warn: "var(--st-warn)",
  bad: "var(--st-bad)",
  idle: "var(--st-off)",
};

export function health(stats: MonitoringStat[], threshold: number): Health {
  const total = stats.reduce((n, s) => n + s.total, 0);
  if (total === 0) return "idle";
  const errors = stats.reduce((n, s) => n + s.errors, 0);
  if (errors / total > threshold) return "bad";
  if (errors > 0 || stats.some((s) => (s.p95_ms ?? 0) > SLOW_MS)) return "warn";
  return "good";
}

/** La forma cambia junto con el color, para quien no distingue rojo y verde. */
export function Light({ health: h }: { health: Health }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
      {h === "good" && <circle cx="8" cy="8" r="7" fill={color.good} />}
      {h === "warn" && <path d="M8 1 15.5 14.5H.5Z" fill={color.warn} />}
      {h === "bad" && <path d="M5 1h6l4 4v6l-4 4H5l-4-4V5Z" fill={color.bad} />}
      {h === "idle" && (
        <circle cx="8" cy="8" r="5.5" fill="none" stroke={color.idle} strokeWidth="2.5" />
      )}
    </svg>
  );
}

export const ms = (n: number | null | undefined) =>
  n == null ? "–" : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`;
export const percent = (n: number) =>
  `${(n * 100).toLocaleString("es-EC", { maximumFractionDigits: 1 })} %`;
export const clock = (s: string) => new Date(s).toLocaleTimeString("es-EC", { hour12: false });
