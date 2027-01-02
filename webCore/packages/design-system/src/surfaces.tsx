import { useEffect, useRef, type ReactNode } from "react";
import { Button, cx } from "./controls";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx("rounded-card border border-line bg-surface p-4", className)}>
      {children}
    </div>
  );
}

const tones = {
  neutral: "bg-ink/8 text-ink",
  primary: "bg-primary text-on-primary",
  good: "bg-green-100 text-green-900",
  warn: "bg-amber-100 text-amber-950",
  bad: "bg-red-100 text-red-900",
};
export type Tone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  wrap,
  children,
}: {
  tone?: Tone;
  /** Para un texto que puede ser largo: se parte en líneas en vez de ensanchar la pantalla. */
  wrap?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex max-w-full items-center gap-1 px-3 py-1 text-sm font-semibold",
        wrap ? "rounded-2xl leading-tight" : "whitespace-nowrap rounded-full leading-none",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cx("rounded-control px-4 py-3 text-base", tones[tone])}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx("animate-pulse rounded-card bg-ink/8", className)} />
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line px-4 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-muted">{children}</div>}
    </div>
  );
}

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div
      role="alert"
      className="grid justify-items-start gap-3 rounded-card border border-line bg-surface p-4"
    >
      <p>{error.message}</p>
      <Button safe variant="secondary" onClick={retry}>
        Reintentar
      </Button>
    </div>
  );
}

/** Pestañas que se desplazan de lado en pantallas angostas. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  fit,
}: {
  label: string;
  /** Pocas y cortas: se reparten el ancho y se ven todas sin deslizar. */
  fit?: boolean;
  tabs: { key: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Mueve solo la fila de pestañas; scrollIntoView movería también la página.
  useEffect(() => {
    const row = ref.current!;
    const tab = row.querySelector<HTMLElement>("[aria-pressed=true]");
    if (tab)
      row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [value]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={cx(
        "flex py-1",
        fit ? "gap-1.5" : "-mx-4 gap-2 overflow-x-auto px-4 [scrollbar-width:none]",
      )}
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={t.key === value}
          onClick={() => onChange(t.key)}
          className={cx(
            fit ? "flex-auto px-2" : "shrink-0 px-5",
            "min-h-12 rounded-full font-semibold transition-[transform,background-color,color] duration-150 ease-ui active:scale-[0.97]",
            t.key === value
              ? "bg-primary text-on-primary"
              : "border border-line bg-surface text-ink",
          )}
        >
          {t.label}
          {!!t.count && (
            <span className={cx("tabular-nums opacity-80", fit ? "ml-1.5" : "ml-2")}>
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
