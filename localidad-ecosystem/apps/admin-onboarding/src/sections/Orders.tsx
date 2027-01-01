import {
  money,
  whatsappUrl,
  type ApiClient,
  type Area,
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
import { MessageCircle, Plus, Printer, Settings2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { longDate, plain, time, useDesktop } from "@localidad/site-kit";
import { does } from "@localidad/site-kit/admin";
import { ReadQr } from "../ReadCode";
import { ChargeSheet, FixPayment, paidText } from "../Charge";
import { draftId, saveDraft } from "../draft";
import { isOpen, owes } from "../floor";
import { InvoiceData, InvoiceForm } from "../InvoiceForm";
import { NewOrder } from "../NewOrder";
import { CancelOrder, EditOrder } from "../OrderActions";
import { PlaceFilter, PlaceTag, usePlaceFilter } from "../places";
import { printTicket, usePrinter } from "../print";
import { dateTime, Panel, Title } from "../shared";
import { goneFrom, StockAsk, StockButton, useSoldOut } from "../Stock";

type Column = "new" | "cooking" | "deliver";
const columns: {
  key: Column;
  title: string;
  /** Para la pestaña del celular. */
  short: string;
  empty: string;
  has: (o: Order) => boolean;
}[] = [
  {
    key: "new",
    short: "Nuevos",
    title: "Nuevos",
    empty: "Los pedidos nuevos aparecen aquí al instante.",
    has: (o) => o.status === "pending",
  },
  {
    key: "cooking",
    short: "En cocina",
    title: "En la cocina",
    empty: "Nada en preparación.",
    has: (o) =>
      o.status !== "pending" && (o.kitchen_status === "queued" || o.kitchen_status === "preparing"),
  },
  {
    key: "deliver",
    short: "Entregar",
    title: "Entregar y cobrar",
    empty: "Nada pendiente.",
    has: (o) =>
      o.status !== "pending" && (o.kitchen_status === "ready" || o.kitchen_status === "delivered"),
  },
];

export function Orders(props: LiveProps) {
  const { client, tenant, orders, ctx } = props;
  const qr = useQr(client);
  const soldOut = useSoldOut(client, true, orders.data);
  // Sin el módulo de reservas no hay mesas registradas: se escriben a mano.
  const areas = useAsync(
    () =>
      tenant.modules.includes("reservations")
        ? client.get("/api/reservations/areas").catch(() => [])
        : Promise.resolve([]),
    [client],
  );
  const desktop = useDesktop();
  const [tab, setTab] = useState<"open" | Column | "done">();
  const [search, setSearch] = useState("");
  const filter = usePlaceFilter(tenant, ctx.user);
  const readOnly = useReadOnly();
  const [open, setOpen] = useState<"new" | "settings">();
  const manager = ctx.user.role !== "tenant_staff";

  if (orders.error && !orders.data) return <LoadError error={orders.error} retry={orders.reload} />;
  if (!orders.data) return <Skeleton className="h-60" />;
  const here = orders.data.filter(filter.shows);
  const current = here.filter(isOpen);
  const done = here.filter((o) => !isOpen(o));
  // En el celular, tres listas seguidas serían doce pantallas: una pestaña por cada una. Se
  // abre en la que tiene algo que hacer.
  const start = columns.find((c) => c.key !== "cooking" && current.some(c.has))?.key ?? "cooking";
  const at = desktop ? (tab === "done" ? "done" : "open") : !tab || tab === "open" ? start : tab;
  const words = plain(search.trim());
  const found = words
    ? here
        .filter((o) =>
          plain(`${o.order_number} ${o.customer_name} ${o.table_label ?? ""}`).includes(words),
        )
        .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)))
    : undefined;
  const card = (o: Order) => (
    <OrderCard
      key={o.order_id}
      order={o}
      {...props}
      qr={qr.data ?? null}
      place={filter.nameOf(o)}
      gone={goneFrom(o, soldOut)}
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
            <ReadQr {...props} />
            <Button onClick={() => setOpen("new")}>
              <Plus aria-hidden="true" className="size-5" /> Tomar pedido
            </Button>
            <StockButton client={client} filter={filter} />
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
      <StockAsk client={client} filter={filter} />
      <TextField
        label="Buscar por nombre, número o mesa"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {!found && (
        <div className="max-lg:sticky max-lg:top-(--rl-top) max-lg:z-10 max-lg:-mx-4 max-lg:bg-background max-lg:px-4 max-lg:py-2">
          <Tabs
            label="Pedidos"
            value={at}
            onChange={setTab}
            tabs={[
              ...(desktop
                ? [{ key: "open" as const, label: "En curso", count: current.length }]
                : columns.map((c) => ({
                    key: c.key,
                    label: c.short,
                    count: current.filter(c.has).length,
                  }))),
              { key: "done", label: "Terminados" },
            ]}
          />
        </div>
      )}
      {found ? (
        found.length === 0 ? (
          <Empty title="No hay pedidos con ese nombre">
            Se buscan los que están en curso y los últimos terminados.
          </Empty>
        ) : (
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
            {found.slice(0, 12).map(card)}
          </div>
        )
      ) : at !== "done" ? (
        <div className="under-tabs grid grid-cols-1 items-start gap-6 lg:grid-cols-3 lg:gap-4">
          {(desktop ? columns : columns.filter((c) => c.key === at)).map((c) => {
            const list = current
              .filter(c.has)
              // Primero lo que ya se puede entregar.
              .sort(
                (a, b) =>
                  Number(b.kitchen_status === "ready") - Number(a.kitchen_status === "ready") ||
                  a.created_at.localeCompare(b.created_at),
              );
            return (
              <section key={c.title} aria-label={c.title} className="grid min-w-0 gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold max-lg:sr-only">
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
        <div className="under-tabs grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
          {done.map(card)}
        </div>
      )}
      <Sheet
        open={open === "new"}
        title="Tomar un pedido"
        leave="Este pedido todavía no se envió a la cocina. Si sales, se borra."
        onClose={() => {
          saveDraft(draftId(tenant.tenant_id, filter.current), null);
          setOpen(undefined);
        }}
        wide
      >
        {open === "new" && (
          <NewOrder
            tenant={tenant.tenant_id}
            client={client}
            places={filter.places}
            place={filter.current}
            mode={ctx.user.job === "despacho" ? "pickup" : undefined}
            areas={areas.data ?? []}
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

/** El QR de cobro. Sin subirlo todavía es null, y no es un error. */
export function useQr(client: ApiClient, enabled = true) {
  return useAsync(async () => {
    if (!enabled) return null;
    const image = await client.getBlob("/api/orders/payment-qr");
    return image.size > 0 ? image : null;
  }, [client, enabled]);
}

type Doing = "charge" | "cancel" | "edit" | "invoice" | "fix";
const panelTitle = (panel: Doing | undefined, n: number) =>
  ({
    charge: `Cobrar pedido ${n}`,
    cancel: `¿Por qué se cancela el ${n}?`,
    edit: `Corregir pedido ${n}`,
    invoice: "Datos para la factura",
    fix: `¿Cómo pagó el ${n}?`,
  })[panel ?? "charge"];

/** Un pedido con lo que le toca hacer ahora a quien atiende. */
export function OrderCard({
  order: o,
  client,
  tenant,
  ctx,
  orders,
  qr,
  place: at,
  gone,
  inTable,
}: Pick<LiveProps, "client" | "tenant" | "ctx" | "orders"> & {
  order: Order;
  qr: Blob | null;
  /** De qué local es, si se ven todos juntos. */
  place?: string;
  /** Lo que pide y ya se acabó. */
  gone?: string;
  areas?: Area[];
  /** Dentro de una mesa se cobra la mesa entera, y no hace falta repetir cuál es. */
  inTable?: boolean;
}) {
  const { busy, error, run } = useAction();
  const [panel, setPanel] = useState<Doing>();
  const [prints] = usePrinter();
  const params = { id: o.order_id };
  const onChange = orders.reload;
  /** Quien despacha también marca los pasos de la cocina desde el pedido. */
  const cooks = !!ctx.user.job && does(ctx.user, "despacho");
  const done = async () => {
    setPanel(undefined);
    await onChange();
  };
  const move = (status: OrderStatus, payment_method?: PaymentMethod) =>
    void run(async () => {
      await client.put("/api/orders/{id}/status", { status, payment_method }, { params });
      await onChange();
    });
  const cook = (kitchen_status: KitchenStatus) =>
    void run(async () => {
      await client
        .put("/api/orders/{id}/kitchen", { kitchen_status, from: o.kitchen_status }, { params })
        .finally(onChange);
    });
  const paid = o.status === "paid";
  const open = isOpen(o);
  const place = o.mode === "dine_in" ? (o.table_label ?? "Se sirve aquí") : "Pasa a retirar";
  return (
    <article className="grid gap-3 rounded-card border border-line bg-surface p-4">
      <div className="pin-head flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xl font-bold leading-tight">
            {o.order_number}. {o.customer_name}
          </h3>
          <p className="text-muted">
            {!inTable && `${place}, `}
            {dateTime(o.created_at)}
          </p>
          {!inTable && <PlaceTag name={at} className="mt-1.5" />}
          <Team order={o} />
          {o.scheduled_for && (
            <p className="font-semibold text-primary">
              Para su reserva del {longDate(o.scheduled_for)}, {time(o.scheduled_for)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {prints && (
            <Button
              safe
              variant="secondary"
              size="sm"
              className="px-3"
              aria-label={`Imprimir la comanda del pedido ${o.order_number}`}
              onClick={() => printTicket(o)}
            >
              <Printer aria-hidden="true" className="size-5" />
            </Button>
          )}
          {o.customer_phone && (
            <a
              className={buttonClass("secondary", "sm", "px-3")}
              target="_blank"
              rel="noreferrer"
              aria-label={`Escribir a ${o.customer_name} por WhatsApp`}
              href={whatsappUrl(
                o.customer_phone,
                `Hola ${o.customer_name}, te escribimos de ${tenant.display_name} por tu pedido ${o.order_number}.`,
              )}
            >
              <MessageCircle aria-hidden="true" className="size-5" />
            </a>
          )}
        </div>
      </div>
      {o.call && (
        <div className="flex items-center justify-between gap-2 rounded-control bg-accent px-3 py-2 text-white">
          <strong>{o.call === "bill" ? "Pide la cuenta" : "Llama al mesero"}</strong>
          <button
            type="button"
            disabled={busy}
            className="min-h-9 rounded-full bg-white px-4 text-sm font-semibold text-black"
            onClick={() =>
              void run(async () => {
                await client.put("/api/orders/{id}/attend", undefined, { params });
                await onChange();
              })
            }
          >
            Atendido
          </button>
        </div>
      )}
      {o.status !== "pending" && (
        <p className="flex flex-wrap gap-1.5">
          {o.status === "cancelled" ? (
            <Badge>Cancelado</Badge>
          ) : (
            <>
              <Badge tone={o.kitchen_status === "ready" ? "good" : "neutral"}>
                {kitchenText[o.kitchen_status]}
              </Badge>
              <Badge wrap tone={paid ? "good" : "warn"}>
                {paid ? `Pagado ${paidText(o)}` : "Por cobrar"}
              </Badge>
            </>
          )}
          {o.coupon && <Badge tone="primary">Cupón {o.coupon}</Badge>}
        </p>
      )}
      {o.cancel_reason && <p>Motivo: {o.cancel_reason}</p>}
      <Items order={o} />
      {gone && (
        <Notice tone="warn">
          Ya no hay {gone}. Avísale al cliente y quítalo en Corregir antes de confirmar.
        </Notice>
      )}
      {o.notes && (
        <p className="rounded-control bg-amber-100 px-3 py-2 text-amber-950">{o.notes}</p>
      )}
      {o.discount > 0 && (
        <p className="flex justify-between gap-3 text-muted">
          <span className="min-w-0">Descuento: {o.discount_reason}</span>
          <span className="shrink-0 tabular-nums">−{money(o.discount, o.currency)}</span>
        </p>
      )}
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{money(o.total, o.currency)}</span>
      </p>
      {o.invoice && <InvoiceData invoice={o.invoice} />}
      {error && <Notice tone="bad">{error}</Notice>}
      {o.status === "payment" && (
        <Notice>El cliente ve tu QR. Revisa en tu banco que llegó antes de marcarlo pagado.</Notice>
      )}
      {open && (
        <div className="grid gap-2 empty:hidden">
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
              Entregar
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
          {o.status === "confirmed" && !inTable && (
            <Button
              variant={o.kitchen_status === "delivered" ? "primary" : "secondary"}
              onClick={() => setPanel("charge")}
            >
              Cobrar
            </Button>
          )}
        </div>
      )}
      {o.status !== "cancelled" && (
        <div className="-mx-2 -mb-2 flex flex-wrap">
          {!o.invoice && (
            <Button
              variant="ghost"
              size="sm"
              className="px-2.5"
              onClick={() => setPanel("invoice")}
            >
              Factura
            </Button>
          )}
          {paid && does(ctx.user, "despacho") && (
            <Button variant="ghost" size="sm" className="px-2.5" onClick={() => setPanel("fix")}>
              Corregir pago
            </Button>
          )}
          {(o.status === "pending" || o.status === "confirmed") && (
            <Button variant="ghost" size="sm" className="px-2.5" onClick={() => setPanel("edit")}>
              Corregir
            </Button>
          )}
          {!paid && (
            <Button variant="ghost" size="sm" className="px-2.5" onClick={() => setPanel("cancel")}>
              Cancelar pedido
            </Button>
          )}
        </div>
      )}
      <ChargeSheet
        open={panel === "charge"}
        title={panelTitle("charge", o.order_number)}
        orders={owes(o) ? [o] : []}
        client={client}
        business={tenant.display_name}
        qr={qr}
        canDiscount={does(ctx.user, "despacho")}
        onChange={onChange}
        onClose={() => setPanel(undefined)}
      />
      <Sheet
        open={!!panel && panel !== "charge"}
        title={panelTitle(panel, o.order_number)}
        onClose={() => setPanel(undefined)}
      >
        {panel === "cancel" && <CancelOrder client={client} orders={[o]} onDone={done} />}
        {panel === "edit" && <EditOrder client={client} order={o} onDone={done} />}
        {panel === "fix" && <FixPayment client={client} order={o} onDone={done} />}
        {panel === "invoice" && <InvoiceForm client={client} order={o} onDone={done} />}
      </Sheet>
    </article>
  );
}

/** Con varias personas en el turno: quién lleva este pedido, para no hacerlo dos veces. */
function Team({ order: o }: { order: Order }) {
  const who = [
    o.served_by && `Lo tomó ${o.served_by}`,
    o.cooked_by &&
      `${o.kitchen_status === "preparing" ? "lo prepara" : "lo preparó"} ${o.cooked_by}`,
  ].filter(Boolean);
  if (who.length === 0) return null;
  return <p className="text-sm text-muted first-letter:uppercase">{who.join(", ")}</p>;
}

export function Items({ order: o, large }: { order: Order; large?: boolean }) {
  return (
    <ul className={large ? "grid gap-2.5 text-2xl leading-tight" : "grid gap-1"}>
      {o.items.map((i) => (
        <li key={i.item_id} className="flex gap-2.5">
          <strong className="shrink-0 tabular-nums">{i.quantity} ×</strong>
          <span className="min-w-0 flex-1">
            <span className={large ? "font-semibold" : ""}>{i.name}</span>
            {i.options.length > 0 && (
              <span className={large ? "block text-xl" : "block text-muted"}>
                {i.options.map((x) => x.choice).join(", ")}
              </span>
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
      <Switch
        label="Pedir en la mesa sin crear una cuenta"
        checked={f.guests}
        onChange={(guests) => setF({ ...f, guests })}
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
