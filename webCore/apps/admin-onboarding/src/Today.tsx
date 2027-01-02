import { money, type DayReport, type Reservation } from "@localidad/api-sdk";
import { Button, buttonClass, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { longDate, time } from "@localidad/site-kit";
import { ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LiveProps } from "./Business";
import { Stat } from "./charts";
import { sum } from "./floor";
import { Ways, wayNames } from "./sections/Cash";
import { isoDay, Panel } from "./shared";

const DAY = 86_400_000;
const noon = (day: string) => `${day}T12:00:00-05:00`;
const weekday = (day: string) =>
  new Date(noon(day)).toLocaleDateString("es-EC", {
    timeZone: "America/Guayaquil",
    weekday: "long",
  });

/** Comparado con el mismo día de la semana pasada: un lunes no se mide contra un sábado. */
function against(r: DayReport, today: boolean) {
  if (!r.last_week) return undefined;
  const change = Math.round((r.sales / r.last_week - 1) * 100);
  const when = `el ${weekday(r.day)} pasado${today ? " a esta hora" : ""}`;
  if (change === 0) return `Igual que ${when}`;
  // "1.774% más" no le dice nada a nadie.
  if (change >= 200) return `${Math.round(r.sales / r.last_week)} veces lo vendido ${when}`;
  return `${Math.abs(change)}% ${change > 0 ? "más" : "menos"} que ${when}`;
}

const visits = (list: Reservation[], day: string) => {
  const mine = list.filter(
    (r) => isoDay(new Date(r.reserved_for)) === day && r.customer_name !== "Sin reserva",
  );
  const n = (...s: Reservation["status"][]) => mine.filter((r) => s.includes(r.status)).length;
  return {
    total: mine.length - n("cancelled"),
    came: n("seated", "completed"),
    missed: n("no_show"),
    cancelled: n("cancelled"),
  };
};

/** El resumen para compartir: lo que el dueño quiere leer cuando no estuvo. */
function summary(name: string, r: DayReport, v?: ReturnType<typeof visits>) {
  const ways = wayNames.filter(([k]) => r[k] > 0).map(([k, label]) => `${label}: ${money(r[k])}`);
  return [
    `*${name}*, ${longDate(noon(r.day))}`,
    `Vendido: *${money(r.sales)}* en ${r.orders} ${r.orders === 1 ? "pedido" : "pedidos"}`,
    ...ways,
    ...(r.discounts > 0 ? [`Descuentos: ${money(r.discounts)}`] : []),
    ...(r.unpaid > 0 ? [`Por cobrar: ${money(r.unpaid)}`] : []),
    ...(r.average_minutes !== null
      ? [`Cocina: ${r.average_minutes} min en promedio, ${r.late} tarde`]
      : []),
    ...(r.cancelled.length ? [`Cancelados: ${r.cancelled.length}`] : []),
    ...(v?.total ? [`Reservas: ${v.total}, llegaron ${v.came}, no vinieron ${v.missed}`] : []),
    ...(r.products[0] ? [`Lo más pedido: ${r.products[0].name} (${r.products[0].quantity})`] : []),
  ].join("\n");
}

/** Cómo estuvo un día: para quien no estuvo en el local. */
export function Today({ client, tenant, orders, reservations }: LiveProps) {
  const [day, setDay] = useState(() => isoDay());
  const today = day === isoDay();
  const books = tenant.modules.includes("reservations");
  const data = useAsync(async () => {
    const [report, past] = await Promise.all([
      client.get("/api/orders/day", { query: { day } }),
      books && !today ? client.get("/api/reservations", { query: { past: "true" } }) : null,
    ]);
    return { report, past };
  }, [client, day]);
  // Mientras se mira hoy, cada cobro lo actualiza.
  const { reload } = data;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (today) void reload();
  }, [reload, today, orders.data]);
  const step = (n: number) => setDay(isoDay(new Date(noon(day)).getTime() + n * DAY));
  const r = data.data?.report;
  // Al cambiar de día llega primero el nombre y después las cifras: no se mezclan.
  const ready = r?.day === day ? r : undefined;
  const v = books ? visits((today ? reservations.data : data.data?.past) ?? [], day) : undefined;
  return (
    <section aria-label="Resumen del día" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Arrow label="Día anterior" onClick={() => step(-1)}>
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Arrow>
          <h2 className="min-w-0 text-2xl font-bold first-letter:uppercase">
            {today ? "Hoy" : longDate(noon(day))}
          </h2>
          <Arrow label="Día siguiente" disabled={today} onClick={() => step(1)}>
            <ChevronRight aria-hidden="true" className="size-6" />
          </Arrow>
        </div>
        {ready && ready.orders > 0 && (
          <a
            className={buttonClass("secondary", "sm")}
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(summary(tenant.display_name, ready, v))}`}
          >
            <Share2 aria-hidden="true" className="size-4" /> Enviar resumen
          </a>
        )}
      </div>
      {data.error && !ready ? (
        <LoadError error={data.error} retry={data.reload} />
      ) : !ready ? (
        <Skeleton className="h-52" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Vendido" value={money(ready.sales)} hint={against(ready, today)} />
            <Stat
              label="Pedidos cobrados"
              value={ready.orders}
              hint={
                ready.unpaid_orders
                  ? `${money(ready.unpaid)} por cobrar`
                  : ready.orders
                    ? `${money(ready.sales / ready.orders)} cada uno`
                    : undefined
              }
            />
            <Stat
              label="Tiempo de cocina"
              value={ready.average_minutes === null ? "Sin datos" : `${ready.average_minutes} min`}
              hint={
                ready.prepared
                  ? ready.late
                    ? `${ready.late} de ${ready.prepared} salieron tarde`
                    : "Todo salió a tiempo"
                  : undefined
              }
            />
            {v ? (
              <Stat
                label="Reservas"
                value={v.total}
                hint={
                  v.total + v.cancelled
                    ? `${v.came} ${v.came === 1 ? "llegó" : "llegaron"}, ${v.missed} no ${v.missed === 1 ? "vino" : "vinieron"}`
                    : undefined
                }
              />
            ) : (
              <Stat label="Descuentos" value={money(ready.discounts)} />
            )}
          </div>
          {(ready.orders > 0 || ready.cancelled.length > 0) && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
              <Panel
                title="Cómo pagaron"
                hint={ready.discounts > 0 ? `Descuentos: ${money(ready.discounts)}` : undefined}
              >
                <Ways takings={ready} />
              </Panel>
              <Panel title="Quién cobró">
                {ready.team.length === 0 ? (
                  <p className="text-muted">Todavía nadie.</p>
                ) : (
                  <ul className="grid gap-2">
                    {ready.team.map((t) => (
                      <li key={t.actor} className="flex justify-between gap-3">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {t.actor}
                          <span className="block text-sm text-muted">
                            {t.orders === 1 ? "1 pedido" : `${t.orders} pedidos`}
                          </span>
                        </span>
                        <strong className="shrink-0 tabular-nums">{money(t.sales)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel
                title="Cancelados"
                hint={
                  ready.cancelled.length
                    ? `${ready.cancelled.length}, por ${money(sum(ready.cancelled.map((c) => c.total)))}`
                    : undefined
                }
              >
                {ready.cancelled.length === 0 ? (
                  <p className="text-muted">Ninguno.</p>
                ) : (
                  <ul className="grid gap-2.5">
                    {ready.cancelled.slice(0, 6).map((c) => (
                      <li key={c.order_number} className="leading-tight">
                        <span className="flex justify-between gap-3">
                          <strong>{c.reason || "Sin motivo"}</strong>
                          <span className="shrink-0 tabular-nums">{money(c.total)}</span>
                        </span>
                        <span className="text-sm text-muted">
                          Pedido {c.order_number}, {time(c.at)}
                          {c.actor && `, ${c.actor}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Arrow({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      safe
      variant="ghost"
      size="sm"
      aria-label={label}
      disabled={disabled}
      className="-mx-1 px-2.5"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
