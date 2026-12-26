import {
  directionsUrl,
  money,
  runtimeConfig,
  whatsappUrl,
  type ModuleKey,
} from "@localidad/api-sdk";
import { buttonClass, cx } from "@localidad/design-system";
import { LottiePlayer } from "@localidad/motion-kit/lottie";
import { useHeroScroll } from "@localidad/motion-kit/scroll";
import { SignInSheet, useSession, type SiteSession } from "@localidad/site-kit";
import {
  CalendarDays,
  LogOut,
  MapPin,
  MessageCircle,
  ShoppingBag,
  Tag,
  User,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RemoteModule } from "./remotes";

const icons: Record<ModuleKey, LucideIcon> = {
  catalog: UtensilsCrossed,
  promos: Tag,
  reservations: CalendarDays,
  orders: ShoppingBag,
};
const shortNames: Record<ModuleKey, string> = {
  catalog: "Carta",
  promos: "Promos",
  reservations: "Reservas",
  orders: "Pedido",
};

export function SitePage({ session }: { session: SiteSession }) {
  useSession(session);
  const { site, customer, cart } = session;
  const active = useActiveSection(site.modules.map((m) => m.key));
  const items = cart.reduce((n, l) => n + l.quantity, 0);
  const total = cart.reduce((n, l) => n + l.quantity * l.price, 0);

  return (
    <div className="pb-24 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-line bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
          <a href="#inicio" className="mr-auto truncate font-heading text-xl font-bold">
            {site.display_name}
          </a>
          <nav aria-label="Secciones" className="hidden gap-1 md:flex">
            {site.modules.map((m) => (
              <a
                key={m.key}
                href={`#${m.key}`}
                aria-current={active === m.key || undefined}
                className={buttonClass("ghost", "sm", active === m.key ? "bg-ink/8" : "")}
              >
                {shortNames[m.key]}
                {m.key === "orders" && items > 0 && <span className="tabular-nums">({items})</span>}
              </a>
            ))}
          </nav>
          {customer ? (
            <button
              type="button"
              onClick={() => session.signOut()}
              className={buttonClass("secondary", "sm", "min-h-11")}
              aria-label={`Cerrar la sesión de ${customer.name}`}
            >
              <span className="max-w-28 truncate">{customer.name.split(" ")[0]}</span>
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                void session.requireCustomer(
                  "Usa tu cuenta para pedir, reservar y ver tus cupones.",
                )
              }
              className={buttonClass("secondary", "sm", "min-h-11")}
            >
              <User className="size-4" aria-hidden="true" /> Entrar
            </button>
          )}
        </div>
      </header>

      <Hero session={session} />

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-14 px-4 py-10">
        {site.modules.map((m) => (
          <section
            key={m.key}
            id={m.key}
            aria-labelledby={`${m.key}-titulo`}
            className="min-w-0 scroll-mt-20"
          >
            <h2 id={`${m.key}-titulo`} className="mb-4 text-3xl font-bold">
              {m.name}
            </h2>
            <RemoteModule moduleKey={m.key} name={m.name} session={session} />
          </section>
        ))}
        <Location session={session} />
      </main>

      <footer className="border-t border-line px-4 py-8 text-center text-muted">
        <p>
          {site.display_name} es parte de{" "}
          <a className="font-semibold text-ink underline" href={runtimeConfig().portalUrl}>
            Ruta Lojana
          </a>
        </p>
      </footer>

      {items > 0 && session.has("orders") && active !== "orders" && (
        <a
          href="#orders"
          className={buttonClass(
            "primary",
            "md",
            "fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 shadow-lg md:inset-x-auto md:bottom-6 md:right-6",
          )}
        >
          <span className="mr-auto">Ver pedido ({items})</span>
          <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
        </a>
      )}

      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {site.modules.map((m) => {
          const Icon = icons[m.key];
          return (
            <a
              key={m.key}
              href={`#${m.key}`}
              aria-current={active === m.key || undefined}
              className={cx(
                "relative grid min-h-16 flex-1 content-center justify-items-center gap-1 text-sm font-semibold",
                active === m.key ? "text-ink" : "text-muted",
              )}
            >
              <span
                className={cx(
                  "rounded-full px-4 py-0.5",
                  active === m.key && "bg-primary text-on-primary",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              {shortNames[m.key]}
              {m.key === "orders" && items > 0 && (
                <span className="absolute right-[calc(50%-1.9rem)] top-1 grid size-5 place-items-center rounded-full bg-ink text-xs text-background">
                  {items}
                  <span className="sr-only"> productos</span>
                </span>
              )}
            </a>
          );
        })}
      </nav>
      <SignInSheet session={session} />
    </div>
  );
}

function Hero({ session }: { session: SiteSession }) {
  const { site } = session;
  const { hero } = site.content;
  const ref = useRef<HTMLElement>(null);
  useHeroScroll(ref, site.theme.motion);
  const first = site.modules[0];
  return (
    <section id="inicio" ref={ref} className="relative overflow-hidden bg-primary text-on-primary">
      {/* Montañas de Loja: tres capas que se separan al desplazarse. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 320"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-3/5 w-full"
      >
        <path
          data-depth="0.35"
          fill="currentColor"
          opacity=".10"
          d="M0 190 160 90l130 80L470 40l190 140L830 80l170 110 200-120v250H0Z"
        />
        <path
          data-depth="0.2"
          fill="currentColor"
          opacity=".12"
          d="M0 250 210 150l170 90L560 130l220 120 180-90 240 100v60H0Z"
        />
        <path fill="var(--rl-background)" d="M0 300 240 262l220 34 260-44 230 40 250-30v60H0Z" />
      </svg>
      <div
        data-hero-copy
        className="relative mx-auto grid max-w-5xl gap-5 px-4 pb-28 pt-14 md:pb-40 md:pt-24"
      >
        {site.theme.motion.lottie && (
          <LottiePlayer src={site.theme.motion.lottie} className="size-28" />
        )}
        <h1 className="max-w-3xl text-5xl font-bold leading-[1.05] md:text-7xl">{hero.title}</h1>
        {hero.subtitle && <p className="max-w-xl text-xl">{hero.subtitle}</p>}
        <div className="flex flex-wrap gap-3">
          {first && (
            <a href={`#${first.key}`} className={buttonClass("secondary")}>
              Ver {shortNames[first.key].toLowerCase()}
            </a>
          )}
          {site.contact_phone && (
            <a
              href={whatsappUrl(
                site.contact_phone,
                `Hola, vi ${site.display_name} en Ruta Lojana.`,
              )}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("ghost", "md", "border border-current text-on-primary")}
            >
              <MessageCircle className="size-5" aria-hidden="true" /> WhatsApp
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function Location({ session }: { session: SiteSession }) {
  const { address, latitude, longitude, display_name } = session.site;
  if (!address && latitude === null) return null;
  return (
    <section
      aria-labelledby="ubicacion"
      className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface p-5"
    >
      <div className="flex gap-3">
        <MapPin className="mt-1 size-6 shrink-0" aria-hidden="true" />
        <div>
          <h2 id="ubicacion" className="text-xl font-bold">
            Visítanos
          </h2>
          <p className="text-muted">{address || display_name}</p>
        </div>
      </div>
      {latitude !== null && longitude !== null && (
        <a
          className={buttonClass()}
          href={directionsUrl({ latitude, longitude })}
          target="_blank"
          rel="noreferrer"
        >
          Cómo llegar
        </a>
      )}
    </section>
  );
}

function useActiveSection(keys: string[]) {
  const [active, setActive] = useState<string>();
  const list = keys.join();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(e.target.id);
          else setActive((current) => (current === e.target.id ? undefined : current));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const key of list.split(",")) {
      const el = document.getElementById(key);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [list]);
  return active;
}
