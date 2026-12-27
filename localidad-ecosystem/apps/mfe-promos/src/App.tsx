import { money, type Promotion } from "@localidad/api-sdk";
import { Button, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { Banner, MotionProvider, type BannerAnimation } from "@localidad/motion-kit";
import { useClient, useSession, type MfeProps, type SiteSession } from "@localidad/site-kit";
import { useState } from "react";
import "./styles.css";

export default function App({ session }: MfeProps) {
  const { customer } = useSession(session);
  const client = useClient(session, "mfe-promos");
  // Al entrar con su cuenta, el cliente recibe también los cupones.
  const promos = useAsync(
    async () => ({
      list: await client.get("/api/promos/current"),
      signedIn: !!customer,
    }),
    [client, customer?.access_token],
  );

  if (promos.error && !promos.data) return <LoadError error={promos.error} retry={promos.reload} />;
  if (!promos.data) return <Skeleton className="h-44" />;
  if (promos.data.list.length === 0)
    return <Empty title="No hay promociones por ahora">Vuelve pronto.</Empty>;
  const { list, signedIn } = promos.data;
  return (
    <MotionProvider motion={session.site.theme.motion}>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-2 md:px-0">
        {list.map((p, i) => (
          <li key={p.promotion_id} className="w-[86%] shrink-0 snap-center md:w-auto">
            <Banner
              animation={(p.banner.animation as BannerAnimation | undefined) ?? "fade"}
              index={i}
              className="h-full"
            >
              <PromoCard promo={p} session={session} signedIn={signedIn} />
            </Banner>
          </li>
        ))}
      </ul>
    </MotionProvider>
  );
}

function headline(p: Promotion) {
  if (p.kind === "percentage") return `${p.discount_value} % menos`;
  if (p.kind === "fixed_amount") return `${money(p.discount_value ?? 0)} menos`;
  return p.kind === "two_for_one" ? "2 × 1" : null;
}

const until = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long" });

interface PromoProps {
  promo: Promotion;
  session: SiteSession;
  signedIn: boolean;
}

function PromoCard({ promo, session, signedIn }: PromoProps) {
  const big = headline(promo);
  return (
    <article className="flex h-full flex-col gap-2 rounded-card bg-primary p-5 text-on-primary">
      {big && <p className="font-heading text-5xl font-bold leading-none">{big}</p>}
      <h3 className="text-2xl font-bold">{promo.title}</h3>
      <p className="text-lg">{promo.description}</p>
      <div className="mt-auto grid gap-3 pt-3">
        {promo.has_coupon &&
          (signedIn && !promo.coupon_code ? (
            <p>Este cupón no está disponible para tu cuenta.</p>
          ) : (
            <Coupon code={promo.coupon_code} session={session} />
          ))}
        <p>Hasta el {until.format(new Date(promo.ends_at))}</p>
      </div>
    </article>
  );
}

function Coupon({ code, session }: { code: string | null; session: SiteSession }) {
  const [copied, setCopied] = useState(false);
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
        try {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Sin permiso para copiar: el código sigue a la vista.
        }
      }}
    >
      <span className="text-xl font-bold tracking-wider">{code}</span>
      <span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
    </button>
  );
}
