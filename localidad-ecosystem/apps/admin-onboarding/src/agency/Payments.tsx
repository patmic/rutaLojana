import { money, type BillingRow } from "@localidad/api-sdk";
import { Badge, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { Stat } from "../charts";
import { businessHref } from "../route";
import { billingState, longDay, Title } from "../shared";

/** Primero lo que necesita una llamada: vencidos y por vencer. */
const order = { vencida: 0, por_vencer: 1, sin_plan: 2, al_dia: 3 };

export function Payments({ ctx }: { ctx: AdminContext }) {
  const list = useAsync(() => ctx.client().get("/api/billing"), [ctx]);
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-60" />;
  const active = list.data.filter((b) => b.status === "active");
  const rows = [...active].sort(
    (a, b) => order[a.state] - order[b.state] || a.display_name.localeCompare(b.display_name, "es"),
  );
  const paying = active.filter((b) => b.state !== "sin_plan");
  const late = active.filter((b) => b.state === "vencida");
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Cobros</Title>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Cada mes, si todos pagan"
          value={money(paying.reduce((n, b) => n + b.monthly_price, 0))}
          hint={paying.length === 1 ? "1 negocio con plan" : `${paying.length} negocios con plan`}
        />
        <Stat
          label="Vencidos"
          value={late.length}
          hint={
            late.length
              ? `${money(late.reduce((n, b) => n + b.monthly_price, 0))} al mes`
              : "Nadie debe"
          }
        />
        <Stat
          label="Cobrado hasta hoy"
          value={money(list.data.reduce((n, b) => n + b.total_paid, 0))}
        />
      </div>
      {rows.length === 0 ? (
        <Empty title="Aún no hay negocios activos" />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {rows.map((b) => (
            <li key={b.tenant_id}>
              <PaymentRow b={b} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PaymentRow({ b }: { b: BillingRow }) {
  const [text, tone] = billingState[b.state];
  return (
    <a
      href={businessHref(b.tenant_id, "plataforma")}
      className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-ink/3"
    >
      <strong className="min-w-0 flex-1 basis-48 truncate text-lg">{b.display_name}</strong>
      <span className="text-muted">
        {b.state === "sin_plan"
          ? "Sin plan acordado"
          : b.paid_until
            ? `${b.state === "vencida" ? "Venció" : "Pagado hasta"} el ${longDay(b.paid_until)}`
            : "Aún no paga"}
      </span>
      {b.state !== "sin_plan" && (
        <span className="tabular-nums">{money(b.monthly_price)} al mes</span>
      )}
      <Badge tone={tone}>{text}</Badge>
    </a>
  );
}
