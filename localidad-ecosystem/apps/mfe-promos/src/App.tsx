import { money, type Coupon as ClaimedCoupon, type Promotion } from "@localidad/api-sdk";
import { Button, toast, useAction, useAsync } from "@localidad/design-system";
import { Banner, MotionProvider, type BannerAnimation } from "@localidad/motion-kit";
import {
  saveCoupon,
  useClient,
  useSession,
  type MfeProps,
  type SiteSession,
} from "@localidad/site-kit";
import { useEffect } from "react";
import "./styles.css";

export default function App({ session, onReady }: MfeProps) {
  const { customer } = useSession(session);
  const client = useClient(session, "mfe-promos");
  // Al entrar con su cuenta, el cliente recibe también los cupones.
  const promos = useAsync(
    () => client.get("/api/promos/current"),
    [client, customer?.access_token],
  );

  const claims = useAsync(
    () =>
      customer && session.has("orders")
        ? client.get("/api/orders/coupons/mine").catch((): ClaimedCoupon[] => [])
        : Promise.resolve([]),
    [client, customer?.access_token],
  );
  const claim = async (p: Promotion) => {
    // Con la sesión recién abierta, el cliente de antes no lleva la cuenta: se pide uno nuevo.
    if (!session.has("orders")) return;
    const got = await session
      .client("mfe-promos")
      .post("/api/orders/coupons/mine", { promotion_id: p.promotion_id });
    // Va escrito también en su próximo pedido, para que lo vea ahí.
    if (got.state === "free") saveCoupon(session.site.tenant_id, got.code);
    await claims.reload();
    toast("El cupón es tuyo");
  };

  const settled = !!promos.data || !!promos.error;
  useEffect(() => {
    if (settled) onReady?.();
  }, [settled, onReady]);

  // Los que guardó de un papel impreso: no están entre las promociones de la página.
  const printed = claims.data?.filter((c) => c.offer_id && c.state === "free") ?? [];
  // Acompaña a la carta: sin promociones o sin señal, no ocupa espacio.
  if (!promos.data?.length && !printed.length) return null;
  const shown = promos.data ?? [];
  const alone = shown.length + printed.length === 1;
  return (
    <MotionProvider motion={session.site.theme.motion}>
      <ul
        aria-label="Promociones"
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        {printed.map((c, i) => (
          <li
            key={c.coupon_id}
            className={alone ? "w-full" : "w-[86%] max-w-md shrink-0 snap-center"}
          >
            <Banner animation="fade" index={i} className="h-full">
              <article className="flex h-full flex-col rounded-card bg-ink p-5 text-background">
                <p className="text-sm font-semibold opacity-90">Tu cupón</p>
                <h3 className="font-heading text-2xl font-bold leading-tight">{c.title}</h3>
                <p className="mt-1">Se descuenta al pagar: muestra tu QR.</p>
                <p className="mt-1 opacity-90">Hasta el {until.format(new Date(c.expires_at))}</p>
              </article>
            </Banner>
          </li>
        ))}
        {shown.map((p, i) => (
          <li
            key={p.promotion_id}
            className={alone ? "w-full" : "w-[86%] max-w-md shrink-0 snap-center"}
          >
            <Banner
              animation={(p.banner.animation as BannerAnimation | undefined) ?? "fade"}
              index={i}
              className="h-full"
            >
              <PromoCard
                promo={p}
                session={session}
                mine={claims.data?.find((c) => c.promotion_id === p.promotion_id)}
                onClaim={() => claim(p)}
              />
            </Banner>
          </li>
        ))}
      </ul>
    </MotionProvider>
  );
}

function headline(p: Promotion) {
  if (p.kind === "percentage" && p.discount_value === 100 && p.product_name) return "Gratis";
  if (p.kind === "percentage") return `${p.discount_value} % menos`;
  if (p.kind === "fixed_amount") {
    return `${money(p.discount_value ?? 0).replace(/[.,]00$/, "")} menos`;
  }
  return p.kind === "two_for_one" ? "2 × 1" : null;
}

const until = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long" });

function PromoCard({
  promo,
  ...coupon
}: {
  promo: Promotion;
  session: SiteSession;
  mine?: ClaimedCoupon;
  onClaim: () => Promise<void>;
}) {
  const big = headline(promo);
  const dish = promo.product_name;
  return (
    <article className="flex h-full flex-col rounded-card bg-ink p-5 text-background">
      {big && <p className="mb-2 font-heading text-3xl font-bold leading-none">{big}</p>}
      <h3 className="text-xl font-bold leading-tight">{promo.title}</h3>
      {dish && (
        <p className="mt-1 font-semibold">
          En {promo.one_unit && promo.kind !== "two_for_one" ? "1 " : ""}
          {dish}
        </p>
      )}
      <p className="mt-1">{promo.description}</p>
      <p className="mt-1 opacity-90">Hasta el {until.format(new Date(promo.ends_at))}</p>
      {promo.has_coupon && promo.kind !== "announcement" && (
        <div className="mt-auto grid pt-4">
          <Coupon promo={promo} {...coupon} />
        </div>
      )}
    </article>
  );
}

function Coupon({
  promo,
  session,
  mine,
  onClaim,
}: {
  promo: Promotion;
  session: SiteSession;
  /** El suyo, si ya lo reclamó. */
  mine?: ClaimedCoupon;
  onClaim: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const code = promo.coupon_code;
  // Sin pedidos en la app no hay cuenta donde descontarlo: se muestra para decirlo en la caja.
  if (code && !session.has("orders"))
    return <p className="text-xl font-bold tracking-wider">{code}</p>;
  if (mine?.state === "used") return <p className="font-semibold">Ya usaste este cupón</p>;
  if (mine)
    return (
      <p
        role="status"
        className="rounded-control border-2 border-dashed border-current px-4 py-2.5 leading-snug"
      >
        <strong className="block text-xl tracking-wider">{mine.code}</strong>
        {mine.state === "applied"
          ? "Ya está descontado en tu pedido"
          : "Es tuyo. Se descuenta al pagar: muestra tu QR"}
      </p>
    );
  return (
    <div className="grid gap-2">
      <Button
        variant="secondary"
        busy={busy}
        onClick={async () => {
          if (!(await session.requireCustomer("Entra para reclamar tu cupón."))) return;
          void run(onClaim);
        }}
      >
        {session.has("orders") ? "Reclamar cupón" : "Ver cupón"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
