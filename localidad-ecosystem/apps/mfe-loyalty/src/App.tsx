import { money, type ApiClient, type Order, type OrderStatus } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  cx,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  Stepper,
  TextArea,
  useAction,
  useAsync,
  type Tone,
} from "@localidad/design-system";
import { MotionProvider, Reveal } from "@localidad/motion-kit";
import { useClient, useLive, useSession, type MfeProps } from "@localidad/site-kit";
import { useEffect, useState } from "react";
import "./styles.css";

const statusText: Record<OrderStatus, [string, Tone, string]> = {
  pending: ["Enviado", "warn", "El negocio debe confirmar tu pedido."],
  confirmed: [
    "Confirmado",
    "good",
    "Acércate al local. El negocio activará el QR para que pagues ahí.",
  ],
  payment: [
    "Listo para pagar",
    "primary",
    "Escanea el QR con la app de tu banco y avisa en el local cuando termines.",
  ],
  paid: ["Pagado", "good", "El negocio recibió tu pago. Gracias."],
  cancelled: ["Cancelado", "neutral", ""],
};

export default function App({ session }: MfeProps) {
  const { customer, cart } = useSession(session);
  const client = useClient(session, "mfe-loyalty");
  const orders = useAsync(
    () => (customer ? client.get("/api/orders/mine") : Promise.resolve([])),
    [client, customer?.access_token],
  );
  const [notes, setNotes] = useState("");
  const { busy, error, run } = useAction();
  useLive(
    client,
    "/api/orders/stream",
    () => void orders.reload(),
    customer?.access_token ?? false,
  );

  const total = cart.reduce((n, l) => n + l.price * l.quantity, 0);
  const send = async () => {
    if (!(await session.requireCustomer("Entra para enviar tu pedido."))) return;
    await run(async () => {
      await client.post("/api/orders", {
        notes: notes.trim(),
        items: session.cart.map(({ product_id, quantity }) => ({ product_id, quantity })),
      });
      session.clearCart();
      setNotes("");
      await orders.reload();
    });
  };

  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-6">
        {cart.length === 0 ? (
          !orders.data?.length && (
            <Empty title="Tu pedido está vacío">
              Agrega platos desde la carta y págalos en el local.
            </Empty>
          )
        ) : (
          <Card className="grid grid-cols-1 gap-4">
            <ul className="grid divide-y divide-line">
              {cart.map((l) => (
                <li
                  key={l.product_id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-bold">{l.name}</p>
                    <p className="text-muted tabular-nums">
                      {money(l.price * l.quantity, l.currency)}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <Stepper
                      label={`Cantidad de ${l.name}`}
                      value={l.quantity}
                      min={0}
                      max={99}
                      onChange={(n) => session.setQuantity(l, n)}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <TextArea
              label="Notas para el negocio (opcional)"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <p className="flex justify-between text-xl font-bold">
              <span>Total</span>
              <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
            </p>
            {error && <Notice tone="bad">{error}</Notice>}
            <Button busy={busy} onClick={() => void send()}>
              Enviar pedido
            </Button>
            <p className="text-center text-muted">Pagas en el local, con QR.</p>
          </Card>
        )}

        {customer && orders.error && !orders.data && (
          <LoadError error={orders.error} retry={orders.reload} />
        )}
        {customer && !!orders.data?.length && (
          <div>
            <h3 className="mb-3 text-xl font-bold">Mis pedidos</h3>
            <ul className="grid gap-3">
              {orders.data.map((o, i) => (
                <li key={o.order_id}>
                  <Reveal index={i}>
                    <OrderCard order={o} client={client} onChange={orders.reload} />
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </MotionProvider>
  );
}

function OrderCard({
  order,
  client,
  onChange,
}: {
  order: Order;
  client: ApiClient;
  onChange: () => Promise<void>;
}) {
  const [text, tone, help] = statusText[order.status];
  const { busy, error, run } = useAction();
  return (
    <Card className={cx("grid gap-3", order.status === "payment" && "border-2 border-primary")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-bold">Pedido {order.order_number}</p>
        <Badge tone={tone}>{text}</Badge>
      </div>
      {help && <p aria-live="polite">{help}</p>}
      {order.status === "payment" && <PaymentQr order={order} client={client} />}
      <ul className="text-muted">
        {order.items.map((it) => (
          <li key={it.product_id}>
            {it.quantity} × {it.name}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3">
        <p className="text-lg font-bold tabular-nums">{money(order.total, order.currency)}</p>
        {order.status === "pending" && (
          <Button
            variant="secondary"
            size="sm"
            busy={busy}
            onClick={() =>
              void run(async () => {
                await client.post("/api/orders/mine/{id}/cancel", undefined, {
                  params: { id: order.order_id },
                });
                await onChange();
              })
            }
          >
            Cancelar
          </Button>
        )}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
    </Card>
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
    <div className="grid justify-items-center gap-2 rounded-card bg-white p-4 text-black">
      {url ? (
        <img src={url} alt="QR de cobro del negocio" className="w-full max-w-72" />
      ) : (
        <Skeleton className="size-60" />
      )}
      <p className="text-2xl font-bold tabular-nums">{money(order.total, order.currency)}</p>
      <a
        className="font-semibold underline"
        href={url}
        download={`pago-pedido-${order.order_number}.png`}
      >
        Guardar QR
      </a>
    </div>
  );
}
