import type { ApiClient, TenantDetail, TenantStatus } from "@localidad/api-sdk";
import type { Tone } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";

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

export const orNull = (s: string) => s.trim() || null;

export const dateTime = (s: string, timeZone?: string) =>
  new Date(s).toLocaleString("es-EC", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
