import type { BillingRow, Tenant, TenantStatus } from "@localidad/api-sdk";
import {
  Badge,
  buttonClass,
  Empty,
  LoadError,
  Skeleton,
  Tabs,
  TextField,
  useAsync,
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { businessHref } from "./route";
import { billingState, tenantStatus, Title } from "./shared";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Businesses({ ctx }: { ctx: AdminContext }) {
  const list = useAsync(async () => {
    const [tenants, billing] = await Promise.all([
      ctx.client().get("/api/tenants"),
      ctx.client().get("/api/billing"),
    ]);
    return { tenants, billing: new Map(billing.map((b) => [b.tenant_id, b])) };
  }, [ctx]);
  const [status, setStatus] = useState<TenantStatus>("active");
  const [search, setSearch] = useState("");
  const words = plain(search.trim());
  const count = (s: string) => list.data?.tenants.filter((t) => t.status === s).length;
  const visible = list.data?.tenants.filter(
    (t) =>
      t.status === status &&
      plain(`${t.display_name} ${t.contact_name} ${t.domain ?? ""} ${t.address}`).includes(words),
  );
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <a href="#/nuevo" className={buttonClass()}>
            <Plus aria-hidden="true" className="size-5" /> Crear negocio
          </a>
        }
      >
        Negocios
      </Title>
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
      <TextField
        label="Buscar"
        type="search"
        fieldClass="max-w-md"
        placeholder="Nombre, contacto o dirección"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !visible ? (
        <Skeleton className="h-40" />
      ) : visible.length === 0 ? (
        <Empty title={words ? "Ningún negocio coincide" : "No hay negocios en este estado"} />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {visible.map((t) => (
            <li key={t.tenant_id}>
              <Row tenant={t} billing={list.data!.billing.get(t.tenant_id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ tenant: t, billing }: { tenant: Tenant; billing?: BillingRow }) {
  const [text, tone] =
    t.status === "active" && billing ? billingState[billing.state] : tenantStatus[t.status];
  return (
    <a
      href={businessHref(t.tenant_id)}
      className="flex min-h-18 items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-ink/3"
    >
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-lg">{t.display_name}</strong>
        <span className="block truncate text-muted">
          {[t.domain, t.address].filter(Boolean).join(", ") || t.tenant_id}
        </span>
      </span>
      <Badge tone={tone}>{text}</Badge>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
    </a>
  );
}
