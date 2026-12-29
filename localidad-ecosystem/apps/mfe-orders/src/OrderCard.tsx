import { money, type ApiClient, type Order } from "@localidad/api-sdk";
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
import { Check, CookingPot, Send, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const steps: { label: string; icon: LucideIcon }[] = [
  { label: "Enviado", icon: Send },
  { label: "En cocina", icon: CookingPot },
  { label: "Listo", icon: Check },
];

export function OrderCard({
  order: o,
  client,
  onChange,
  children,
}: {
  order: Order;
  client: ApiClient;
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
        {items}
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
      <div className="border-t border-line pt-4">
        {items}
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
