import { money, type Order } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Notice,
  Say,
  Sheet,
  Skeleton,
  TextField,
  useAction,
  useAsync,
  useReadOnly,
} from "@localidad/design-system";
import { orderProgress, readCard, readQr, time } from "@localidad/site-kit";
import { does } from "@localidad/site-kit/admin";
import { useUndo } from "./undo";
import { CircleCheck, ScanQrCode } from "lucide-react";
import { useRef, useState } from "react";
import type { LiveProps } from "./Business";
import { CustomerCoupons, whyNot } from "./Coupons";
import { Scanner } from "./Scanner";
import { OrderCard, useQr } from "./sections/Orders";
import { ReservationRow } from "./sections/Reservations";
import { cut, isoDay, Panel, wasCut } from "./shared";

export const stamps = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Con el mismo QR: qué reservó, en qué mesa va y qué pidió. Desde aquí se lo atiende. */
function Visit({ customer, name, ...props }: LiveProps & { customer: string; name: string }) {
  const { client, tenant, ctx, orders: allOrders, reservations } = props;
  const undo = useUndo();
  const has = (m: string) => tenant.modules.includes(m);
  // Las reservas son de salón, recepción y gerencia; despacho ve solo los pedidos.
  const floor = has("reservations") && does(ctx.user, "salon", "recepcion");
  // Recepción ve qué pidió, pero entregar y cobrar es de salón y despacho.
  const serves = has("orders") && does(ctx.user, "salon", "despacho");
  const qr = useQr(client, serves);
  const visit = useAsync(async () => {
    const query = { customer };
    const [booked, areas, orders] = await Promise.all([
      floor ? client.get("/api/reservations", { query }) : [],
      has("reservations") ? client.get("/api/reservations/areas") : [],
      has("orders") ? client.get("/api/orders", { query }) : [],
    ]);
    return { booked, areas, orders };
  }, [client, customer, floor]);
  const reload = async () => {
    await Promise.all([visit.reload(), allOrders.reload()]);
  };
  // La cocina lo termina, o un compañero lo cobra, con esta hoja abierta.
  const live = visit.data?.orders.map(
    (o) => allOrders.data?.find((x) => x.order_id === o.order_id) ?? o,
  );
  if (visit.error && !visit.data)
    return (
      <Notice tone="warn">No pudimos ver sus reservas y pedidos. Lee el código otra vez.</Notice>
    );
  if (!visit.data || !live) return <Skeleton className="h-28" />;
  const { booked, areas } = visit.data;
  const found = [
    booked.length > 0 && count(booked.length, "reserva", "reservas"),
    live.length > 0 && count(live.length, "pedido", "pedidos"),
  ].filter(Boolean);
  return (
    <>
      {undo.bar}
      <p className="text-lg" role="status">
        {found.length > 0 ? (
          <>
            Tiene <strong>{found.join(" y ")}</strong>.
          </>
        ) : floor ? (
          "No tiene reservas ni pedidos pendientes aquí."
        ) : (
          "No tiene pedidos pendientes aquí."
        )}
      </p>
      {booked.length > 0 && (
        <section aria-label="Su reserva" className="grid gap-3">
          <h3 className="text-xl font-bold">
            {booked.length === 1 ? "Su reserva" : "Sus reservas"}
          </h3>
          {booked.map((r) => (
            <ReservationRow
              key={r.reservation_id}
              r={r}
              showDay={isoDay(new Date(r.reserved_for)) !== isoDay()}
              others={reservations.data ?? []}
              client={client}
              business={tenant.display_name}
              areas={areas}
              orders={allOrders.data}
              offer={undo.show}
              onChange={async () => {
                await Promise.all([visit.reload(), reservations.reload()]);
              }}
            />
          ))}
        </section>
      )}
      {live.length > 0 && (
        <section aria-label="Su pedido" className="grid gap-3">
          <h3 className="text-xl font-bold">{live.length === 1 ? "Su pedido" : "Sus pedidos"}</h3>
          {live.map((o) =>
            serves ? (
              <OrderCard
                key={o.order_id}
                order={o}
                client={client}
                tenant={tenant}
                ctx={ctx}
                orders={{ ...allOrders, reload }}
                qr={qr.data ?? null}
                place={o.location_name}
                areas={areas}
              />
            ) : (
              <OrderSummary key={o.order_id} order={o} />
            ),
          )}
        </section>
      )}
      {has("promos") && has("orders") && (
        <CustomerCoupons client={client} customer={customer} name={name} />
      )}
    </>
  );
}

