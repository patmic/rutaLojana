import { LoadError, Skeleton, useAsync } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { useEffect, useRef, useState } from "react";
import { DayColumns, HourMap, Period, Ranking, Stat, type Days } from "../charts";
import { Panel, Title } from "../shared";

/** Qué busca Loja. Lo que no encuentra dice a qué negocio visitar después. */
export function Demand({ ctx }: { ctx: AdminContext }) {
  const [days, setDays] = useState<Days>("30");
  const data = useAsync(async () => {
    const client = ctx.client();
    const [demand, sites] = await Promise.all([
      client.get("/api/monitoring/demand", { query: { days } }),
      client.get("/api/public/sites"),
    ]);
    return { demand, names: new Map(sites.map((s) => [s.tenant_id, s.display_name])) };
  }, [ctx]);
  const loadedDays = useRef(days);
  useEffect(() => {
    if (loadedDays.current === days) return;
    loadedDays.current = days;
    void data.reload();
  }, [days, data.reload]);

  const d = data.data?.demand;
  const missing = d?.searches.filter((s) => !s.found) ?? [];
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title actions={<Period value={days} onChange={setDays} />}>Demanda</Title>
      {data.error && !d ? (
        <LoadError error={data.error} retry={data.reload} />
      ) : !d ? (
        <Skeleton className="h-80" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visitas a negocios" value={d.visits} />
            <Stat
              label="Pidieron cómo llegar"
              value={d.businesses.reduce((n, b) => n + b.directions, 0)}
            />
            <Stat
              label="Abrieron WhatsApp"
              value={d.businesses.reduce((n, b) => n + b.whatsapp, 0)}
            />
            <Stat label="Platos agregados" value={d.businesses.reduce((n, b) => n + b.carts, 0)} />
          </div>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Panel title="Lo que buscan y nadie ofrece" hint="Tu próxima visita de ventas.">
              <Ranking
                rows={missing.slice(0, 10).map((s) => ({ name: s.term, value: s.total }))}
                empty="Todavía no hay búsquedas sin resultado."
              />
            </Panel>
            <Panel title="Lo que más buscan">
              <Ranking
                rows={d.searches
                  .filter((s) => s.found)
                  .slice(0, 10)
                  .map((s) => ({ name: s.term, value: s.total }))}
                empty="Todavía no hay búsquedas."
              />
            </Panel>
            <Panel title="Visitas por día">
              <DayColumns
                points={d.series.map((p) => ({ day: p.day, value: p.total }))}
                format={(n) => String(Math.round(n))}
                empty="Todavía no hay visitas."
              />
            </Panel>
            <Panel title="A qué hora buscan">
              <HourMap hours={d.hours} unit="visitas" empty="Todavía no hay visitas." />
            </Panel>
            <Panel title="Negocios más visitados" className="lg:col-span-2">
              <Ranking
                rows={d.businesses.slice(0, 12).map((b) => ({
                  name: data.data!.names.get(b.tenant_id) ?? b.tenant_id,
                  value: b.visits,
                  note: `${b.directions} cómo llegar, ${b.whatsapp} WhatsApp`,
                }))}
                empty="Todavía no hay visitas."
              />
            </Panel>
          </div>
          <p className="text-sm text-muted">Se cuentan visitas y palabras, nunca quién las hizo.</p>
        </>
      )}
    </div>
  );
}
