import {
  ApiError,
  money,
  whatsappUrl,
  type ApiClient,
  type KitchenStatus,
  type Order,
  type OrderSettings,
  type OrderStatus,
  type PaymentMethod,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Switch,
  Tabs,
  TextField,
  toast,
  useAction,
  useAsync,
  useReadOnly,
} from "@localidad/design-system";
import { Banknote, CreditCard, MessageCircle, Plus, QrCode, Settings2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { longDate, time } from "@localidad/site-kit";
import { NewOrder } from "../NewOrder";
import { PlaceFilter, usePlaceFilter } from "../places";
import { dateTime, Panel, Title } from "../shared";

/** Un pedido termina cuando se pagó y se entregó, o se canceló. */
const isOpen = (o: Order) =>
  o.status !== "cancelled" && !(o.status === "paid" && o.kitchen_status === "delivered");

const columns: { title: string; empty: string; has: (o: Order) => boolean }[] = [
  {
    title: "Nuevos",
    empty: "Los pedidos nuevos aparecen aquí al instante.",
    has: (o) => o.status === "pending",
  },
  {
    title: "En la cocina",
    empty: "Nada en preparación.",
    has: (o) =>
      o.status !== "pending" && (o.kitchen_status === "queued" || o.kitchen_status === "preparing"),
  },
  {
    title: "Entregar y cobrar",
    empty: "Nada pendiente.",
    has: (o) =>
      o.status !== "pending" && (o.kitchen_status === "ready" || o.kitchen_status === "delivered"),
  },
];

export function Orders({ client, tenant, orders, ctx }: LiveProps) {
  const qr = useAsync(async () => {
    try {
      return await client.getBlob("/api/orders/payment-qr");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }, [client]);
  const [tab, setTab] = useState<"open" | "done">("open");
  const filter = usePlaceFilter(tenant);
  const readOnly = useReadOnly();
  const [open, setOpen] = useState<"new" | "settings">();
  const manager = ctx.user.role !== "tenant_staff";

  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const here = orders.data.filter(filter.shows);
  const current = here.filter(isOpen);
  const done = here.filter((o) => !isOpen(o));
  const dispatch = ctx.user.job === "despacho";
  const card = (o: Order) => (
    <OrderCard
      key={o.order_id}
      order={o}
      client={client}
      business={tenant.display_name}
      hasQr={!!qr.data}
      cooks={dispatch}
      onChange={orders.reload}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <>
            {manager && (
              <Button safe variant="secondary" onClick={() => setOpen("settings")}>
                <Settings2 aria-hidden="true" className="size-5" /> Cobro y opciones
              </Button>
            )}
            <Button onClick={() => setOpen("new")}>
              <Plus aria-hidden="true" className="size-5" /> Tomar pedido
            </Button>
          </>
        }
      >
        Pedidos
      </Title>
      {qr.data === null && manager && !readOnly && (
        <Notice tone="warn">
          Falta tu QR de cobro. Mientras tanto puedes cobrar en efectivo o tarjeta.{" "}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setOpen("settings")}
          >
            Subir QR
          </button>
        </Notice>
      )}
      <PlaceFilter filter={filter} />
      <Tabs
        label="Pedidos"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "open", label: "En curso", count: current.length },
          { key: "done", label: "Terminados" },
        ]}
      />
      {tab === "open" ? (
        <div className="grid items-start gap-6 lg:grid-cols-3 lg:gap-4">
          {columns.map((c) => {
            const list = current
              .filter(c.has)
              .sort((a, b) => a.created_at.localeCompare(b.created_at));
            return (
              <section key={c.title} aria-label={c.title} className="grid min-w-0 gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  {c.title}
                  {list.length > 0 && <Badge tone="primary">{list.length}</Badge>}
                </h2>
                {list.length === 0 ? (
                  <p className="rounded-card border border-dashed border-line px-4 py-5 text-muted">
                    {c.empty}
                  </p>
                ) : (
                  list.map(card)
                )}
              </section>
            );
          })}
        </div>
      ) : done.length === 0 ? (
        <Empty title="Aún no hay pedidos terminados" />
      ) : (
        <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">{done.map(card)}</div>
      )}
      <Sheet open={open === "new"} title="Tomar un pedido" onClose={() => setOpen(undefined)} wide>
        {open === "new" && (
          <NewOrder
            client={client}
            places={filter.places}
            place={filter.current}
            onDone={async (n) => {
              setOpen(undefined);
              toast(`Pedido ${n} en la cocina`);
              await orders.reload();
            }}
          />
        )}
      </Sheet>
      <Sheet open={open === "settings"} title="Cobro y opciones" onClose={() => setOpen(undefined)}>
        {open === "settings" && (
          <div className="grid gap-5">
            <Settings client={client} />
            <PaymentQr client={client} current={qr.data ?? null} onChange={qr.reload} />
          </div>
        )}
      </Sheet>
    </div>
  );
}

