import { runtimeConfig, type MonitoringEvent, type MonitoringSnapshot } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  cx,
  Empty,
  Notice,
  SelectField,
  Skeleton,
  useAsync,
} from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import type { AdminContext } from "@localidad/site-kit/admin";
import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Charts } from "./Charts";
import { Matrix } from "./Matrix";
import { clock, health, Light, percent } from "./status";
import { levelTone, Traces } from "./Traces";
import { useMonitoring } from "./use-monitoring";

export function Dashboard({ ctx }: { ctx: AdminContext }) {
  const client = useMemo(() => ctx.client(), [ctx]);
  const { snapshot, events, connected } = useMonitoring(client);
  const tenants = useAsync(() => client.get("/api/tenants"), [client]);
  const [tenant, setTenant] = useState<string>();

  // Un negocio recién creado aparece sin recargar la página.
  const { reload } = tenants;
  useEffect(() => {
    const timer = setInterval(() => void reload(), 30_000);
    return () => clearInterval(timer);
  }, [reload]);

  const active = tenants.data?.filter((t) => t.status === "active") ?? [];
  const name = (id: string | null) =>
    id === null
      ? "Plataforma"
      : (tenants.data?.find((t) => t.tenant_id === id)?.display_name ?? id);
  const matches = (x: { tenant_id: string | null }) => !tenant || x.tenant_id === tenant;

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <a
            href={runtimeConfig().panelUrl}
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Panel
          </a>
          <Logo className="hidden h-10 w-auto sm:block" />
          <h1 className="mr-auto text-xl font-bold">Monitoreo</h1>
          <span role="status" className="flex items-center gap-2 font-semibold">
            <Light health={connected ? "good" : "warn"} /> {connected ? "En vivo" : "Reconectando"}
          </span>
          <Button variant="ghost" onClick={ctx.signOut}>
            Salir
          </Button>
        </div>
      </header>
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-10 p-4 pb-16">
        {!snapshot ? (
          <Skeleton className="h-80" />
        ) : (
          <>
            <Alerts snapshot={snapshot} name={name} />
            <Section
              title="Estado por negocio"
              note="Toca un negocio para ver solo sus trazas y eventos."
            >
              {active.length === 0 ? (
                <Empty title="No hay negocios activos" />
              ) : (
                <Matrix
                  tenants={active}
                  snapshot={snapshot}
                  selected={tenant}
                  onSelect={setTenant}
                />
              )}
              <Services snapshot={snapshot} />
            </Section>
            <Section title="Latencia y errores">
              <Charts snapshot={snapshot} />
            </Section>
            <div className="grid gap-5">
              <SelectField
                label="Trazas y eventos de"
                fieldClass="max-w-xs"
                value={tenant ?? ""}
                onChange={(e) => setTenant(e.target.value || undefined)}
              >
                <option value="">Todos los negocios</option>
                {active.map((t) => (
                  <option key={t.tenant_id} value={t.tenant_id}>
                    {t.display_name}
                  </option>
                ))}
              </SelectField>
              <div className="grid gap-10 lg:grid-cols-2 lg:gap-5">
                <Section
                  title="Trazas"
                  note="El recorrido de cada petición, del navegador al servicio."
                >
                  <Traces traces={snapshot.traces.filter(matches)} client={client} name={name} />
                </Section>
                <Section title="Eventos recientes">
                  <Events events={events.filter(matches)} name={name} />
                </Section>
              </div>
            </div>
            <Section
              title="Experiencia en el navegador"
              note="Core Web Vitals: el 75 % de las visitas está en este valor o mejor. Último día."
            >
              <Vitals snapshot={snapshot} name={name} />
            </Section>
          </>
        )}
      </main>
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-1 content-start gap-3">
      <div>
        <h2 className="text-2xl font-bold">{title}</h2>
        {note && <p className="text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Alerts({
  snapshot,
  name,
}: {
  snapshot: MonitoringSnapshot;
  name: (id: string | null) => string;
}) {
  const open = snapshot.alerts.filter((a) => !a.resolved_at);
  if (open.length === 0) return <Notice tone="good">No hay alertas abiertas.</Notice>;
  return (
    <ul className="grid gap-2">
      {open.map((a) => (
        <li key={a.alert_id}>
          <Notice tone="bad">
            <strong>{a.module}</strong> en {name(a.tenant_id)}: {percent(a.error_rate)} de errores
            al abrirse la alerta, a las {clock(a.opened_at)}.
          </Notice>
        </li>
      ))}
    </ul>
  );
}

