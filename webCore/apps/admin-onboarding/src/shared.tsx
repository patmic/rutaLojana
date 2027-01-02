import type { ApiClient, BillingState, TenantDetail, TenantStatus } from "@localidad/api-sdk";
import { Button, cx, type Tone } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { useState, type ReactNode } from "react";

export interface SectionProps {
  ctx: AdminContext;
  /** Opera sobre este negocio. */
  client: ApiClient;
  tenant: TenantDetail;
  onTenant: (t: TenantDetail) => void;
}

export const tenantStatus: Record<TenantStatus, [string, Tone]> = {
  active: ["Activo", "good"],
  suspended: ["Suspendido", "warn"],
  closed: ["De baja", "bad"],
};

export const billingState: Record<BillingState, [string, Tone]> = {
  sin_plan: ["Sin plan", "neutral"],
  al_dia: ["Al día", "good"],
  por_vencer: ["Por vencer", "warn"],
  vencida: ["Vencida", "bad"],
};

export { cut, wasCut } from "@localidad/site-kit";

export const orNull = (s: string) => s.trim() || null;

const ZONE = "America/Guayaquil";
export const dateTime = (s: string, timeZone = ZONE) =>
  new Date(s).toLocaleString("es-EC", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/** Fecha "AAAA-MM-DD" o instante, en palabras: "26 de diciembre de 2026". */
export const longDay = (s: string) =>
  new Date(s.length === 10 ? `${s}T12:00:00-05:00` : s).toLocaleDateString("es-EC", {
    timeZone: ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** "las 14:30", "ayer" o "hace 3 días". */
export function ago(iso: string) {
  const days = Math.round((Date.parse(isoDay()) - Date.parse(isoDay(new Date(iso)))) / 864e5);
  if (days === 0) return `las ${dateTime(iso).slice(-5)}`;
  return days === 1 ? "ayer" : `hace ${days} días`;
}

/** Fecha "AAAA-MM-DD" en Loja. */
export const isoDay = (at: number | Date = Date.now()) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: ZONE });

export function Title({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold leading-tight">{children}</h1>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Bloque con título dentro de una sección. */
export function Panel({
  title,
  hint,
  actions,
  className,
  children,
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cx(
        "grid min-w-0 content-start gap-4 rounded-card border border-line bg-surface p-4 sm:p-5",
        className,
      )}
    >
      <div className="col-span-full flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold leading-tight">{title}</h2>
          {hint && <p className="mt-0.5 text-muted">{hint}</p>}
        </div>
        {actions && <div className="-my-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Borrar pide un segundo toque en el mismo botón. */
export function DeleteButton({
  busy,
  onDelete,
  children = "Borrar",
}: {
  busy?: boolean;
  onDelete: () => void;
  children?: ReactNode;
}) {
  const [sure, setSure] = useState(false);
  return (
    <Button
      variant={sure ? "danger" : "ghost"}
      disabled={busy}
      onBlur={() => setSure(false)}
      onClick={() => (sure ? onDelete() : setSure(true))}
    >
      {sure ? "Sí, borrar" : children}
    </Button>
  );
}