const kitchenText = {
  queued: "En espera",
  preparing: "Preparando",
  ready: "Listo",
  delivered: "Entregado",
};
export const methods: Record<string, string> = {
  qr: "con QR",
  cash: "en efectivo",
  card: "con tarjeta",
};

function OrderCard({
  order: o,
  client,
  business,
  hasQr,
  cooks,
  onChange,
}: {
  order: Order;
  client: ApiClient;
  business: string;
  hasQr: boolean;
  /** Quien despacha también marca los pasos de la cocina desde el pedido. */
  cooks: boolean;
  onChange: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [charging, setCharging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const params = { id: o.order_id };
  const move = (status: OrderStatus, payment_method?: PaymentMethod) =>
    void run(async () => {
      await client.put("/api/orders/{id}/status", { status, payment_method }, { params });
      setCharging(false);
      setCancelling(false);
      await onChange();
    });
  const cook = (kitchen_status: KitchenStatus) =>
    void run(async () => {
      await client.put("/api/orders/{id}/kitchen", { kitchen_status }, { params });
      await onChange();
    });
  const paid = o.status === "paid";
  const open = isOpen(o);
  return (
    <article className="grid gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xl font-bold leading-tight">
            {o.order_number}. {o.customer_name}
          </h3>
          <p className="text-muted">
            {o.mode === "dine_in" ? (o.table_label ?? "Se sirve aquí") : "Pasa a retirar"},{" "}
            {dateTime(o.created_at)}
          </p>
          {o.location_name && <p className="font-semibold">{o.location_name}</p>}
          {o.scheduled_for && (
            <p className="font-semibold text-primary">
              Para su reserva del {longDate(o.scheduled_for)}, {time(o.scheduled_for)}
            </p>
          )}
        </div>
        {o.customer_phone && (
          <a
            className={buttonClass("secondary", "sm", "shrink-0 px-3")}
            target="_blank"
            rel="noreferrer"
            aria-label={`Escribir a ${o.customer_name} por WhatsApp`}
            href={whatsappUrl(
              o.customer_phone,
              `Hola ${o.customer_name}, te escribimos de ${business} por tu pedido ${o.order_number}.`,
            )}
          >
            <MessageCircle aria-hidden="true" className="size-5" />
          </a>
        )}
      </div>
      {o.status !== "pending" && (
        <p className="flex flex-wrap gap-1.5">
          {o.status === "cancelled" ? (
            <Badge>Cancelado</Badge>
          ) : (
            <>
              <Badge tone={o.kitchen_status === "ready" ? "good" : "neutral"}>
                {kitchenText[o.kitchen_status]}
              </Badge>
              <Badge tone={paid ? "good" : "warn"}>
                {paid ? `Pagado ${methods[o.payment_method ?? ""] ?? ""}` : "Por cobrar"}
              </Badge>
            </>
          )}
        </p>
      )}
      <Items order={o} />
      {o.notes && (
        <p className="rounded-control bg-amber-100 px-3 py-2 text-amber-950">{o.notes}</p>
      )}
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{money(o.total, o.currency)}</span>
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      {o.status === "payment" && (
        <Notice>El cliente ve tu QR. Revisa en tu banco que llegó antes de marcarlo pagado.</Notice>
      )}
      {open && (
        <div className="grid gap-2">
          {o.status === "pending" && (
            <Button busy={busy} onClick={() => move("confirmed")}>
              Confirmar y enviar a cocina
            </Button>
          )}
          {cooks && o.status !== "pending" && o.kitchen_status === "queued" && (
            <Button busy={busy} onClick={() => cook("preparing")}>
              Empezar a preparar
            </Button>
          )}
          {cooks && o.kitchen_status === "preparing" && (
            <Button busy={busy} onClick={() => cook("ready")}>
              Está listo
            </Button>
          )}
          {o.kitchen_status === "ready" && (
            <Button busy={busy} onClick={() => cook("delivered")}>
              Entregado
            </Button>
          )}
          {o.status === "payment" && (
            <div className="grid grid-cols-2 gap-2">
              <Button busy={busy} onClick={() => move("paid")}>
                Ya pagó
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => move("confirmed")}>
                Quitar QR
              </Button>
            </div>
          )}
          {o.status === "confirmed" &&
            (charging ? (
              <div className="grid gap-2 rounded-control bg-ink/5 p-3">
                <p className="font-semibold">¿Cómo paga?</p>
                <div className="grid grid-cols-3 gap-2">
                  <PayButton
                    icon={<QrCode aria-hidden="true" className="size-6" />}
                    label="QR"
                    disabled={busy || !hasQr}
                    onClick={() => move("payment")}
                  />
                  <PayButton
                    icon={<Banknote aria-hidden="true" className="size-6" />}
                    label="Efectivo"
                    disabled={busy}
                    onClick={() => move("paid", "cash")}
                  />
                  <PayButton
                    icon={<CreditCard aria-hidden="true" className="size-6" />}
                    label="Tarjeta"
                    disabled={busy}
                    onClick={() => move("paid", "card")}
                  />
                </div>
                <p className="text-sm text-muted">
                  Efectivo y tarjeta lo marcan como pagado. El QR se muestra en su celular.
                </p>
              </div>
            ) : (
              <Button
                variant={o.kitchen_status === "delivered" ? "primary" : "secondary"}
                onClick={() => setCharging(true)}
              >
                Cobrar
              </Button>
            ))}
          {!paid &&
            (cancelling ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="danger" busy={busy} onClick={() => move("cancelled")}>
                  Sí, cancelar
                </Button>
                <Button variant="secondary" onClick={() => setCancelling(false)}>
                  Volver
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setCancelling(true)}>
                Cancelar pedido
              </Button>
            ))}
        </div>
      )}
    </article>
  );
}

function PayButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="grid min-h-18 content-center justify-items-center gap-1 rounded-control border border-line bg-surface font-semibold transition-transform duration-150 ease-ui active:scale-[0.96] disabled:opacity-45"
    >
      {icon}
      {label}
    </button>
  );
}

export function Items({ order: o, large }: { order: Order; large?: boolean }) {
  return (
    <ul className={large ? "grid gap-2 text-xl" : "grid gap-1"}>
      {o.items.map((i) => (
        <li key={i.item_id} className="flex gap-2.5">
          <strong className="shrink-0 tabular-nums">{i.quantity} ×</strong>
          <span className="min-w-0 flex-1">
            <span className={large ? "font-semibold" : ""}>{i.name}</span>
            {i.options.length > 0 && (
              <span className="block text-muted">{i.options.map((x) => x.choice).join(", ")}</span>
            )}
            {i.note && <span className="block font-semibold text-accent">{i.note}</span>}
          </span>
          {!large && (
            <span className="tabular-nums">{money(i.quantity * i.unit_price, o.currency)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Settings({ client }: { client: ApiClient }) {
  const loaded = useAsync(() => client.get("/api/orders/settings"), [client]);
  if (loaded.error && !loaded.data) return <LoadError error={loaded.error} retry={loaded.reload} />;
  if (!loaded.data) return <Skeleton className="h-40" />;
  return <SettingsForm client={client} value={loaded.data} />;
}

function SettingsForm({ client, value }: { client: ApiClient; value: OrderSettings }) {
  const [f, setF] = useState(value);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setF(await client.put("/api/orders/settings", f));
      toast("Opciones guardadas");
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-2">
      <Switch
        label="Servirse en el local"
        checked={f.dine_in}
        onChange={(dine_in) => setF({ ...f, dine_in })}
      />
      <Switch
        label="Pasar a retirar"
        checked={f.pickup}
        onChange={(pickup) => setF({ ...f, pickup })}
      />
      <TextField
        label="Minutos de preparación"
        hint="El cliente ve a qué hora estará listo."
        type="number"
        min={1}
        max={240}
        required
        value={f.prep_minutes || ""}
        onChange={(e) => setF({ ...f, prep_minutes: Number(e.target.value) })}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="mt-2 justify-self-start">
        Guardar opciones
      </Button>
    </form>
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
      toast("QR guardado");
      await onChange();
    });
  };
  return (
    <Panel
      title="QR de cobro"
      hint="El de tu banco o billetera. El cliente lo ve solo cuando le cobras."
    >
      {url && (
        <img
          src={url}
          alt="Tu QR de cobro"
          className="w-full max-w-56 rounded-control border border-line bg-white p-3"
        />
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
          <p className="text-sm text-muted">PNG o JPG, hasta 1 MB.</p>
        </>
      )}
    </Panel>
  );
}
