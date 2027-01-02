import { money, type ApiClient, type Order, type SharedTable } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  cx,
  LoadError,
  Notice,
  Skeleton,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { longDate, orderProgress, time } from "@localidad/site-kit";
import { BellRing, Check, CookingPot, ReceiptText, Send, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const steps: { label: string; icon: LucideIcon }[] = [
  { label: "Enviado", icon: Send },
  { label: "En cocina", icon: CookingPot },
  { label: "Listo", icon: Check },
];

export function OrderCard({
  order: o,
  client,
  table,
  onChange,
  children,
}: {
  order: Order;
  client: ApiClient;
  /** Lo que lleva su mesa, si está sentado en una. */
  table?: SharedTable;
  onChange: () => Promise<void>;
  /** Al pie de un pedido cerrado. */
  children?: ReactNode;
}) {
  const p = orderProgress(o);
  const { busy, error, run } = useAction();
  const items = (
    <ul className={cx(!p.active && "text-muted")}>
      {o.items.map((it) => (
        <li key={it.item_id} className="flex justify-between gap-3">
          <span>
            {it.quantity} × {it.name}
            {it.options.length > 0 && (
              <span className="text-muted"> ({it.options.map((x) => x.choice).join(", ")})</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );

  if (!p.active)
    return (
      <article className="grid gap-2 rounded-card border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold first-letter:uppercase">
            {longDate(o.created_at)}
            {o.location_name && `, ${o.location_name}`}
          </p>
          <Badge tone={p.tone}>{p.title}</Badge>
        </div>
        {o.cancel_reason && <p className="font-semibold">Motivo: {o.cancel_reason}</p>}
        {items}
        {o.discount > 0 && (
          <p className="text-muted">
            Descuento de {money(o.discount, o.currency)}: {o.discount_reason}
          </p>
        )}
        <p className="font-bold tabular-nums">{money(o.total, o.currency)}</p>
        {children}
      </article>
    );

  return (
    <article className="isolate grid gap-5 rounded-card bg-surface p-5 shadow-float">
      <div aria-live="polite">
        <p className="text-muted">
          Pedido {o.order_number}
          {o.table_label && `, ${o.table_label}`}
          {o.location_name && `, ${o.location_name}`}
        </p>
        <h3 className="text-3xl font-bold leading-tight">{p.title}</h3>
        {p.help && <p className="mt-1 text-lg">{p.help}</p>}
        {o.scheduled_for && (
          <p className="mt-1 text-lg">
            Para tu reserva del {longDate(o.scheduled_for)}, {time(o.scheduled_for)}.
          </p>
        )}
      </div>
      <ol className="grid grid-cols-3">
        {steps.map(({ label, icon: Icon }, i) => {
          const done = p.step > i;
          return (
            <li
              key={label}
              aria-current={p.step === i + 1 ? "step" : undefined}
              className="relative grid justify-items-center gap-1.5 text-center"
            >
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1/2 top-6 h-1 w-full -translate-y-1/2 bg-line"
                >
                  <span
                    className="block h-full origin-left bg-primary transition-transform duration-700 ease-ui"
                    style={{ transform: `scaleX(${done ? 1 : 0})` }}
                  />
                </span>
              )}
              <span
                className={cx(
                  "relative z-10 grid size-12 place-items-center rounded-full transition-colors duration-500",
                  done
                    ? "bg-primary text-on-primary"
                    : "border-2 border-line bg-surface text-muted",
                )}
              >
                <Icon aria-hidden="true" className="size-6" />
              </span>
              <span className={cx("font-semibold", !done && "text-muted")}>
                {i === 2 && p.step === 3 && o.kitchen_status === "delivered" ? "Entregado" : label}
              </span>
            </li>
          );
        })}
      </ol>
      {o.status === "payment" && <PaymentQr order={o} client={client} />}
      {o.mode === "dine_in" && o.table_label && o.status !== "paid" && !o.scheduled_for && (
        <CallStaff order={o} client={client} table={table} onChange={onChange} />
      )}
      <div className="border-t border-line pt-4">
        {items}
        {o.discount > 0 && (
          <p className="mt-2 flex justify-between gap-3">
            <span className="min-w-0">Descuento: {o.discount_reason}</span>
            <span className="shrink-0 tabular-nums">−{money(o.discount, o.currency)}</span>
          </p>
        )}
        {o.coupon && o.discount === 0 && (
          <p className="mt-2 text-muted">Tu cupón {o.coupon} se descuenta al cobrar.</p>
        )}
        <p className="mt-2 flex justify-between text-lg font-bold">
          <span>Total</span>
          <span className="tabular-nums">{money(o.total, o.currency)}</span>
        </p>
        <p className="mt-1 text-sm text-muted">Enviado a las {time(o.created_at)}</p>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {o.status === "pending" && (
        <Button
          variant="secondary"
          busy={busy}
          onClick={() =>
            void run(async () => {
              await client.post("/api/orders/mine/{id}/cancel", undefined, {
                params: { id: o.order_id },
              });
              await onChange();
            })
          }
        >
          Cancelar pedido
        </Button>
      )}
    </article>
  );
}

/** Desde la mesa, sin levantar la mano. Quien atiende lo ve y lo oye al instante. */
function CallStaff({
  order: o,
  client,
  table,
  onChange,
}: {
  order: Order;
  client: ApiClient;
  table?: SharedTable;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [choosing, setChoosing] = useState(false);
  const call = (kind: "waiter" | "bill", bill_mode?: "together" | "each") =>
    void run(async () => {
      await client.post(
        "/api/orders/mine/{id}/call",
        { kind, bill_mode },
        { params: { id: o.order_id } },
      );
      setChoosing(false);
      await onChange();
    });
  // Solo si hay más de una persona hay algo que decidir.
  const others = (table?.people.length ?? 0) > 1;
  const due = (mine: boolean) =>
    (table?.people ?? []).reduce((n, p) => n + (p.mine || !mine ? p.due : 0), 0);
  if (choosing)
    return (
      <div className="grid gap-2.5">
        <p className="text-lg font-bold">¿Cómo van a pagar?</p>
        <Button busy={busy} className="justify-between" onClick={() => call("bill", "each")}>
          <span>Cada quien lo suyo</span>
          <span className="tabular-nums">{money(due(true), o.currency)}</span>
        </Button>
        <Button
          variant="secondary"
          busy={busy}
          className="justify-between"
          onClick={() => call("bill", "together")}
        >
          <span>Una sola cuenta</span>
          <span className="tabular-nums">{money(due(false), o.currency)}</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setChoosing(false)}>
          Todavía no
        </Button>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    );
  return (
    <div className="grid gap-2" aria-live="polite">
      {o.call && (
        <p className="rounded-control bg-primary px-4 py-3 text-center text-lg font-semibold text-on-primary">
          {o.call === "bill"
            ? o.bill_mode === "together"
              ? "Pediste una sola cuenta."
              : o.bill_mode === "each"
                ? "Pediste tu cuenta aparte."
                : "Pediste la cuenta."
            : "Llamaste al mesero."}{" "}
          Ya van a {o.table_label}.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        {o.call !== "waiter" && (
          <Button
            variant="secondary"
            busy={busy}
            className={o.call ? "col-span-2" : "px-2"}
            onClick={() => call("waiter")}
          >
            <BellRing aria-hidden="true" className="size-5 shrink-0" /> Llamar al mesero
          </Button>
        )}
        {o.call !== "bill" && (
          <Button
            variant="secondary"
            busy={busy}
            className={o.call ? "col-span-2" : "px-2"}
            onClick={() => (others ? setChoosing(true) : call("bill"))}
          >
            <ReceiptText aria-hidden="true" className="size-5 shrink-0" /> Pedir la cuenta
          </Button>
        )}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

function PaymentQr({ order, client }: { order: Order; client: ApiClient }) {
  const [url, setUrl] = useState<string>();
  const qr = useAsync(
    () => client.getBlob("/api/orders/mine/{id}/payment-qr", { params: { id: order.order_id } }),
    [client, order.order_id],
  );
  useEffect(() => {
    if (!qr.data) return;
    const u = URL.createObjectURL(qr.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [qr.data]);
  if (qr.error) return <LoadError error={qr.error} retry={qr.reload} />;
  return (
    <div className="grid justify-items-center gap-2 rounded-control bg-white p-4 text-black">
      {url ? (
        <img src={url} alt="QR de cobro del negocio" className="w-full max-w-72" />
      ) : (
        <Skeleton className="size-60" />
      )}
      <p className="text-2xl font-bold tabular-nums">{money(order.total, order.currency)}</p>
      <p className="max-w-xs text-center">
        Guárdalo y ábrelo con la app de tu banco. Avisa en el local cuando termines.
      </p>
      <a
        className="inline-flex min-h-12 items-center font-bold underline"
        href={url}
        download={`pago-pedido-${order.order_number}.png`}
      >
        Guardar el QR
      </a>
    </div>
  );
}
