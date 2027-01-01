import {
  money,
  type ApiClient,
  type Coupon as ClaimedCoupon,
  type CouponCard,
  type Order,
  type Promotion,
} from "@localidad/api-sdk";
import {
  Button,
  Notice,
  Say,
  Sheet,
  Skeleton,
  TextField,
  toast,
  useAction,
  useAsync,
  useSheet,
} from "@localidad/design-system";
import { cardText, readCard } from "@localidad/site-kit";
import { ScanQrCode, TicketPercent } from "lucide-react";
import { useState } from "react";
import { promoDiscount, sum, type Deal } from "./floor";
import { Scanner } from "./Scanner";

/** Las promociones vigentes que traen cupón. Con el módulo apagado, ninguna. */
const withCoupon = (client: ApiClient) =>
  client
    .get("/api/promos/current")
    .then((all) => all.filter((p) => p.coupon_code && p.kind !== "announcement"))
    .catch((): Promotion[] => []);

/** Lo que da, en pocas palabras: "20 % menos", "Gratis", "2 × 1". */
export function worth(d: { kind: string; discount_value: number | null; product_name: string }) {
  if (d.kind === "two_for_one") return "2 × 1";
  if (d.kind === "fixed_amount")
    return `${money(d.discount_value ?? 0).replace(/[.,]00$/, "")} menos`;
  if (d.discount_value === 100 && d.product_name) return "Gratis";
  return `${(d.discount_value ?? 0).toLocaleString("es-EC")} % menos`;
}

/** Con el plato: "20 % menos en 1 Tamal lojano". */
export const offerText = (d: {
  kind: string;
  discount_value: number | null;
  product_name: string;
  one_unit: boolean;
}) =>
  d.product_name
    ? `${worth(d)}${worth(d) === "Gratis" ? ":" : " en"} ${d.one_unit && d.kind !== "two_for_one" ? "1 " : ""}${d.product_name}`
    : `${worth(d)} en la cuenta`;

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
              <strong className="text-lg">{c.title}</strong>
              <span className="block text-muted">{c.code}. Se descuenta al cobrar.</span>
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
              if (given.state !== "free") throw new Say(`${name} ya usó este cupón.`);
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
              {p.coupon_code}, {offerText(p)}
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

interface Option extends Deal {
  key: string;
  code: string;
  title: string;
  note?: string;
  product_name: string;
  source: { promotion_id?: string; offer_id?: string; card?: string };
}
const fromPromo = (p: Promotion): Option => ({
  ...p,
  key: p.promotion_id,
  code: p.coupon_code!,
  note: p.description,
  source: { promotion_id: p.promotion_id },
});

/**
 * Los cupones al cobrar: el que trae la persona sale solo. A quien no usa la app se le elige
 * de la lista, o se lee el papel que trae, y queda anotado quién lo puso.
 */
