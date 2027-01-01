import { money } from "@localidad/api-sdk";
import { cx, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { ArrowRight, CalendarDays, ChefHat, CircleCheck, ReceiptText } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LiveProps } from "../Business";
import { DayColumns, HourMap, Period, Ranking, Stat, type Days } from "../charts";
import { businessHref } from "../route";
import { isoDay, Panel, Title } from "../shared";
import { Today } from "../Today";

export function Home(props: LiveProps) {
  const { client, tenant, orders, reservations } = props;
  const [days, setDays] = useState<Days>("30");
  const has = (m: string) => tenant.modules.includes(m);
  const data = useAsync(async () => {
    const query = { days };
    const [sales, demand, loyalty] = await Promise.all([
      has("orders") ? client.get("/api/orders/summary", { query }) : null,
      client.get("/api/insights", { query }),
      has("loyalty") ? client.get("/api/loyalty/summary", { query }) : null,
    ]);
    return { sales, demand, loyalty };
  }, [client]);
  // Al cambiar el período se conserva lo que ya se ve hasta que llega lo nuevo.
  const loadedDays = useRef(days);
  useEffect(() => {
    if (loadedDays.current === days) return;
    loadedDays.current = days;
    void data.reload();
  }, [days, data.reload]);

  const isNew = !tenant.content.hero.image_url || !Object.keys(tenant.opening_hours).length;
  const list = orders.data ?? [];
  const now = [
    {
      key: "pedidos",
      show: has("orders"),
      icon: ReceiptText,
      n: list.filter((o) => o.status === "pending").length,
      text: ["pedido por confirmar", "pedidos por confirmar"],
    },
    {
      key: "cocina",
      show: has("orders"),
      icon: ChefHat,
      n: list.filter(
        (o) =>
          (o.kitchen_status === "queued" || o.kitchen_status === "preparing") &&
          o.status !== "pending" &&
          o.status !== "cancelled",
      ).length,
      text: ["pedido en la cocina", "pedidos en la cocina"],
    },
    {
      key: "reservas",
      show: has("reservations"),
      icon: CalendarDays,
      n: (reservations.data ?? []).filter(
        (r) =>
          isoDay(new Date(r.reserved_for)) === isoDay() &&
          (r.status === "pending" || r.status === "confirmed"),
      ).length,
      text: ["reserva para hoy", "reservas para hoy"],
    },
  ].filter((x) => x.show);

  return (
    <div className="grid gap-6">
      <Title>Hola{props.ctx.user.name ? `, ${props.ctx.user.name.split(" ")[0]}` : ""}</Title>
      {now.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {now.map(({ key, icon: Icon, n, text }) => (
            <li key={key}>
              <a
                href={businessHref(tenant.tenant_id, key)}
                className={cx(
                  "flex min-h-20 items-center gap-3 rounded-card border p-4 transition-transform duration-150 ease-ui active:scale-[0.985]",
                  n > 0 ? "border-primary bg-primary text-on-primary" : "border-line bg-surface",
                )}
              >
                <Icon aria-hidden="true" className="size-7 shrink-0" />
                <span className="flex-1 leading-tight">
                  <strong className="text-2xl">{n}</strong> {n === 1 ? text[0] : text[1]}
                </span>
                <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {/* Quien recién empieza necesita sus pasos, no un día en cero. */}
      {isNew && <Setup {...props} />}
      {has("orders") && <Today {...props} />}
      {!isNew && <Setup {...props} />}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Cómo te va</h2>
        <Period value={days} onChange={setDays} />
      </div>
      {data.error && !data.data ? (
        <LoadError error={data.error} retry={data.reload} />
      ) : !data.data ? (
        <Skeleton className="h-80" />
      ) : (
        <Results {...data.data} />
      )}
    </div>
  );
}

type Data = {
  sales: Awaited<ReturnType<typeof salesOf>> | null;
  demand: Awaited<ReturnType<typeof demandOf>>;
  loyalty: Awaited<ReturnType<typeof loyaltyOf>> | null;
};
const salesOf = (p: LiveProps) => p.client.get("/api/orders/summary");
const demandOf = (p: LiveProps) => p.client.get("/api/insights");
const loyaltyOf = (p: LiveProps) => p.client.get("/api/loyalty/summary");

function Results({ sales, demand, loyalty }: Data) {
  const missing = demand.searches.filter((s) => !s.found);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {sales && (
          <>
            <Stat label="Ventas cobradas" value={money(sales.sales)} />
            <Stat
              label="Pedidos pagados"
              value={sales.paid_orders}
              hint={sales.paid_orders ? `${money(sales.average_ticket)} cada uno` : undefined}
            />
            <Stat
              label="Clientes que compraron"
              value={sales.customers}
              hint={`${sales.returning_customers} volvieron`}
            />
          </>
        )}
        <Stat
          label="Visitas a tu página"
          value={demand.visits}
          hint={`${demand.directions} pidieron cómo llegar`}
        />
        {loyalty && !sales && <Stat label="Tarjetas de premios" value={loyalty.members} />}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {sales && (
          <Panel title="Ventas por día">
            <DayColumns
              points={sales.series.map((p) => ({ day: p.day, value: p.sales }))}
              format={(n) => money(n).replace(/[.,]00$/, "")}
              empty="Aquí verás tus ventas cuando cobres el primer pedido."
            />
          </Panel>
        )}
        <Panel title="Cuándo te miran">
          <HourMap
            hours={demand.hours}
            unit="visitas"
            empty="Todavía no hay visitas en este período."
          />
        </Panel>
        {sales && (
          <Panel title="Lo que más vendes">
            <Ranking
              rows={sales.products
                .slice(0, 6)
                .map((p) => ({ name: p.name, value: p.quantity, note: money(p.sales) }))}
              empty="Aún no hay ventas."
            />
          </Panel>
        )}
        <Panel title="Lo que más miran" hint="Qué platos abren, y cuántas veces los agregan.">
          <Ranking
            rows={demand.products
              .filter((p) => p.views > 0)
              .slice(0, 6)
              .map((p) => ({ name: p.name, value: p.views, note: `${p.carts} al pedido` }))}
            empty="Aún nadie abre un plato."
          />
        </Panel>
        <Panel
          title="Lo que buscan y no tienes"
          hint="Palabras que escribieron en tu carta sin encontrar nada."
        >
          <Ranking
            rows={missing.slice(0, 6).map((s) => ({ name: s.term, value: s.total }))}
            empty="Por ahora encuentran lo que buscan."
          />
        </Panel>
        {loyalty && (
          <Panel title="Premios">
            <dl className="grid grid-cols-3 gap-3 text-center">
              {(
                [
                  ["Tarjetas", loyalty.members],
                  ["Estrellas dadas", loyalty.stamps],
                  ["Premios entregados", loyalty.redeemed],
                ] as [string, ReactNode][]
              ).map(([k, v]) => (
                <div key={k} className="grid">
                  <dd className="order-first text-3xl font-semibold">{v}</dd>
                  <dt className="text-sm text-muted">{k}</dt>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </div>
    </div>
  );
}

/** Lo que le falta a un negocio nuevo para verse completo. Desaparece al terminar. */
function Setup({ client, tenant }: LiveProps) {
  const has = (m: string) => tenant.modules.includes(m);
  const state = useAsync(async () => {
    const [products, areas, loyalty, qr] = await Promise.all([
      has("catalog") ? client.get("/api/catalog/products") : [],
      has("reservations") ? client.get("/api/reservations/areas") : [],
      has("loyalty") ? client.get("/api/loyalty/settings") : null,
      has("orders")
        ? client.getBlob("/api/orders/payment-qr").then(
            (image) => image.size > 0,
            () => false,
          )
        : true,
    ]);
    return { products, areas, loyalty, qr };
  }, [client]);
  if (!state.data) return null;
  const { products, areas, loyalty, qr } = state.data;
  const steps: { done: boolean; text: string; to: string }[] = [
    { done: !!tenant.content.hero.image_url, text: "Pon la foto de tu portada", to: "apariencia" },
    { done: tenant.latitude !== null, text: "Marca tu local en el mapa", to: "local" },
    {
      done: Object.keys(tenant.opening_hours).length > 0,
      text: "Escribe tu horario",
      to: "local",
    },
    ...(has("catalog")
      ? [
          { done: products.length > 0, text: "Crea tu menú", to: "carta" },
          {
            done: products.some((p) => p.image_url),
            text: "Sube fotos de tus platos",
            to: "carta",
          },
        ]
      : []),
    ...(has("orders") ? [{ done: qr, text: "Sube tu QR de cobro", to: "pedidos" }] : []),
    ...(has("reservations")
      ? [
          {
            done: areas.some((a) => a.tables.length > 0),
            text: "Agrega tus mesas",
            to: "reservas",
          },
        ]
      : []),
    ...(has("loyalty")
      ? [{ done: !!loyalty?.rewards.length, text: "Elige tus premios", to: "premios" }]
      : []),
  ];
  const missing = steps.filter((s) => !s.done);
  if (missing.length === 0) return null;
  return (
    <Panel
      title="Para que tu página se vea completa"
      hint={`Listo ${steps.length - missing.length} de ${steps.length}`}
    >
      <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.text}>
            {s.done ? (
              <span className="flex min-h-11 items-center gap-3 text-muted">
                <CircleCheck aria-label="Hecho" className="size-5 shrink-0 text-primary" /> {s.text}
              </span>
            ) : (
              <a
                href={businessHref(tenant.tenant_id, s.to)}
                className="flex min-h-11 items-center gap-3 font-semibold underline-offset-4 hover:underline"
              >
                <span
                  aria-hidden="true"
                  className="size-5 shrink-0 rounded-full border-2 border-line"
                />
                {s.text}
                <ArrowRight aria-hidden="true" className="size-4" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
