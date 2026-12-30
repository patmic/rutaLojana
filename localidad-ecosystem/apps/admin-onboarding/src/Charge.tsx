import { money, type ApiClient, type Order, type PaymentMethod } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Notice,
  Sheet,
  Skeleton,
  Stepper,
  TextField,
  useAction,
  useAsync,
  useSheet,
} from "@localidad/design-system";
import {
  Banknote,
  CircleCheck,
  CreditCard,
  Landmark,
  Printer,
  QrCode,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { billsFor, promoDiscount, settle, splitBill, sum, type Part } from "./floor";
import { printBill, usePrinter } from "./print";
import { cut, wasCut } from "./shared";

const ways: { key: PaymentMethod; label: string; icon: LucideIcon }[] = [
  { key: "cash", label: "Efectivo", icon: Banknote },
  { key: "transfer", label: "Transferencia", icon: Landmark },
  { key: "card", label: "Tarjeta", icon: CreditCard },
  { key: "qr", label: "QR", icon: QrCode },
];

export interface ChargeProps {
  client: ApiClient;
  business: string;
  /** El QR de cobro del negocio; null si no lo subió. */
  qr: Blob | null;
  /** Poner descuentos: despacho y gerencia. */
  canDiscount: boolean;
  onChange: () => Promise<void>;
}

/** La cuenta: uno o varios pedidos, cuánto es, cómo paga y cuánto se le devuelve. */
export function ChargeSheet({
  open,
  title,
  orders,
  onClose,
  after,
  ...rest
}: ChargeProps & {
  open: boolean;
  title: string;
  /** Los que faltan cobrar. */
  orders: Order[];
  onClose: () => void;
  /** Lo que sigue después de cobrar, por ejemplo liberar la mesa. */
  after?: ReactNode;
}) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {open && <Charge orders={orders} onClose={onClose} after={after} {...rest} />}
    </Sheet>
  );
}

