import { money, type LoggedOrder, type LogStep } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Empty,
  LoadError,
  ReadOnly,
  Skeleton,
  Tabs,
  TextField,
  useAsync,
} from "@localidad/design-system";
import { ChevronDown, Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { LiveProps } from "../Business";
import { csvDate, downloadCsv } from "../csv";
import { InvoiceData } from "../InvoiceForm";
import { dateTime, isoDay, Title } from "../shared";
import { paidText } from "../Charge";
import { Items } from "./Orders";

const DAY = 86_400_000;
const PAGE = 50;
const MAX = 500;

const stepText: Record<LogStep["step"], string> = {
  pending: "Pedido recibido",
  confirmed: "Confirmado",
  payment: "QR de cobro mostrado",
  qr_hidden: "QR de cobro retirado",
  paid: "Cobrado",
  cancelled: "Cancelado",
  queued: "En espera de cocina",
  preparing: "En preparación",
  ready: "Listo",
  delivered: "Entregado",
  edited: "Corregido",
  discounted: "Descuento",
  moved: "Cambio de mesa",
  payment_fixed: "Se corrigió el pago",
  call_waiter: "Llamó al mesero",
  call_bill: "Pidió la cuenta",
  attended: "Llamado atendido",
};

/** Pedidos ya cerrados, con cada paso, su hora y quién lo dio. */
export function Logbook({ client, orders }: LiveProps) {
  const [result, setResult] = useState<"attended" | "cancelled">("attended");
  const [from, setFrom] = useState(() => isoDay(Date.now() - 6 * DAY));
  const [to, setTo] = useState(() => isoDay());
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => {
    const wait = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(wait);
  }, [text]);
  useEffect(() => setLimit(PAGE), [result, from, to, q]);

  const log = useAsync(
    () => client.get("/api/orders/log", { query: { from, to, result, q, limit: String(limit) } }),
    [client, from, to, result, q],
  );
  // Al ver más, o cuando un pedido cambia, lo que ya se ve se queda en pantalla.
  const { reload } = log;
  useEffect(() => void reload(), [reload, limit, orders.data]);

  return (
    <div className="grid grid-cols-1 gap-5">
      <div>
        <Title
          actions={
            <Button
              safe
              variant="secondary"
              disabled={!log.data?.length}
              onClick={() =>
                void client
                  .get("/api/orders/log", { query: { from, to, result, q, limit: String(MAX) } })
                  .then((all) => downloadCsv(`pedidos ${from} a ${to}`, rowsOf(all)))
              }
            >
              <Download aria-hidden="true" className="size-5" /> Excel
            </Button>
          }
        >
          Bitácora
        </Title>
        <p className="mt-1 text-muted">
          Los pedidos ya atendidos: cada paso, su hora y quién lo dio.
        </p>
      </div>
      <Tabs
        label="Resultado"
        value={result}
        onChange={setResult}
        tabs={[
          { key: "attended", label: "Atendidos" },
          { key: "cancelled", label: "Cancelados" },
        ]}
      />
      {/* Filtrar no cambia nada: también sirve con el negocio suspendido. */}
      <ReadOnly value={false}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[11rem_11rem_1fr]">
          <TextField
            label="Desde"
            type="date"
            required
            max={to}
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
          <TextField
            label="Hasta"
            type="date"
            required
            min={from}
            value={to}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
          <TextField
            label="Buscar"
            type="search"
            placeholder="Cliente o número de pedido"
            fieldClass="col-span-full md:col-span-1"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </ReadOnly>
      {log.error && !log.data ? (
        <LoadError error={log.error} retry={reload} />
      ) : !log.data ? (
        <Skeleton className="h-60" />
      ) : log.data.length === 0 ? (
        <Empty
          title={
            result === "attended"
              ? "No hay pedidos atendidos en esas fechas"
              : "No hay pedidos cancelados en esas fechas"
          }
        />
      ) : (
        <>
          <ul className="grid gap-3">
            {log.data.map((o) => (
              <Entry key={o.order_id} order={o} />
            ))}
          </ul>
          {log.data.length === limit && limit < MAX && (
            <Button
              safe
              variant="secondary"
              className="justify-self-center"
              onClick={() => setLimit(limit + PAGE)}
            >
              Ver más
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** Una fila por pedido, con lo que pide quien lleva la contabilidad. */
const rowsOf = (orders: LoggedOrder[]) => [
  [
    "Pedido",
    "Fecha",
    "Cliente",
    "Local",
    "Mesa",
    "Detalle",
    "Descuento",
    "Total",
    "Pago",
    "Cédula o RUC",
    "Razón social",
    "Correo",
    "Motivo de cancelación",
  ],
  ...orders.map((o) => [
    o.order_number,
    csvDate(o.paid_at ?? o.created_at),
    o.customer_name,
    o.location_name,
    o.mode === "dine_in" ? (o.table_label ?? "En el local") : "Para llevar",
    o.items.map((i) => `${i.quantity} × ${i.name}`).join(", "),
    o.discount,
    o.total,
    o.status === "cancelled" ? "Cancelado" : paidText(o),
    o.invoice?.id_number ?? "",
    o.invoice?.name ?? "",
    o.invoice?.email ?? "",
    o.cancel_reason,
  ]),
];

function Entry({ order: o }: { order: LoggedOrder }) {
  const last = o.steps.at(-1);
  return (
    <li>
      <details className="group rounded-card border border-line bg-surface">
        <summary className="grid cursor-pointer list-none gap-1 p-4 [&::-webkit-details-marker]:hidden">
          <span className="flex items-start gap-3 text-lg font-bold leading-tight">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {o.order_number}. {o.customer_name}
            </span>
            <span className="shrink-0 tabular-nums">{money(o.total, o.currency)}</span>
            <ChevronDown
              aria-hidden="true"
              className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
            />
          </span>
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted">
            <span>
              {dateTime(o.created_at)},{" "}
              {o.mode === "dine_in" ? (o.table_label ?? "en el local") : "para retirar"}
            </span>
            {o.status === "cancelled" ? (
              <Badge>Cancelado</Badge>
            ) : (
              <Badge wrap tone="good">
                Pagado {paidText(o)}
              </Badge>
            )}
          </span>
          {o.cancel_reason && <span>Motivo: {o.cancel_reason}</span>}
          {last?.actor && (
            <span className="text-sm text-muted [overflow-wrap:anywhere]">
              {stepText[last.step]} por {last.actor}
            </span>
          )}
        </summary>
        <div className="grid grid-cols-1 gap-5 border-t border-line p-4 md:grid-cols-2 md:gap-10">
          <section aria-label="Pasos">
            <h3 className="mb-2 font-bold">Pasos</h3>
            <ol className="grid gap-2.5 border-l-2 border-line pl-4">
              {o.steps.map((s, i) => (
                <li key={i}>
                  <span className="flex justify-between gap-3">
                    <span className="font-semibold">{stepText[s.step]}</span>
                    <time dateTime={s.at} className="shrink-0 tabular-nums text-muted">
                      {dateTime(s.at)}
                    </time>
                  </span>
                  {s.detail && <span className="block [overflow-wrap:anywhere]">{s.detail}</span>}
                  <span className="block text-sm text-muted [overflow-wrap:anywhere]">
                    {s.actor ?? "No se guardaba quién lo hizo"}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="Detalle">
            <h3 className="mb-2 font-bold">Detalle</h3>
            <Items order={o} />
            {o.notes && <p className="mt-2 text-muted">{o.notes}</p>}
            {o.discount > 0 && (
              <p className="mt-2 flex justify-between gap-3">
                <span>Descuento: {o.discount_reason}</span>
                <span className="tabular-nums">−{money(o.discount, o.currency)}</span>
              </p>
            )}
            {o.invoice && (
              <div className="mt-3">
                <InvoiceData invoice={o.invoice} />
              </div>
            )}
          </section>
        </div>
      </details>
    </li>
  );
}
