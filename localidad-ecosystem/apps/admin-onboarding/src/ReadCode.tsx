import { money } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Notice,
  Skeleton,
  TextField,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { orderProgress, time } from "@localidad/site-kit";
import { does } from "@localidad/site-kit/admin";
import { cut, wasCut } from "./shared";
import { useUndo } from "./undo";
import { CircleCheck, ScanQrCode } from "lucide-react";
import { useRef, useState } from "react";
import type { LiveProps } from "./Business";
import { Scanner } from "./Scanner";
import { ReservationRow } from "./sections/Reservations";
import { Panel } from "./shared";

export const stamps = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

/** Con el mismo QR: qué reservó, en qué mesa va y qué pidió. Desde aquí se lo sienta. */
function Visit({
  client,
  tenant,
  ctx,
  orders: allOrders,
  reservations,
  customer,
}: LiveProps & { customer: string }) {
  const undo = useUndo();
  // Las reservas son de salón, recepción y gerencia; despacho ve solo los pedidos.
  const floor = tenant.modules.includes("reservations") && does(ctx.user, "salon", "recepcion");
  const visit = useAsync(async () => {
    const query = { customer };
    const [booked, areas, orders] = await Promise.all([
      floor ? client.get("/api/reservations", { query }) : [],
      floor ? client.get("/api/reservations/areas") : [],
      tenant.modules.includes("orders") ? client.get("/api/orders", { query }) : [],
    ]);
    return { booked, areas, orders };
  }, [client, customer, floor]);
  if (visit.error && !visit.data)
    return (
      <Notice tone="warn">No pudimos ver sus reservas y pedidos. Lee el código otra vez.</Notice>
    );
  if (!visit.data) return <Skeleton className="h-28" />;
  const { booked, areas, orders } = visit.data;
  return (
    <>
      {undo.bar}
      {floor && booked.length === 0 && <Notice>No tiene reservas próximas aquí.</Notice>}
      {booked.map((r) => (
        <ReservationRow
          key={r.reservation_id}
          r={r}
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
      {orders.map((o) => {
        const p = orderProgress(o);
        return (
          <article
            key={o.order_id}
            className="grid gap-1 rounded-card border border-line bg-surface p-4"
          >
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
      })}
    </>
  );
}

/** Lo que hace quien cobra: apunta la cámara al QR del cliente, o escribe su número. */
export function ReadCode(props: LiveProps) {
  const { client } = props;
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
      {info && <Visit {...props} customer={info.customer_id} />}
      <Panel
        title={info ? info.customer_name : "Código del cliente"}
        hint={
          info
            ? `Tiene ${stamps(info.balance)}`
            : "El cliente lo abre desde la esquina de la app, en “Mi QR”. Si la cámara falla, escribe sus 6 números."
        }
        className="max-w-xl"
      >
        {!info && scanning ? (
          <Scanner
            onClose={() => setScanning(false)}
            onCode={(value) => {
              setScanning(false);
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
    </div>
  );
}