function Charge({
  orders: all,
  client,
  business,
  qr,
  canDiscount,
  onChange,
  onClose,
  after,
}: ChargeProps & { orders: Order[]; onClose: () => void; after?: ReactNode }) {
  const [out, setOut] = useState<string[]>([]);
  const [way, setWay] = useState<PaymentMethod | "mixed">();
  const [mix, setMix] = useState<Partial<Record<PaymentMethod, string>>>({});
  /** Se cortó el internet al cobrar: lo que se intentó, para saber si quedó hecho. */
  const [tried, setTried] = useState<{ ids: string[]; change: number }>();
  const [other, setOther] = useState<Order[]>();
  const [people, setPeople] = useState(1);
  const [given, setGiven] = useState("");
  const [panel, setPanel] = useState<"discount" | "split">();
  const [paid, setPaid] = useState<{ orders: Order[]; change: number }>();
  const { busy, error, run, setError } = useAction();
  const [prints] = usePrinter();
  const sheet = useSheet();
  // Cada persona de la mesa, con lo que pidió desde su celular o con el mesero.
  const guests = [...new Set(all.map((o) => o.customer_name))];
  const each = all.some((o) => o.call === "bill" && o.bill_mode === "each");
  // Lo que sigue a elegir la forma de pago queda a la vista, también en pantallas chicas.
  const next = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (way) next.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [way]);

  const before = useRef<string[]>([]);
  if (all.length) before.current = all.map((o) => o.order_id);
  const orders = all.filter((o) => !out.includes(o.order_id));
  const pending = orders.filter((o) => o.status === "pending");
  const currency = all[0]?.currency;
  const total = sum(orders.map((o) => o.total));
  const discount = sum(orders.map((o) => o.discount));
  const reasons = [...new Set(orders.map((o) => o.discount_reason).filter(Boolean))].join(", ");
  const received = Number(given.replace(",", "."));
  const change = given && received >= total ? sum([received, -total]) : 0;
  const short = !!given && !(received >= total);
  const parts: Part[] = ways.map(({ key }) => ({
    method: key,
    amount: Number((mix[key] ?? "").replace(",", ".")) || 0,
  }));
  const mixed = settle(total, parts);

  /** Después de cobrar a una persona, sigue la que falta. */
  const another = () => {
    setPaid(undefined);
    setOut([]);
    setWay(undefined);
    setGiven("");
    setMix({});
    setPeople(1);
  };
  const only = (name: string) => {
    setOut(all.filter((o) => o.customer_name !== name).map((o) => o.order_id));
    setGiven("");
    setError(undefined);
  };

  // La lista llega un instante después de cobrar: lo recién pagado ya no cuenta.
  const rest = all.filter((o) => !paid?.orders.some((p) => p.order_id === o.order_id));

  /** Mira cómo quedaron de verdad esos pedidos. Null si siguen por cobrar. */
  const asPaid = async (ids: string[]) => {
    const now = (await client.get("/api/orders")).filter((o) => ids.includes(o.order_id));
    return now.length === ids.length && now.every((o) => o.status === "paid") ? now : null;
  };
  const finish = async (done: Order[], back: number) => {
    setTried(undefined);
    setPaid({ orders: done, change: back });
    sheet.saved();
    await onChange();
  };

  // La cuenta se vació sin que esta pantalla la cobrara: o llegó el intento que se cortó, o la
  // cobró otra persona. En los dos casos hay que decirlo, no enseñar un cero.
  const vanished = !paid && all.length === 0;
  useEffect(() => {
    if (!vanished) return;
    let on = true;
    const ids = tried?.ids ?? before.current;
    asPaid(ids).then(
      (done) => {
        if (!on || !done) return;
        if (tried) void finish(done, tried.change);
        else setOther(done);
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [vanished]);
  if (vanished)
    return (
      <div className="grid gap-4">
        <Notice>
          {other
            ? `Otra persona ya cobró ${money(sum(other.map((o) => o.total)), other[0]?.currency)}, ${paidText(other[0]!)}.`
            : tried
              ? "Revisando si se cobró…"
              : "Esta cuenta ya no tiene nada por cobrar."}
        </Notice>
        <Button onClick={onClose}>Cerrar</Button>
      </div>
    );

  if (paid)
    return (
      <div role="status" className="grid gap-4">
        <p className="flex items-center gap-3 text-xl">
          <CircleCheck aria-hidden="true" className="size-12 shrink-0 text-primary" />
          <span>
            Cobrado <strong>{money(sum(paid.orders.map((o) => o.total)), currency)}</strong>
          </span>
        </p>
        {paid.change > 0 && (
          <p className="rounded-card bg-primary p-5 text-on-primary">
            Dale de vuelto
            <strong className="block font-heading text-5xl leading-tight tabular-nums">
              {money(paid.change, currency)}
            </strong>
          </p>
        )}
        {rest.length > 0 ? (
          <Button className="min-h-14 text-lg" onClick={another}>
            Falta cobrar {money(sum(rest.map((o) => o.total)), currency)}
          </Button>
        ) : (
          after
        )}
        <div className="grid grid-flow-col auto-cols-fr gap-2">
          {prints && (
            <Button variant="secondary" onClick={() => printBill(paid.orders, business)}>
              <Printer aria-hidden="true" className="size-5" /> Imprimir
            </Button>
          )}
          <Button variant={rest.length > 0 ? "secondary" : "primary"} onClick={onClose}>
            Listo
          </Button>
        </div>
      </div>
    );

  const charge = () =>
    void run(async () => {
      const ids = tried?.ids ?? orders.map((o) => o.order_id);
      const back = tried?.change ?? (way === "mixed" ? mixed.change : way === "cash" ? change : 0);
      try {
        const body = way === "mixed" ? { payments: mixed.parts } : { payment_method: way! };
        await finish(await client.post("/api/orders/charge", { order_ids: ids, ...body }), back);
      } catch (e) {
        if (wasCut(e)) {
          setTried({ ids, change: back });
          throw cut(
            e,
            "Se cortó el internet y no sabemos si se cobró. Toca otra vez: no se cobra dos veces.",
          );
        }
        // El primer intento sí había llegado: se termina como si la respuesta no se hubiera perdido.
        const done = tried && (await asPaid(ids).catch(() => null));
        if (!done) throw e;
        await finish(done, back);
      }
    });
  // Solo quien sigue su pedido en el celular puede ver ahí el QR.
  const phone = orders.length === 1 && orders[0]!.from_app ? orders[0] : undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      {all.length > 1 && (
        <fieldset className="min-w-0">
          <legend className="mb-1 font-semibold">¿Qué pedidos paga?</legend>
          {guests.length > 1 && (
            <div className="mb-2 grid gap-2">
              {each && <p>Pidieron que cada quien pague lo suyo.</p>}
              <div className="flex flex-wrap gap-2">
                <Chip on={out.length === 0} onClick={() => setOut([])}>
                  Todo junto
                </Chip>
                {guests.map((name) => (
                  <Chip
                    key={name}
                    on={
                      out.length > 0 &&
                      all.every((o) => (o.customer_name === name) !== out.includes(o.order_id))
                    }
                    onClick={() => only(name)}
                  >
                    {name.split(" ")[0]}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <ul className="divide-y divide-line">
            {all.map((o) => {
              const on = !out.includes(o.order_id);
              return (
                <li key={o.order_id}>
                  <label className="flex min-h-13 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-6"
                      checked={on}
                      onChange={() => {
                        setOut(on ? [...out, o.order_id] : out.filter((x) => x !== o.order_id));
                        setGiven("");
                        setError(undefined);
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <strong>{o.order_number}.</strong> {o.customer_name}
                    </span>
                    <span className="tabular-nums">{money(o.total, currency)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <div className="rounded-card bg-primary p-5 text-on-primary">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-lg">Total</span>
          <strong className="font-heading text-5xl leading-none tabular-nums">
            {money(total, currency)}
          </strong>
        </p>
        {discount > 0 && (
          <p className="mt-2 flex justify-between gap-3 border-t border-on-primary/25 pt-2">
            <span className="min-w-0">Descuento{reasons && `: ${reasons}`}</span>
            <span className="shrink-0 tabular-nums">−{money(discount, currency)}</span>
          </p>
        )}
        {people > 1 && <SplitLine total={total} people={people} currency={currency} />}
      </div>

      {pending.length > 0 && (
        <Notice tone="warn">
          {pending.length === 1
            ? `Falta confirmar el pedido ${pending[0]!.order_number}.`
            : "Hay pedidos sin confirmar."}{" "}
          Confírmalo o cancélalo antes de cobrar.
        </Notice>
      )}

      <Coupon
        orders={orders}
        client={client}
        canDiscount={canDiscount}
        onChange={onChange}
        onManual={() => setPanel("discount")}
      />

      <div className="flex flex-wrap gap-2">
        <Chip
          on={panel === "split"}
          onClick={() => setPanel(panel === "split" ? undefined : "split")}
        >
          Dividir la cuenta
        </Chip>
        {canDiscount && (
          <Chip
            on={panel === "discount"}
            onClick={() => setPanel(panel === "discount" ? undefined : "discount")}
          >
            {discount > 0 ? "Cambiar descuento" : "Descuento"}
          </Chip>
        )}
        {prints && (
          <Chip onClick={() => printBill(orders, business)}>
            <Printer aria-hidden="true" className="size-4" /> Imprimir cuenta
          </Chip>
        )}
      </div>
      {panel === "split" && (
        <div className="flex items-center justify-between gap-3 rounded-control bg-ink/5 p-3">
          <span className="font-semibold">Entre cuántos</span>
          <Stepper
            label="Personas que pagan"
            value={people}
            min={1}
            max={20}
            onChange={setPeople}
          />
        </div>
      )}
      {panel === "discount" && (
        <Discount
          key={orders.map((o) => o.order_id).join()}
          orders={orders}
          client={client}
          onDone={async () => {
            setPanel(undefined);
            setGiven("");
            await onChange();
          }}
        />
      )}

      <div>
        <p className="mb-2 font-semibold">¿Cómo paga?</p>
        <div
          role="group"
          aria-label="Forma de pago"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {ways.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={way === key}
              disabled={busy || orders.length === 0 || pending.length > 0}
              onClick={() => {
                setWay(key);
                setError(undefined);
              }}
              className={cx(
                "flex min-h-14 min-w-0 items-center gap-3 rounded-control border px-4 font-semibold transition-transform duration-150 ease-ui active:scale-[0.96] disabled:opacity-45 sm:min-h-20 sm:flex-col sm:justify-center sm:gap-1.5 sm:px-1 sm:text-sm",
                way === key ? "border-primary bg-primary/10" : "border-line bg-surface",
              )}
            >
              <Icon aria-hidden="true" className="size-6 shrink-0" />
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2">
          <Chip
            on={way === "mixed"}
            onClick={() => {
              setWay(way === "mixed" ? undefined : "mixed");
              setError(undefined);
            }}
          >
            De varias formas
          </Chip>
        </div>
      </div>

      {way === "mixed" && (
        <div className="grid gap-2 rounded-control bg-ink/5 p-3">
          {ways.map(({ key, label }) => (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <TextField
                label={label}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={mix[key] ?? ""}
                onChange={(e) => setMix({ ...mix, [key]: e.target.value.replace(/[^\d.,]/g, "") })}
              />
              <Button
                variant="secondary"
                className="px-3"
                disabled={mixed.missing === 0}
                aria-label={`Poner en ${label} lo que falta`}
                onClick={() => {
                  const has = parts.find((p) => p.method === key)!.amount;
                  setMix({ ...mix, [key]: sum([has, mixed.missing]).toFixed(2) });
                }}
              >
                El resto
              </Button>
            </div>
          ))}
          <p aria-live="polite" className="flex items-baseline justify-between text-2xl font-bold">
            <span>
              {mixed.missing
                ? "Falta"
                : mixed.over
                  ? "Sobra"
                  : mixed.change
                    ? "Vuelto"
                    : "Completo"}
            </span>
            <span className="tabular-nums">
              {money(mixed.missing || mixed.over || mixed.change || total, currency)}
            </span>
          </p>
        </div>
      )}

      {way === "cash" && total > 0 && (
        <div className="grid gap-3">
          <p className="font-semibold">¿Con cuánto paga?</p>
          <div className="flex flex-wrap gap-2">
            {billsFor(total).map((b, i) => (
              <Chip key={b} on={received === b && !!given} onClick={() => setGiven(String(b))}>
                {i === 0 ? "Exacto" : money(b, currency).replace(/[.,]00$/, "")}
              </Chip>
            ))}
          </div>
          <TextField
            label="Otra cantidad"
            inputMode="decimal"
            autoComplete="off"
            value={given}
            onChange={(e) => setGiven(e.target.value.replace(/[^\d.,]/g, ""))}
          />
          <p aria-live="polite" className="flex items-baseline justify-between text-2xl font-bold">
            <span>{short ? "Falta" : "Vuelto"}</span>
            <span className="tabular-nums">
              {money(short ? sum([total, -(received || 0)]) : change, currency)}
            </span>
          </p>
        </div>
      )}
      {way === "qr" && <QrOnScreen qr={qr} total={money(total, currency)} />}
      {way === "transfer" && (
        <Notice>Revisa en tu banco que el dinero llegó antes de marcarlo como pagado.</Notice>
      )}

      {error && <Notice tone="bad">{error}</Notice>}
      {way && (
        <div ref={next} className="grid scroll-mb-5 gap-2">
          <Button
            busy={busy}
            className="min-h-14 text-lg"
            disabled={
              orders.length === 0 ||
              pending.length > 0 ||
              (way === "cash" && short) ||
              (way === "mixed" && (mixed.missing > 0 || mixed.over > 0))
            }
            onClick={charge}
          >
            {tried
              ? "Revisar y cobrar"
              : way === "qr" || way === "transfer"
                ? "Ya llegó el pago de"
                : "Cobrar"}{" "}
            {money(total, currency)}
          </Button>
          {way === "qr" && qr && phone && phone.status === "confirmed" && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await client.put(
                    "/api/orders/{id}/status",
                    { status: "payment" },
                    { params: { id: phone.order_id } },
                  );
                  await onChange();
                  onClose();
                })
              }
            >
              <Smartphone aria-hidden="true" className="size-5" /> Mostrarlo en su celular
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

const wayText: Record<string, string> = {
  cash: "en efectivo",
  card: "con tarjeta",
  qr: "con QR",
  transfer: "por transferencia",
};
/** Con qué se pagó, en palabras: "en efectivo", o "$15,00 en efectivo y $10,50 por transferencia". */
export const paidText = (o: Pick<Order, "payment_method" | "pay_split" | "currency">) =>
  o.pay_split
    ? Object.entries(o.pay_split)
        .map(([way, amount]) => `${money(amount, o.currency)} ${wayText[way]}`)
        .join(" y ")
    : (wayText[o.payment_method ?? ""] ?? "");

/** "Era efectivo y puse tarjeta": se corrige mientras la caja de ese cobro siga abierta. */
export function FixPayment({
  client,
  order: o,
  onDone,
}: {
  client: ApiClient;
  order: Order;
  onDone: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  return (
    <div className="grid gap-4">
      <p>
        Está cobrado <strong>{money(o.total, o.currency)}</strong> {paidText(o)}. ¿Cómo pagó en
        realidad?
      </p>
      <div className="grid grid-cols-2 gap-2">
        {ways.map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            variant="secondary"
            className="min-h-14 justify-start"
            disabled={busy || key === o.payment_method}
            onClick={() =>
              void run(async () => {
                await client.put(
                  "/api/orders/{id}/payment",
                  { payment_method: key },
                  { params: { id: o.order_id } },
                );
                await onDone();
              })
            }
          >
            <Icon aria-hidden="true" className="size-6 shrink-0" /> {label}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted">Queda anotado en la bitácora quién lo corrigió.</p>
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

function SplitLine({
  total,
  people,
  currency,
}: {
  total: number;
  people: number;
  currency?: string;
}) {
  const { first, each } = splitBill(total, people);
  return (
    <p className="mt-2 border-t border-on-primary/25 pt-2 text-lg font-semibold">
      {first === each
        ? `${people} personas, ${money(each, currency)} cada una`
        : `Una paga ${money(first, currency)} y ${people - 1 === 1 ? "la otra" : `las otras ${people - 1}`} ${money(each, currency)}`}
    </p>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold tabular-nums transition-transform duration-150 ease-ui active:scale-95",
        on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface",
      )}
    >
      {children}
    </button>
  );
}

/** El QR en la pantalla de quien cobra: sirve también para quien no usa la app. */
function QrOnScreen({ qr, total }: { qr: Blob | null; total: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!qr) return;
    const u = URL.createObjectURL(qr);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [qr]);
  if (!qr)
    return (
      <Notice tone="warn">
        El negocio no ha subido su QR. La gerencia lo sube en Pedidos, Cobro y opciones.
      </Notice>
    );
  return (
    <div className="grid justify-items-center gap-1 rounded-card bg-white p-4 text-black">
      {url ? (
        <img src={url} alt="QR de cobro del negocio" className="w-full max-w-72" />
      ) : (
        <Skeleton className="size-60" />
      )}
      <p className="text-3xl font-bold tabular-nums">{total}</p>
      <p className="text-center">Muéstrale la pantalla y revisa en tu banco que llegó.</p>
    </div>
  );
}

/** El cupón que el cliente escribió en su pedido, con lo que vale hoy. */
function Coupon({
  orders,
  client,
  canDiscount,
  onChange,
  onManual,
}: {
  orders: Order[];
  client: ApiClient;
  canDiscount: boolean;
  onChange: () => Promise<void>;
  onManual: () => void;
}) {
  const codes = [...new Set(orders.map((o) => o.coupon).filter((c): c is string => !!c))];
  const code = codes[0];
  // Con el módulo de promociones apagado no hay cupones que consultar.
  const promos = useAsync(
    () => (code ? client.get("/api/promos/current").catch(() => []) : Promise.resolve([])),
    [client, code],
  );
  const { busy, error, run } = useAction();
  if (!code) return null;
  const promo = promos.data?.find((p) => p.coupon_code === code);
  const using = orders.filter((o) => o.coupon === code);
  if (using.every((o) => o.discount > 0)) return null;
  const subtotal = sum(using.flatMap((o) => [o.total, o.discount]));
  const amount = promo && promoDiscount(promo, subtotal);
  return (
    <div className="grid gap-2 rounded-card border-2 border-dashed border-primary p-4">
      <p>
        Trae el cupón <strong>{code}</strong>
        {promo && <span className="block text-muted">{promo.title}</span>}
      </p>
      {promos.data && !promo && (
        <p className="font-semibold text-accent">Ese cupón no está vigente.</p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {promo && !canDiscount && (
        <p className="text-muted">Lo aplica quien cobra: despacho o gerencia.</p>
      )}
      {promo &&
        canDiscount &&
        (amount ? (
          <Button
            variant="secondary"
            busy={busy}
            className="justify-self-start"
            onClick={() =>
              void run(async () => {
                await client.post("/api/orders/discount", {
                  order_ids: using.map((o) => o.order_id),
                  amount,
                  reason: `Cupón ${code}`,
                });
                await onChange();
              })
            }
          >
            Descontar {money(amount, orders[0]?.currency)}
          </Button>
        ) : (
          <Button variant="secondary" className="justify-self-start" onClick={onManual}>
            Calcular el descuento
          </Button>
        ))}
    </div>
  );
}

const reasonsToCut = ["Cortesía de la casa", "Demora", "Cliente frecuente", "Premio"];

function Discount({
  orders,
  client,
  onDone,
}: {
  orders: Order[];
  client: ApiClient;
  onDone: () => Promise<void>;
}) {
  const had = sum(orders.map((o) => o.discount));
  const subtotal = sum(orders.flatMap((o) => [o.total, o.discount]));
  const coupon = orders.find((o) => o.coupon)?.coupon;
  const [unit, setUnit] = useState<"money" | "percent">("money");
  const [value, setValue] = useState(had ? String(had) : "");
  const [reason, setReason] = useState(
    orders.find((o) => o.discount_reason)?.discount_reason ?? (coupon ? `Cupón ${coupon}` : ""),
  );
  const { busy, error, run } = useAction();
  const typed = Number(value.replace(",", ".")) || 0;
  const amount = useMemo(
    () => (unit === "percent" ? Math.round(subtotal * typed) / 100 : typed),
    [unit, subtotal, typed],
  );
  const save = (cut: number) =>
    void run(async () => {
      await client.post("/api/orders/discount", {
        order_ids: orders.map((o) => o.order_id),
        amount: cut,
        reason: cut ? reason.trim() : "",
      });
      await onDone();
    });
  return (
    <form
      className="grid gap-3 rounded-control bg-ink/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(amount);
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <TextField
          label={unit === "percent" ? "Porcentaje" : "Cuánto le descuentas"}
          inputMode="decimal"
          autoComplete="off"
          required
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))}
        />
        <div className="flex gap-1.5" role="group" aria-label="Unidad">
          <Chip on={unit === "money"} onClick={() => setUnit("money")}>
            $
          </Chip>
          <Chip on={unit === "percent"} onClick={() => setUnit("percent")}>
            %
          </Chip>
        </div>
      </div>
      <TextField
        label="Por qué"
        required
        maxLength={120}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {reasonsToCut.map((r) => (
          <Chip key={r} on={reason === r} onClick={() => setReason(r)}>
            {r}
          </Chip>
        ))}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={amount <= 0 || amount > subtotal}>
          Descontar {money(Math.min(amount, subtotal), orders[0]?.currency)}
        </Button>
        {had > 0 && (
          <Button variant="ghost" disabled={busy} onClick={() => save(0)}>
            Quitar descuento
          </Button>
        )}
      </div>
    </form>
  );
}