export function ChargeCoupon({
  orders,
  client,
  canDiscount,
  onChange,
}: {
  orders: Order[];
  client: ApiClient;
  /** Calcular un 2 × 1 sin plato es de despacho y gerencia. */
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
  const [choosing, setChoosing] = useState<"list" | "paper">();
  const [paper, setPaper] = useState<Option[]>([]);
  const [pair, setPair] = useState<Option>();
  const { busy, error, run, setError } = useAction();
  const subtotal = sum(orders.flatMap((o) => [o.total, o.discount]));
  const currency = orders[0]?.currency;
  const apply = (o: Option, amount: number | null = null) =>
    run(async () => {
      await client.post("/api/orders/coupons/apply", { order_ids: ids, ...o.source, amount });
      setChoosing(undefined);
      setPaper([]);
      setPair(undefined);
      await onChange();
    });
  const pick = (o: Option) => (promoDiscount(o, orders) === null ? setPair(o) : void apply(o));

  if (applied.length > 0)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border-2 border-dashed border-primary px-4 py-2.5">
        <span className="min-w-0 [overflow-wrap:anywhere]">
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
  const brought: Option[] = [
    ...mine.map((c) => ({
      ...c,
      key: c.coupon_id,
      source: c.offer_id ? { offer_id: c.offer_id } : { promotion_id: c.promotion_id! },
    })),
    ...promos
      .filter(
        (p) => p.coupon_code === typed && !mine.some((c) => c.promotion_id === p.promotion_id),
      )
      .map(fromPromo),
  ];
  const has = (p: Promotion) => brought.some((o) => o.source.promotion_id === p.promotion_id);
  const rest = promos.filter((p) => !has(p));
  const gone = typed && !brought.some((o) => o.code === typed);
  return (
    <div className="grid grid-cols-1 gap-3">
      {gone && (
        <Notice tone="warn">
          Trae el cupón <strong>{typed}</strong>, que no está vigente.
        </Notice>
      )}
      {[...paper, ...brought].map((o) => {
        const amount = promoDiscount(o, orders);
        return (
          <div
            key={o.key}
            className="grid gap-2 rounded-card border-2 border-dashed border-primary p-4"
          >
            <p>
              {o.source.card ? "El papel trae" : "Tiene el cupón"} <strong>{o.title}</strong>
              <span className="block text-muted">
                {[o.code, o.note].filter(Boolean).join(". ")}
              </span>
            </p>
            {amount === 0 ? (
              <p className="text-muted">
                {o.kind === "two_for_one" && o.product_name
                  ? `Hacen falta dos de ${o.product_name} en la cuenta.`
                  : `Es para ${o.product_name}, y no está en la cuenta.`}
              </p>
            ) : (
              <Button
                variant="secondary"
                busy={busy}
                className="justify-self-start"
                disabled={amount === null && !canDiscount}
                onClick={() => pick(o)}
              >
                {amount === null ? "Calcular el descuento" : `Descontar ${money(amount, currency)}`}
              </Button>
            )}
            {amount === null && !canDiscount && (
              <p className="text-muted">Este lo calcula quien cobra: despacho o gerencia.</p>
            )}
          </div>
        );
      })}
      {!choosing && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setChoosing("paper")}>
            <ScanQrCode aria-hidden="true" className="size-5" /> Leer cupón impreso
          </Button>
          {rest.length > 0 && (
            <Button variant="secondary" onClick={() => setChoosing("list")}>
              <TicketPercent aria-hidden="true" className="size-5" /> Usar un cupón
            </Button>
          )}
        </div>
      )}
      {choosing === "list" && (
        <div className="grid gap-2">
          <p className="text-muted">También para quien no usa la app.</p>
          <PromoList
            promos={
              canDiscount
                ? rest
                : rest.filter((p) => p.kind !== "two_for_one" || p.product_ids.length > 0)
            }
            busy={busy}
            action="Usar"
            onPick={(p) => pick(fromPromo(p))}
          />
        </div>
      )}
      {choosing === "paper" && (
        <PaperReader
          client={client}
          onCancel={() => setChoosing(undefined)}
          onRead={(card) => {
            setError(undefined);
            setChoosing(undefined);
            setPaper(
              card.offers
                .filter((o) => !o.used)
                .map((o) => ({
                  ...o,
                  key: `${card.code} ${o.offer_id}`,
                  code: cardText(card.code),
                  source: { offer_id: o.offer_id, card: card.code },
                })),
            );
          }}
        />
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

/** Lee un cupón impreso con la cámara, o escribiendo su código, y dice si todavía vale. */
export function PaperReader({
  client,
  onRead,
  onCancel,
}: {
  client: ApiClient;
  onRead: (card: CouponCard) => void;
  onCancel: () => void;
}) {
  const [typing, setTyping] = useState(false);
  const { saved } = useSheet();
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();
  const look = (code: string) =>
    void run(async () => {
      const card = await client.get("/api/orders/coupons/cards/{code}", { params: { code } });
      const why = whyNot(card);
      // El código ya cumplió: cerrar la cuenta no tiene que preguntar por él.
      saved();
      if (why) throw new Say(why);
      onRead(card);
    });
  return (
    <div className="grid gap-3 rounded-card border border-line p-4">
      {typing ? (
        // Va dentro de la hoja de cobro: no es un formulario, para que Enter no cobre.
        <div className="grid gap-3">
          <TextField
            label="Código del cupón"
            hint="Diez letras y números, debajo del QR."
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={12}
            value={text}
            onChange={(e) => setText(e.target.value.toUpperCase())}
          />
          <Button
            className="justify-self-start"
            busy={busy}
            disabled={!readCard(text)}
            onClick={() => look(readCard(text)!)}
          >
            Buscar
          </Button>
        </div>
      ) : busy ? (
        <Skeleton className="h-24" />
      ) : (
        <Scanner
          key={error}
          read={readCard}
          aim="Apunta al QR del cupón"
          wrong="Ese QR no es de un cupón de Ruta Lojana"
          type="Escribir el código"
          onCode={look}
          onClose={() => setTyping(true)}
        />
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button variant="ghost" className="justify-self-start" onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}

/** Por qué no se puede usar un papel, o nada. */
export function whyNot(card: CouponCard) {
  if (card.offers.length === 0) return "Ese cupón no es de este negocio.";
  if (card.offers.every((o) => o.used)) return "Ese cupón ya se usó.";
  if (card.state === "expired") return "Ese cupón ya venció.";
  if (card.state === "cancelled") return "Ese cupón ya no vale.";
  return "";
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
