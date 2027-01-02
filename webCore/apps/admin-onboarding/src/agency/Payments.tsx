import {
  money,
  type BillingRow,
  type NetworkPayment,
  type PaymentConcept,
  type SubscriptionMethod,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Empty,
  LoadError,
  SelectField,
  Sheet,
  Skeleton,
  Tabs,
  TextField,
  toast,
  useAsync,
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { methods, paidFor, PaymentForm } from "../Billing";
import { Stat } from "../charts";
import { csvDate, downloadCsv } from "../csv";
import { addMonths } from "../months";
import { businessHref } from "../route";
import { billingState, isoDay, longDay, Title } from "../shared";

/** Primero lo que necesita una llamada: vencidos y por vencer. */
const order = { vencida: 0, por_vencer: 1, sin_plan: 2, al_dia: 3 };

export function Payments({ ctx }: { ctx: AdminContext }) {
  const [tab, setTab] = useState<"state" | "log">("state");
  const list = useAsync(() => ctx.client().get("/api/billing"), [ctx]);
  const [paying, setPaying] = useState<BillingRow>();
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-60" />;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Cobros</Title>
      <Tabs
        label="Cobros"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "state", label: "Quién debe" },
          { key: "log", label: "Registro" },
        ]}
      />
      {tab === "state" ? (
        <State list={list.data} onPay={setPaying} />
      ) : (
        <Log ctx={ctx} businesses={list.data} />
      )}
      <Sheet
        open={!!paying}
        title={`Pago de ${paying?.display_name ?? ""}`}
        onClose={() => setPaying(undefined)}
      >
        {paying && (
          <Pay
            ctx={ctx}
            tenant={paying.tenant_id}
            onDone={async () => {
              setPaying(undefined);
              toast("Pago anotado");
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function State({ list, onPay }: { list: BillingRow[]; onPay: (b: BillingRow) => void }) {
  const active = list.filter((b) => b.status === "active");
  const rows = [...active].sort(
    (a, b) => order[a.state] - order[b.state] || a.display_name.localeCompare(b.display_name, "es"),
  );
  const paying = active.filter((b) => b.state !== "sin_plan");
  const late = active.filter((b) => b.state === "vencida");
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
        <Stat label="Cobrado hasta hoy" value={money(list.reduce((n, b) => n + b.total_paid, 0))} />
      </div>
      {rows.length === 0 ? (
        <Empty title="Aún no hay negocios activos" />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {rows.map((b) => (
            <Row key={b.tenant_id} b={b} onPay={() => onPay(b)} />
          ))}
        </ul>
      )}
    </>
  );
}

function Row({ b, onPay }: { b: BillingRow; onPay: () => void }) {
  const [text, tone] = billingState[b.state];
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
      <a
        href={businessHref(b.tenant_id, "plataforma")}
        className="grid min-w-0 flex-1 basis-60 hover:underline"
      >
        <strong className="truncate text-lg">{b.display_name}</strong>
        <span className="text-muted">
          {b.state === "sin_plan"
            ? "Sin plan acordado"
            : b.paid_until
              ? `${b.state === "vencida" ? "Venció" : "Pagado hasta"} el ${longDay(b.paid_until)}`
              : "Aún no paga"}
        </span>
      </a>
      {b.state !== "sin_plan" && (
        <span className="tabular-nums">{money(b.monthly_price)} al mes</span>
      )}
      <Badge tone={tone}>{text}</Badge>
      {b.state !== "sin_plan" && (
        <Button
          size="sm"
          variant={b.state === "al_dia" ? "secondary" : "primary"}
          aria-label={`Anotar un pago de ${b.display_name}`}
          onClick={onPay}
        >
          Anotar pago
        </Button>
      )}
    </li>
  );
}

function Pay({
  ctx,
  tenant,
  onDone,
}: {
  ctx: AdminContext;
  tenant: string;
  onDone: () => Promise<void>;
}) {
  const params = { tenant };
  const billing = useAsync(
    () => ctx.client(tenant).get("/api/tenants/{tenant}/billing", { params }),
    [ctx, tenant],
  );
  if (billing.error) return <LoadError error={billing.error} retry={billing.reload} />;
  if (!billing.data) return <Skeleton className="h-80" />;
  return (
    <PaymentForm
      billing={billing.data}
      onSave={async (body) => {
        await ctx.client(tenant).post("/api/tenants/{tenant}/billing/payments", body, { params });
        await onDone();
      }}
    />
  );
}

type Period = "month" | "last" | "year" | "custom";
/** Del primer al último día, los dos incluidos. */
function range(period: Exclude<Period, "custom">): [string, string] {
  const today = isoDay();
  const first = `${today.slice(0, 7)}-01`;
  if (period === "month") return [first, today];
  if (period === "year") return [`${today.slice(0, 4)}-01-01`, today];
  const before = addMonths(first, -1);
  return [before, new Date(Date.parse(first) - 864e5).toISOString().slice(0, 10)];
}

/** Cada cobro, con el mes que paga y el día en que se cobró. */
function Log({ ctx, businesses }: { ctx: AdminContext; businesses: BillingRow[] }) {
  const [period, setPeriod] = useState<Period>("month");
  const [custom, setCustom] = useState(() => range("month"));
  const [business, setBusiness] = useState("");
  const [method, setMethod] = useState<SubscriptionMethod | "">("");
  const [concept, setConcept] = useState<PaymentConcept | "">("");
  const [from, to] = period === "custom" ? custom : range(period);
  const valid = !!from && !!to && from <= to;
  const list = useAsync(
    () =>
      valid
        ? ctx.client().get("/api/billing/payments", { query: { from, to } })
        : Promise.resolve([]),
    [ctx, from, to],
    true,
  );
  const rows = (list.data ?? []).filter(
    (p) =>
      (!business || p.tenant_id === business) &&
      (!method || p.method === method) &&
      (!concept || p.concept === concept),
  );
  const kept = rows.filter((p) => !p.voided_at);
  const total = kept.reduce((n, p) => n + p.amount, 0);
  const excel = () =>
    downloadCsv(`cobros-${from}-a-${to}`, [
      [
        "Negocio",
        "Qué paga",
        "Día del cobro",
        "Valor",
        "Forma de pago",
        "Referencia",
        "Anotado",
        "Quién",
        "Estado",
      ],
      ...rows.map((p) => [
        p.display_name,
        paidFor(p),
        isoDay(new Date(p.paid_at)),
        p.amount,
        methods[p.method],
        p.reference,
        csvDate(p.recorded_at),
        p.actor,
        p.voided_at ? "Anulado" : "Cobrado",
      ]),
    ]);
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label="Cobrado en"
          value={period}
          onChange={(e) => {
            const next = e.target.value as Period;
            if (next === "custom") setCustom([from, to]);
            setPeriod(next);
          }}
        >
          <option value="month">Este mes</option>
          <option value="last">El mes pasado</option>
          <option value="year">Este año</option>
          <option value="custom">Entre dos fechas</option>
        </SelectField>
        <SelectField label="Negocio" value={business} onChange={(e) => setBusiness(e.target.value)}>
          <option value="">Todos</option>
          {businesses.map((b) => (
            <option key={b.tenant_id} value={b.tenant_id}>
              {b.display_name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Forma de pago"
          value={method}
          onChange={(e) => setMethod(e.target.value as SubscriptionMethod | "")}
        >
          <option value="">Todas</option>
          {Object.entries(methods).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Qué paga"
          value={concept}
          onChange={(e) => setConcept(e.target.value as PaymentConcept | "")}
        >
          <option value="">Todo</option>
          <option value="month">Mensualidad</option>
          <option value="setup">Apertura</option>
        </SelectField>
        {period === "custom" && (
          <>
            <TextField
              label="Desde"
              type="date"
              value={from}
              onChange={(e) => setCustom([e.target.value, to])}
            />
            <TextField
              label="Hasta"
              type="date"
              value={to}
              onChange={(e) => setCustom([from, e.target.value])}
            />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg">
          <strong className="text-2xl tabular-nums">{money(total)}</strong> en{" "}
          {kept.length === 1 ? "1 cobro" : `${kept.length} cobros`}
        </p>
        <Button safe variant="secondary" disabled={rows.length === 0} onClick={excel}>
          <FileSpreadsheet aria-hidden="true" className="size-5" /> Descargar para Excel
        </Button>
      </div>
      {list.error ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : rows.length === 0 ? (
        <Empty title="No hay cobros con esos filtros" />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {rows.map((p) => (
            <LogRow key={p.payment_id} p={p} />
          ))}
        </ul>
      )}
    </>
  );
}

function LogRow({ p }: { p: NetworkPayment }) {
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3">
      <a
        href={businessHref(p.tenant_id, "plataforma")}
        className="grid min-w-0 flex-1 basis-60 hover:underline"
      >
        <strong className="truncate text-lg">{p.display_name}</strong>
        <span className="first-letter:uppercase">{paidFor(p)}</span>
      </a>
      <span className="basis-64 text-muted">
        Cobrado el {longDay(p.paid_at)}
        <span className="block text-sm">
          {methods[p.method]}
          {p.reference && `, ref. ${p.reference}`}
        </span>
      </span>
      {p.voided_at && <Badge>Anulado</Badge>}
      <strong className={p.voided_at ? "tabular-nums text-muted line-through" : "tabular-nums"}>
        {money(p.amount)}
      </strong>
    </li>
  );
}
