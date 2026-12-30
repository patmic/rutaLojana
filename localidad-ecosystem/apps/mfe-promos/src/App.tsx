import { money, type Promotion } from "@localidad/api-sdk";
import { Button, toast, useAsync } from "@localidad/design-system";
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

  const settled = !!promos.data || !!promos.error;
  useEffect(() => {
    if (settled) onReady?.();
  }, [settled, onReady]);

  // Acompaña a la carta: sin promociones o sin señal, no ocupa espacio.
  if (!promos.data?.length) return null;
  const alone = promos.data.length === 1;
  return (
    <MotionProvider motion={session.site.theme.motion}>
      <ul
        aria-label="Promociones"
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        {promos.data.map((p, i) => (
          <li
            key={p.promotion_id}
            className={alone ? "w-full" : "w-[86%] max-w-md shrink-0 snap-center"}
          >
            <Banner
              animation={(p.banner.animation as BannerAnimation | undefined) ?? "fade"}
              index={i}
              className="h-full"
            >
              <PromoCard promo={p} session={session} />
            </Banner>
          </li>
        ))}
      </ul>
    </MotionProvider>
  );
}

function headline(p: Promotion) {
  if (p.kind === "percentage") return `${p.discount_value} % menos`;
  if (p.kind === "fixed_amount") {
    return `${money(p.discount_value ?? 0).replace(/[.,]00$/, "")} menos`;
  }
  return p.kind === "two_for_one" ? "2 × 1" : null;
}

const until = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long" });

function PromoCard({ promo, session }: { promo: Promotion; session: SiteSession }) {
  const big = headline(promo);
  return (
    <article className="flex h-full flex-col rounded-card bg-ink p-5 text-background">
      {big && <p className="mb-2 font-heading text-3xl font-bold leading-none">{big}</p>}
      <h3 className="text-xl font-bold leading-tight">{promo.title}</h3>
      <p className="mt-1">{promo.description}</p>
      <p className="mt-1 opacity-90">Hasta el {until.format(new Date(promo.ends_at))}</p>
      {promo.has_coupon && (
        <div className="mt-auto grid pt-4">
          <Coupon code={promo.coupon_code} session={session} />
        </div>
      )}
    </article>
  );
}

function Coupon({ code, session }: { code: string | null; session: SiteSession }) {
  if (!code) {
    return (
      <Button
        variant="secondary"
        onClick={() => void session.requireCustomer("Entra para ver tu cupón.")}
      >
        Ver cupón
      </Button>
    );
  }
  return (
    <button
      type="button"
      className="flex min-h-12 items-center justify-between gap-3 rounded-control border-2 border-dashed border-current px-4 text-left"
      onClick={async () => {
        // Queda escrito en su pedido, aunque el navegador no deje copiar.
        saveCoupon(session.site.tenant_id, code);
        try {
          await navigator.clipboard.writeText(code);
        } catch {
          // Sin permiso para copiar: el código sigue a la vista.
        }
        toast(session.has("orders") ? "Listo: va en tu próximo pedido" : "Cupón copiado");
      }}
    >
      <span className="text-xl font-bold tracking-wider">{code}</span>
      <span>{session.has("orders") ? "Usar" : "Copiar"}</span>
    </button>
  );
}
