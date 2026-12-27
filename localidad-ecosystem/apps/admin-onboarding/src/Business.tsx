import { siteUrl, type TenantDetail } from "@localidad/api-sdk";
import {
  Badge,
  buttonClass,
  LoadError,
  Notice,
  ReadOnly,
  Skeleton,
  Tabs,
  useAsync,
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { useMemo, useState, type ComponentType } from "react";
import { businessHref } from "./route";
import { Appearance } from "./sections/Appearance";
import { Customers } from "./sections/Customers";
import { Menu } from "./sections/Menu";
import { Orders } from "./sections/Orders";
import { Platform } from "./sections/Platform";
import { ProfileSection } from "./sections/ProfileSection";
import { Promos } from "./sections/Promos";
import { Reservations } from "./sections/Reservations";
import { tenantStatus, type SectionProps } from "./shared";

const sections: {
  key: string;
  label: string;
  module?: string;
  superadmin?: boolean;
  View: ComponentType<SectionProps>;
}[] = [
  { key: "pedidos", label: "Pedidos", module: "orders", View: Orders },
  { key: "reservas", label: "Reservas", module: "reservations", View: Reservations },
  { key: "carta", label: "Carta", module: "catalog", View: Menu },
  { key: "promociones", label: "Promociones", module: "promos", View: Promos },
  { key: "clientes", label: "Clientes", View: Customers },
  { key: "datos", label: "Datos y ubicación", View: ProfileSection },
  { key: "apariencia", label: "Apariencia", View: Appearance },
  { key: "plataforma", label: "Estado y módulos", superadmin: true, View: Platform },
];

export function Business({
  ctx,
  tenantId,
  section,
}: {
  ctx: AdminContext;
  tenantId: string;
  section?: string;
}) {
  const client = useMemo(() => ctx.client(tenantId), [ctx, tenantId]);
  const loaded = useAsync(
    () => client.get("/api/tenants/{tenant}", { params: { tenant: tenantId } }),
    [client, tenantId],
  );
  const [saved, setSaved] = useState<TenantDetail>();
  const tenant = saved ?? loaded.data;
  if (loaded.error && !tenant) return <LoadError error={loaded.error} retry={loaded.reload} />;
  if (!tenant) return <Skeleton className="h-60" />;

  const superadmin = ctx.user.role === "superadmin";
  const available = sections.filter(
    (s) => (!s.superadmin || superadmin) && (!s.module || tenant.modules.includes(s.module)),
  );
  const current = available.find((s) => s.key === section) ?? available[0]!;
  const [status, tone] = tenantStatus[tenant.status];
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center gap-3">
        {superadmin && (
          <a
            href="#/"
            aria-label="Volver a los negocios"
            className={buttonClass("secondary", "md", "px-3")}
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </a>
        )}
        <h1 className="mr-auto text-3xl font-bold">{tenant.display_name}</h1>
        {tenant.status === "active" ? (
          <a
            href={siteUrl(tenant)}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("secondary")}
          >
            Ver sitio <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        ) : (
          <Badge tone={tone}>{status}</Badge>
        )}
      </div>
      {tenant.status !== "active" && (
        <Notice tone="warn">
          El sitio no está visible para los clientes.
          {!superadmin && " Puedes consultar tus datos, pero no hacer cambios."}
        </Notice>
      )}
      <Tabs
        label="Secciones"
        tabs={available}
        value={current.key}
        onChange={(k) => {
          location.hash = businessHref(tenantId, k);
        }}
      />
      <ReadOnly value={tenant.status !== "active" && !superadmin}>
        <current.View ctx={ctx} client={client} tenant={tenant} onTenant={setSaved} />
      </ReadOnly>
    </div>
  );
}