function Services({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const names = [
    "api-gateway",
    "tenant-auth-service",
    "catalog-service",
    "promos-service",
    "reservations-service",
    "orders-service",
    "loyalty-service",
    "media-service",
  ];
  return (
    <ul aria-label="Servicios" className="flex flex-wrap gap-2">
      {names.map((n) => (
        <li
          key={n}
          className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1"
        >
          <Light
            health={health(
              snapshot.stats.filter((s) => s.module === n),
              snapshot.threshold,
            )}
          />{" "}
          {n}
        </li>
      ))}
    </ul>
  );
}

const kindText: Record<string, string> = {
  request: "Petición",
  js_error: "Error de JavaScript",
  mf_load: "Carga de módulo",
  mf_load_error: "Módulo caído",
  web_vital: "Rendimiento",
  log: "Registro",
};

function Events({
  events,
  name,
}: {
  events: MonitoringEvent[];
  name: (id: string | null) => string;
}) {
  const [only, setOnly] = useState<"all" | "problems">("all");
  const visible = events
    .filter((e) => only === "all" || e.level === "error" || e.level === "warning")
    .slice(0, 60);
  return (
    <>
      <div role="group" aria-label="Filtrar eventos" className="flex gap-2">
        {(["all", "problems"] as const).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={only === k ? "primary" : "secondary"}
            aria-pressed={only === k}
            onClick={() => setOnly(k)}
          >
            {k === "all" ? "Todos" : "Solo problemas"}
          </Button>
        ))}
      </div>
      {visible.length === 0 ? (
        <Empty title="Sin eventos" />
      ) : (
        <ul className="max-h-[40rem] divide-y divide-line overflow-y-auto rounded-card border border-line bg-surface">
          {visible.map((e) => (
            <li
              key={e.event_id}
              className={cx(
                "grid grid-cols-1 gap-1 px-4 py-2.5",
                e.level === "error" && "bg-red-50",
              )}
            >
              <span className="flex justify-between gap-3">
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{e.message}</span>
                <span className="shrink-0 tabular-nums text-muted">{clock(e.received_at)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                {(e.level === "error" || e.level === "warning") && (
                  <Badge tone={levelTone[e.level]![1]}>{levelTone[e.level]![0]}</Badge>
                )}
                <span>{kindText[e.kind] ?? e.kind}</span>
                <span>{e.module}</span>
                <span>{name(e.tenant_id)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// Umbrales de web.dev: [bueno hasta, regular hasta]
const vitals: Record<
  string,
  { label: string; limits: [number, number]; format: (n: number) => string }
> = {
  LCP: {
    label: "Carga del contenido principal",
    limits: [2500, 4000],
    format: (n) => `${(n / 1000).toFixed(1)} s`,
  },
  INP: { label: "Respuesta al tocar", limits: [200, 500], format: (n) => `${Math.round(n)} ms` },
  CLS: { label: "Saltos en la página", limits: [0.1, 0.25], format: (n) => n.toFixed(2) },
  TTFB: { label: "Primera respuesta", limits: [800, 1800], format: (n) => `${Math.round(n)} ms` },
};

function Vitals({
  snapshot,
  name,
}: {
  snapshot: MonitoringSnapshot;
  name: (id: string | null) => string;
}) {
  const rows = [...new Set(snapshot.vitals.map((v) => v.tenant_id))];
  if (rows.length === 0) return <Empty title="Aún no hay visitas medidas" />;
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table className="w-full min-w-[40rem] text-left">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="px-4 py-3">
              Sitio
            </th>
            {Object.entries(vitals).map(([k, v]) => (
              <th key={k} scope="col" className="px-4 py-3">
                {v.label} ({k})
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((id) => (
            <tr key={id ?? "-"} className="border-b border-line last:border-0">
              <th scope="row" className="px-4 py-3">
                {name(id)}
              </th>
              {Object.entries(vitals).map(([k, v]) => {
                const x = snapshot.vitals.find((y) => y.tenant_id === id && y.name === k);
                return (
                  <td key={k} className="px-4 py-3 tabular-nums">
                    {x ? (
                      <span className="flex items-center gap-2">
                        <Light
                          health={
                            x.p75 <= v.limits[0] ? "good" : x.p75 <= v.limits[1] ? "warn" : "bad"
                          }
                        />
                        {v.format(x.p75)}
                      </span>
                    ) : (
                      "–"
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
