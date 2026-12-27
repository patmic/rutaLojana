import {
  ApiError,
  money,
  whatsappUrl,
  type ApiClient,
  type Order,
  type OrderStatus,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  Tabs,
  useAction,
  useAsync,
  useReadOnly,
  type Tone,
} from "@localidad/design-system";
import { useLive } from "@localidad/site-kit";
import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { dateTime, type SectionProps } from "../shared";

const statusText: Record<OrderStatus, [string, Tone]> = {
  pending: ["Por confirmar", "warn"],
  confirmed: ["Confirmado", "good"],
  payment: ["Cobrando con QR", "primary"],
  paid: ["Pagado", "good"],
  cancelled: ["Cancelado", "neutral"],
};
const open = (o: Order) => o.status !== "paid" && o.status !== "cancelled";

export function Orders({ client, tenant }: SectionProps) {
  const orders = useAsync(() => client.get("/api/orders"), [client]);
  const qr = useAsync(async () => {
    try {
      return await client.getBlob("/api/orders/payment-qr");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }, [client]);
  const readOnly = useReadOnly();
  const [tab, setTab] = useState<"open" | "done" | "qr">("open");
  useLive(client, "/api/orders/stream", () => void orders.reload());

  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const visible = orders.data.filter((o) => open(o) === (tab === "open"));
  return (
    <div className="grid grid-cols-1 gap-4">
      <Tabs
        label="Pedidos"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "open", label: "En curso", count: orders.data.filter(open).length },
          { key: "done", label: "Terminados" },
          { key: "qr", label: "QR de cobro" },
        ]}
      />
      {qr.data === null && tab === "open" && !readOnly && (
        <Notice tone="warn">
          Falta tu QR de cobro. Súbelo para poder cobrar los pedidos.{" "}
          <button type="button" className="font-semibold underline" onClick={() => setTab("qr")}>
            Subir QR
          </button>
        </Notice>
      )}
      {tab === "qr" ? (
        <PaymentQr client={client} current={qr.data ?? null} onChange={qr.reload} />
      ) : visible.length === 0 ? (
        <Empty title={tab === "open" ? "No hay pedidos en curso" : "Aún no hay pedidos terminados"}>
          {tab === "open" && "Los nuevos aparecen aquí al instante."}
        </Empty>
      ) : (
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {visible.map((o) => (
            <li key={o.order_id}>
              <OrderCard
                order={o}
                client={client}
                business={tenant.display_name}
                hasQr={!!qr.data}
                onChange={orders.reload}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OrderCard({
  order,
  client,
  business,
  hasQr,
  onChange,
}: {
  order: Order;
  client: ApiClient;
  business: string;
  hasQr: boolean;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [text, tone] = statusText[order.status];
  const move = (status: OrderStatus) => () =>
    void run(async () => {
      await client.put("/api/orders/{id}/status", { status }, { params: { id: order.order_id } });
      await onChange();
    });
  return (
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Pedido {order.order_number}</h2>
        <Badge tone={tone}>{text}</Badge>
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{order.customer_name}</p>
          <p className="text-muted">{dateTime(order.created_at)}</p>
        </div>
        <a
          className={buttonClass("secondary", "md", "px-3")}
          target="_blank"
          rel="noreferrer"
          aria-label={`Escribir a ${order.customer_name} por WhatsApp`}
          href={whatsappUrl(
            order.customer_phone,
            `Hola ${order.customer_name}, te escribimos de ${business} por tu pedido ${order.order_number}.`,
          )}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </a>
      </div>
      <ul>
        {order.items.map((i) => (
          <li key={i.product_id} className="flex justify-between gap-3">
            <span>
              {i.quantity} × {i.name}
            </span>
            <span className="tabular-nums">{money(i.quantity * i.unit_price, order.currency)}</span>
          </li>
        ))}
      </ul>
      {order.notes && <p className="rounded-control bg-ink/5 px-3 py-2">{order.notes}</p>}
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{money(order.total, order.currency)}</span>
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      {open(order) && (
        <div className="flex flex-wrap gap-2">
          {order.status === "pending" && (
            <Button busy={busy} onClick={move("confirmed")}>
              Confirmar
            </Button>
          )}
          {order.status === "confirmed" && (
            <Button busy={busy} disabled={!hasQr} onClick={move("payment")}>
              Activar QR
            </Button>
          )}
          {order.status === "payment" && (
            <Button busy={busy} onClick={move("paid")}>
              Marcar pagado
            </Button>
          )}
          {order.status === "payment" && (
            <Button variant="secondary" disabled={busy} onClick={move("confirmed")}>
              Ocultar QR
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={move("cancelled")}>
            Cancelar pedido
          </Button>
        </div>
      )}
      {order.status === "payment" && (
        <p className="text-muted">Revisa en tu banco que el pago llegó antes de marcarlo.</p>
      )}
    </Card>
  );
}

function PaymentQr({
  client,
  current,
  onChange,
}: {
  client: ApiClient;
  current: Blob | null;
  onChange: () => Promise<void>;
}) {
  const readOnly = useReadOnly();
  const [url, setUrl] = useState<string>();
  const { busy, error, run, setError } = useAction();
  useEffect(() => {
    if (!current) return setUrl(undefined);
    const u = URL.createObjectURL(current);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [current]);
  const upload = (file?: File) => {
    if (!file) return;
    if (file.size > 1 << 20) return setError("La imagen pesa más de 1 MB.");
    void run(async () => {
      await client.upload("/api/orders/payment-qr", file);
      await onChange();
    });
  };
  return (
    <Card className="grid max-w-md gap-4">
      <p>
        Es el QR de tu banco o billetera. El cliente lo ve solo cuando activas el cobro de su
        pedido.
      </p>
      {url ? (
        <img
          src={url}
          alt="Tu QR de cobro"
          className="w-full max-w-72 rounded-control border border-line bg-white p-3"
        />
      ) : (
        <Empty title="Aún no has subido tu QR" />
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {!readOnly && (
        <>
          <label
            className={buttonClass(
              "primary",
              "md",
              "cursor-pointer justify-self-start has-focus-visible:outline-3",
            )}
          >
            {busy ? "Subiendo…" : current ? "Cambiar QR" : "Subir QR"}
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-muted">PNG o JPG, hasta 1 MB.</p>
        </>
      )}
    </Card>
  );
}