function OrderSummary({ order: o }: { order: Order }) {
  const p = orderProgress(o);
  return (
    <article className="grid gap-1 rounded-card border border-line bg-surface p-4">
      <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
        Pedido {o.order_number} <Badge tone={p.tone}>{p.title}</Badge>
      </p>
      <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
      <p className="text-muted">
        {[
          o.table_label,
          o.location_name,
          o.scheduled_for && `para las ${time(o.scheduled_for)}`,
          money(o.total, o.currency),
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
    </article>
  );
}

/** El mismo botón donde se recibe a la gente: salón, reservas y pedidos. */
export function ReadQr(props: LiveProps) {
  const [open, setOpen] = useState(false);
  if (useReadOnly()) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ScanQrCode aria-hidden="true" className="size-5" /> Leer QR
      </Button>
      <Sheet open={open} title="Llegó un cliente" autosave onClose={() => setOpen(false)} wide>
        {open && <ReadCode {...props} />}
      </Sheet>
    </>
  );
}

/** Lo que hace quien cobra: apunta la cámara al QR del cliente, o escribe su número. */
export function ReadCode(props: LiveProps) {
  const { client, tenant } = props;
  /** Sin el módulo de premios, el QR igual dice quién es y qué tiene pendiente. */
  const stars = tenant.modules.includes("loyalty");
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [info, setInfo] = useState<Awaited<ReturnType<typeof read>>>();
  const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof use>>>();
  const { busy, error, run, setError } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  /** Se cortó el internet al usarlo: pudo haberse sumado. */
  const [unsure, setUnsure] = useState(false);
  const [already, setAlready] = useState(false);
  const params = { code };
  const read = (value = code) =>
    client.get("/api/loyalty/codes/{code}", { params: { code: value } });
  const use = () =>
    client
      .post(
        "/api/loyalty/codes/{code}/use",
        { amount: info!.needs_amount ? Number(amount) : null },
        { params },
      )
      .catch((e: unknown) => {
        // El código sirve una sola vez y lo tenía este equipo: si ya no existe, sí se usó.
        const code = (e as { code?: string }).code;
        if (unsure && (code === "code_used" || code === "not_found")) {
          setAlready(true);
          return undefined;
        }
        setUnsure(wasCut(e));
        throw cut(e);
      });
  /** Trajo un cupón impreso en vez de su QR: se le dice qué es y dónde se usa. */
  const paper = async (code: string) => {
    const card = await client.get("/api/orders/coupons/cards/{code}", { params: { code } });
    const why = whyNot(card);
    if (why) throw new Say(why);
    const offers = card.offers.filter((o) => !o.used).map((o) => o.title);
    throw new Say(
      `Es un cupón impreso: ${offers.join(", ")}. Úsalo al cobrar, en “Leer cupón impreso”.`,
    );
  };
  const restart = () => {
    setCode("");
    setAmount("");
    setInfo(undefined);
    setReceipt(undefined);
    setUnsure(false);
    setAlready(false);
    setError(undefined);
    setTimeout(() => input.current?.focus());
  };

  if (already)
    return (
      <Panel title="Sí había llegado" className="max-w-xl">
        <p className="text-lg">
          El código de {info?.customer_name} ya quedó usado antes del corte. No le pidas otro.
        </p>
        <Button onClick={restart}>Leer otro código</Button>
      </Panel>
    );
  if (receipt)
    return (
      <Panel
        title={receipt.reward_name ? "Entrega el premio" : "Estrellas sumadas"}
        className="max-w-xl"
      >
        <div role="status" className="grid gap-3">
          <CircleCheck aria-hidden="true" className="size-14 text-primary" />
          <p className="text-xl">
            {receipt.reward_name ? (
              <>
                <strong>{receipt.reward_name}</strong> para {receipt.customer_name}.
              </>
            ) : (
              <>
                <strong>{receipt.customer_name}</strong> ganó {stamps(receipt.stamps)}.
              </>
            )}{" "}
            Ahora tiene {stamps(receipt.balance)}.
          </p>
          <Button className="justify-self-start" onClick={restart}>
            Leer otro código
          </Button>
        </div>
      </Panel>
    );

  return (
    <div className="grid grid-cols-1 gap-4">
      {info && (
        <>
          <h2 className="text-2xl font-bold leading-tight [overflow-wrap:anywhere]">
            {info.customer_name}
          </h2>
          <Visit {...props} customer={info.customer_id} name={info.customer_name} />
        </>
      )}
      {info && !stars ? (
        <Button variant="secondary" className="justify-self-start" onClick={restart}>
          Leer otro código
        </Button>
      ) : (
        <Panel
          title={info ? "Sus estrellas" : "Código del cliente"}
          hint={
            info
              ? `Tiene ${stamps(info.balance)}`
              : "El cliente lo abre desde la esquina de la app, en “Mi QR”. Si la cámara falla, escribe sus 6 números."
          }
          className="max-w-xl"
        >
          {!info && scanning ? (
            <Scanner
              read={(value) => readQr(value) ?? readCard(value)}
              wrong="Ese QR no es de Ruta Lojana"
              onClose={() => setScanning(false)}
              onCode={(value) => {
                setScanning(false);
                if (readCard(value)) return void run(() => paper(value));
                setCode(value);
                void run(async () => setInfo(await read(value)));
              }}
            />
          ) : !info ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => setInfo(await read()));
              }}
            >
              <Button
                className="min-h-16 text-lg"
                onClick={() => {
                  setError(undefined);
                  setScanning(true);
                }}
              >
                <ScanQrCode aria-hidden="true" className="size-7" /> Escanear QR
              </Button>
              <input
                ref={input}
                aria-label="Código de 6 números"
                inputMode="numeric"
                autoComplete="off"
                required
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, ""));
                  setError(undefined);
                }}
                className="min-h-20 w-full rounded-control border border-line bg-surface text-center text-5xl font-bold tracking-[0.25em] tabular-nums placeholder:text-ink/15"
              />
              {error && <Notice tone="bad">{error}</Notice>}
              <Button
                type="submit"
                variant="secondary"
                busy={busy}
                disabled={code.length !== 6}
                className="min-h-14"
              >
                Buscar
              </Button>
            </form>
          ) : (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => setReceipt(await use()));
              }}
            >
              {info.reward_name ? (
                <p className="text-xl">
                  Quiere canjear <strong>{info.reward_name}</strong> por {stamps(info.cost ?? 0)}.
                </p>
              ) : info.already_earned ? (
                <Notice tone="warn">Hoy ya recibió su estrella por visita.</Notice>
              ) : info.needs_amount ? (
                <TextField
                  label="¿Cuánto consumió?"
                  hint="En dólares. Las estrellas se calculan solas."
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step="0.01"
                  required
                  autoFocus
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              ) : (
                <p className="text-xl">Recibe 1 estrella por su visita.</p>
              )}
              {error && <Notice tone="bad">{error}</Notice>}
              <div className="flex flex-wrap gap-3">
                {(info.reward_name || !info.already_earned) && (
                  <Button type="submit" busy={busy}>
                    {info.reward_name ? "Entregar premio" : "Sumar estrellas"}
                  </Button>
                )}
                <Button variant="ghost" onClick={restart}>
                  Leer otro código
                </Button>
              </div>
            </form>
          )}
        </Panel>
      )}
    </div>
  );
}
