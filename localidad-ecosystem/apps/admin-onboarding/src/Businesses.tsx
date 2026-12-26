import {
  Badge,
  buttonClass,
  Empty,
  LoadError,
  Skeleton,
  Tabs,
  useAsync,
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { businessHref } from "./route";
import { tenantStatus } from "./shared";

export function Businesses({ ctx }: { ctx: AdminContext }) {
  const list = useAsync(() => ctx.client().get("/api/tenants"), [ctx]);
  const [status, setStatus] = useState<"active" | "suspended" | "closed">("active");
  const count = (s: string) => list.data?.filter((t) => t.status === s).length;
  const visible = list.data?.filter((t) => t.status === status);
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Negocios</h1>
        <a href="#/nuevo" className={buttonClass()}>
          <Plus aria-hidden="true" className="size-5" /> Crear negocio
        </a>
      </div>
      <Tabs
        label="Estado"
        value={status}
        onChange={setStatus}
        tabs={[
          { key: "active", label: "Activos", count: count("active") },
          { key: "suspended", label: "Suspendidos", count: count("suspended") },
          { key: "closed", label: "De baja", count: count("closed") },
        ]}
      />
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !visible ? (
        <Skeleton className="h-40" />
      ) : visible.length === 0 ? (
        <Empty title="No hay negocios en este estado" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((t) => (
            <li key={t.tenant_id}>
              <a
                href={businessHref(t.tenant_id)}
                className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 hover:border-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold">{t.display_name}</span>
                  <span className="block truncate text-muted">
                    {t.domain ?? t.address ?? t.tenant_id}
                  </span>
                </span>
                <Badge tone={tenantStatus[t.status][1]}>{tenantStatus[t.status][0]}</Badge>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
