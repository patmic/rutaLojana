import {
  money,
  type ApiClient,
  type Coupon as ClaimedCoupon,
  type Order,
  type Promotion,
} from "@localidad/api-sdk";
import {
  Button,
  Notice,
  Sheet,
  Skeleton,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { TicketPercent } from "lucide-react";
import { useState } from "react";
import { promoDiscount, sum } from "./floor";

/** Las promociones vigentes que traen cupón. Con el módulo apagado, ninguna. */
const withCoupon = (client: ApiClient) =>
  client
    .get("/api/promos/current")
    .then((all) => all.filter((p) => p.coupon_code && p.kind !== "announcement"))
    .catch((): Promotion[] => []);

const worth = (p: Promotion) =>
  p.kind === "percentage"
    ? `${p.discount_value} % menos`
    : p.kind === "fixed_amount"
      ? `${money(p.discount_value ?? 0)} menos`
      : "2 × 1";

/** Lo que tiene guardado quien mostró su QR, y la forma de darle otro. */
export function CustomerCoupons({
  client,
  customer,
  name,
}: {
  client: ApiClient;
  customer: string;
  name: string;
}) {
  const data = useAsync(async () => {
    const [mine, promos] = await Promise.all([
      client.get("/api/orders/coupons", { query: { customer } }).catch((): ClaimedCoupon[] => []),
      withCoupon(client),
    ]);
    return { mine, promos };
  }, [client, customer]);
  const [giving, setGiving] = useState(false);
  const { busy, error, run } = useAction();
  if (!data.data) return null;
  const { mine, promos } = data.data;
  const others = promos.filter((p) => !mine.some((c) => c.promotion_id === p.promotion_id));
  if (mine.length === 0 && others.length === 0) return null;
  return (
    <section aria-label="Cupones" className="grid gap-3">
      <h3 className="text-xl font-bold">Cupones</h3>
      {mine.length > 0 && (
        <ul className="grid gap-2">
          {mine.map((c) => (
            <li
              key={c.coupon_id}
              className="rounded-card border-2 border-dashed border-primary px-4 py-3"
            >
              <strong className="text-lg">{c.code}</strong>
              <span className="block text-muted">{c.title}. Se descuenta al cobrar.</span>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && !giving && (
        <Button variant="secondary" className="justify-self-start" onClick={() => setGiving(true)}>
          <TicketPercent aria-hidden="true" className="size-5" /> Darle un cupón
        </Button>
      )}
      {giving && (
        <PromoList
          promos={others}
          busy={busy}
          action="Dárselo"
          onPick={(p) =>
            void run(async () => {
              const given = await client.post("/api/orders/coupons/give", {
                promotion_id: p.promotion_id,
                customer_id: customer,
                customer_name: name,
              });
              // Ya lo tenía y lo gastó: dárselo otra vez no le sirve.
              if (given.state !== "free") throw new Error(`${name} ya usó este cupón.`);
              setGiving(false);
              toast("Ya lo tiene en su cuenta");
              await data.reload();
            })
          }
        />
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}

function PromoList({
  promos,
  busy,
  action,
  onPick,
}: {
  promos: Promotion[];
  busy: boolean;
  action: string;
  onPick: (p: Promotion) => void;
}) {
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {promos.map((p) => (
        <li key={p.promotion_id} className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="min-w-0">
            <strong className="block leading-tight">{p.title}</strong>
            <span className="text-muted">
              {p.coupon_code}, {worth(p)}
            </span>
            {/* Las condiciones las revisa quien lo da: "al llevar 12 tamales". */}
            {p.description && <span className="block text-sm text-muted">{p.description}</span>}
          </span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onPick(p)}>
            {action}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Los cupones al cobrar: el que trae la persona sale solo. A quien no usa la app se le elige
 * de la lista, y queda anotado quién se lo dio.
 */
export function ChargeCoupon({
  orders,
  client,
  canDiscount,
  onChange,
}: {
  orders: Order[];
  client: ApiClient;
  /** Calcular un 2 × 1 es de despacho y gerencia. */
  canDiscount: boolean;
  onChange: () => Promise<void>;
}) {
  const ids = orders.map((o) => o.order_id);
  const key = ids.join(",");
  const typed = orders.find((o) => o.coupon)?.coupon;
  const applied = orders.filter((o) => o.coupon_applied);
  const discounted = orders.some((o) => o.discount > 0);
  const data = useAsync(async () => {
    if (!key) return { mine: [], promos: [] };
    const [mine, promos] = await Promise.all([
      client
        .get("/api/orders/coupons", { query: { orders: key } })
        .catch((): ClaimedCoupon[] => []),
      withCoupon(client),
    ]);
    return { mine, promos };
  }, [client, key]);
  const [choosing, setChoosing] = useState(false);
  const [pair, setPair] = useState<Promotion>();
  const { busy, error, run } = useAction();
  const subtotal = sum(orders.flatMap((o) => [o.total, o.discount]));
  const currency = orders[0]?.currency;
  const apply = (p: Promotion, amount: number | null = null) =>
    run(async () => {
      await client.post("/api/orders/coupons/apply", {
        order_ids: ids,
        promotion_id: p.promotion_id,
        amount,
      });
      setChoosing(false);
      setPair(undefined);
      await onChange();
    });
  const pick = (p: Promotion) => (p.kind === "two_for_one" ? setPair(p) : void apply(p));

  if (applied.length > 0)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border-2 border-dashed border-primary px-4 py-2.5">
        <span>
          Cupón <strong>{applied[0]!.coupon}</strong> descontado
        </span>
        <Button
          variant="ghost"
          size="sm"
          busy={busy}
          onClick={() =>
            void run(async () => {
              await client.post("/api/orders/coupons/remove", {
                order_ids: applied.map((o) => o.order_id),
              });
              await onChange();
            })
          }
        >
          Quitar
        </Button>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    );
  if (discounted) return null;
  if (!data.data) return typed ? <Skeleton className="h-20" /> : null;
  const { mine, promos } = data.data;
  const brought = promos.filter(
    (p) => p.coupon_code === typed || mine.some((c) => c.promotion_id === p.promotion_id),
  );
  const rest = promos.filter((p) => !brought.includes(p));
  const gone = typed && !promos.some((p) => p.coupon_code === typed);
  if (!gone && promos.length === 0) return null;
  return (
    <div className="grid gap-3">
      {gone && (
        <Notice tone="warn">
          Trae el cupón <strong>{typed}</strong>, que no está vigente.
        </Notice>
      )}
      {brought.map((p) => {
        const amount = promoDiscount(p, subtotal);
        return (
          <div
            key={p.promotion_id}
            className="grid gap-2 rounded-card border-2 border-dashed border-primary p-4"
          >
            <p>
              Tiene el cupón <strong>{p.coupon_code}</strong>
              <span className="block text-muted">
                {[p.title, p.description].filter(Boolean).join(". ")}
              </span>
            </p>
            <Button
              variant="secondary"
              busy={busy}
              className="justify-self-start"
              disabled={amount === null && !canDiscount}
              onClick={() => pick(p)}
            >
              {amount === null ? "Calcular el descuento" : `Descontar ${money(amount, currency)}`}
            </Button>
            {amount === null && !canDiscount && (
              <p className="text-muted">Este lo calcula quien cobra: despacho o gerencia.</p>
            )}
          </div>
        );
      })}
      {rest.length > 0 && !choosing && (
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => setChoosing(true)}
        >
          <TicketPercent aria-hidden="true" className="size-5" /> Usar un cupón
        </Button>
      )}
      {choosing && (
        <div className="grid gap-2">
          <p className="text-muted">También para quien no usa la app.</p>
          <PromoList
            promos={canDiscount ? rest : rest.filter((p) => p.kind !== "two_for_one")}
            busy={busy}
            action="Usar"
            onPick={pick}
          />
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Sheet open={!!pair} title={pair?.title ?? ""} onClose={() => setPair(undefined)}>
        {pair && (
          <TwoForOne
            max={subtotal}
            currency={currency}
            busy={busy}
            error={error}
            onDone={(amount) => void apply(pair, amount)}
          />
        )}
      </Sheet>
    </div>
  );
}

function TwoForOne({
  max,
  currency,
  busy,
  error,
  onDone,
}: {
  max: number;
  currency?: string;
  busy: boolean;
  error?: string;
  onDone: (amount: number) => void;
}) {
  const [value, setValue] = useState("");
  const amount = Number(value.replace(",", ".")) || 0;
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(amount);
      }}
    >
      <TextField
        label="¿Cuánto valen los platos que no se cobran?"
        inputMode="decimal"
        autoComplete="off"
        required
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={amount <= 0 || amount > max}>
        Descontar {money(Math.min(amount, max), currency)}
      </Button>
    </form>
  );
}
