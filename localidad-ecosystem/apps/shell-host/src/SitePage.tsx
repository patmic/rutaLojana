import { runtimeConfig, type ModuleKey } from "@localidad/api-sdk";
import { buttonClass, cx, Toaster } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import { SignInSheet, useDesktop, useSession, type SiteSession } from "@localidad/site-kit";
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  Gift,
  LayoutGrid,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Hero } from "./Hero";
import { OrderTab } from "./OrderBar";
import { preloadModules, RemoteModule } from "./remotes";
import { Stars } from "./Stars";
import { useView, type View } from "./view";
import { Visit } from "./Visit";

/** Dentro del panel de la app, que ya trae su botón de volver y el mapa al lado. */
const embedded = window.parent !== window;
/** Lo que lleva al portal sale del marco. */
const portalTarget = embedded ? "_top" : undefined;

const viewModule: Record<View, ModuleKey> = {
  carta: "catalog",
  reservar: "reservations",
  premios: "loyalty",
  pedido: "orders",
};

const tabs: { key: Exclude<View, "pedido">; label: string; icon: LucideIcon }[] = [
  { key: "carta", label: "Carta", icon: UtensilsCrossed },
  { key: "reservar", label: "Reservar", icon: CalendarDays },
  { key: "premios", label: "Premios", icon: Gift },
];

export function SitePage({ session }: { session: SiteSession }) {
  useSession(session);
  const desktop = useDesktop();
  const { site } = session;
  const orders = session.has("orders");
  // Quien no recibe pedidos muestra lo que ofrece. Lo demás es igual en todos.
  const menu = orders ? "Carta" : "Catálogo";
  const shown = tabs
    .filter((t) => session.has(viewModule[t.key]))
    .map((t) => (t.key === "carta" && !orders ? { ...t, label: menu, icon: LayoutGrid } : t));
  const view = useView([...shown.map((t) => t.key), ...(orders ? (["pedido"] as const) : [])]);
  const visited = useVisited(view);
  useDemand(session, view);
  useTopOnChange(view);
  useEffect(() => preloadModules(session), [session]);
  useEffect(() => tellReady(session), [session]);

  // En computadora el pedido va al lado de la carta, siempre a la vista.
  const split = desktop && orders && (view === "carta" || view === "pedido");
  const home = view === "carta" || split;
  const names: Record<View, string> = {
    carta: menu,
    reservar: orders ? "Reserva tu mesa" : "Reserva tu visita",
    premios: "Tus premios",
    pedido: "Tu pedido",
  };
  const remote = (v: View) => (
    <RemoteModule moduleKey={viewModule[v]} name={names[v]} session={session} />
  );

  return (
    <div
      className={cx(
        "min-h-dvh pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10",
        embedded && !desktop ? "[--shell-header:0rem]" : "[--shell-header:3.75rem]",
      )}
    >
      {/* En la app, el nombre y la cuenta van arriba, fuera del marco. En pantalla
          ancha quedan las secciones, que en el celular van abajo. */}
      {(!embedded || desktop) && (
        <Header session={session} overHero={home}>
          <Tabs tabs={shown} view={view} session={session} />
        </Header>
      )}

      <main>
        {home && (
          <>
            <Hero session={session} menu={menu} />
            <Stars session={session} />
            {site.website_url && session.appUrl() === null && (
              <div className="mx-auto max-w-7xl px-4 pt-5">
                <a
                  href={site.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass("secondary", "md", "w-full lg:max-w-xl")}
                >
                  <ExternalLink aria-hidden="true" className="size-5" /> Abrir su página web
                </a>
              </div>
            )}
          </>
        )}
        <div
          className={cx(
            "mx-auto w-full px-4",
            home ? "pt-8 lg:pt-12" : "pt-6 lg:pt-10",
            split
              ? "grid max-w-7xl grid-cols-[minmax(0,1fr)_25rem] items-start gap-10"
              : "max-w-3xl",
          )}
        >
          {(home || visited.has("carta")) && session.has("catalog") && (
            <Section hidden={!home} title={menu} titleHidden>
              {session.has("promos") && (
                <RemoteModule moduleKey="promos" name="las promociones" session={session} quiet />
              )}
              <div id="lo-nuestro" className="scroll-mt-[calc(var(--shell-header)+1rem)]">
                {remote("carta")}
              </div>
            </Section>
          )}
          {orders && (split || visited.has("pedido")) && (
            <Section
              hidden={!split && view !== "pedido"}
              title={names.pedido}
              className={cx(
                split &&
                  "sticky top-[calc(var(--shell-header)+1.5rem)] max-h-[calc(100dvh-var(--shell-header)-3rem)] overflow-y-auto pb-2",
              )}
            >
              {remote("pedido")}
            </Section>
          )}
          {visited.has("reservar") && (
            <Section hidden={view !== "reservar"} title={names.reservar}>
              {remote("reservar")}
            </Section>
          )}
          {visited.has("premios") && (
            <Section hidden={view !== "premios"} title={names.premios}>
              {remote("premios")}
            </Section>
          )}
        </div>
        {home && <Visit session={session} />}
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-4 pt-12 text-center text-muted">
        {site.content.notice && <p className="mb-3">{site.content.notice}</p>}
        <Logo className="mx-auto mb-3 h-16 w-auto" />
        {site.display_name} es parte de{" "}
        <a
          className="font-semibold text-ink underline"
          href={runtimeConfig().portalUrl}
          target={portalTarget}
        >
          Ruta Lojana
        </a>
        {site.content.hero.image_url && site.content.hero.image_credit && (
          <p className="mt-3 text-xs">Foto: {site.content.hero.image_credit}</p>
        )}
      </footer>

      <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
        <div className="flex items-center border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          <div className="min-w-0 flex-1">
            <Tabs tabs={shown} view={view} session={session} />
          </div>
          {orders && <OrderTab session={session} current={view === "pedido"} />}
        </div>
      </div>
      <SignInSheet session={session} />
      <Toaster />
    </div>
  );
}

function Section({
  title,
  titleHidden,
  hidden,
  className,
  children,
}: {
  title: string;
  titleHidden?: boolean;
  hidden: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section hidden={hidden} aria-label={title} className={cx("min-w-0", className)}>
      <h2
        className={
          titleHidden ? "sr-only" : "mb-5 text-[clamp(2rem,8vw,2.75rem)] font-bold leading-[1.05]"
        }
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function Header({
  session,
  overHero,
  children,
}: {
  session: SiteSession;
  overHero: boolean;
  children: ReactNode;
}) {
  const { site, customer } = session;
  // Sobre la portada los botones flotan; al bajar aparece la barra con el nombre.
  const [passed, setPassed] = useState(false);
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setPassed(!e!.isIntersecting));
    observer.observe(mark.current!);
    return () => observer.disconnect();
  }, []);
  const solid = !overHero || passed;
  const inApp = !embedded && session.appUrl() === null;
  const pill = cx(
    "flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3.5 font-semibold transition-[transform,background-color] duration-150 ease-ui active:scale-[0.97]",
    solid ? "hover:bg-ink/5" : "bg-black/55 text-white",
  );
  return (
    <>
      <span ref={mark} aria-hidden="true" className="absolute top-[34svh] h-px w-px" />
      <header
        className={cx(
          "inset-x-0 top-0 z-30 transition-[background-color,border-color] duration-200",
          overHero ? "fixed" : "sticky",
          solid ? "border-b border-line bg-background" : "border-b border-transparent",
        )}
      >
        <div className="mx-auto flex h-(--shell-header) max-w-7xl items-center gap-2 px-2 lg:px-4">
          {inApp && (
            <a href={runtimeConfig().portalUrl} className={pill}>
              <ArrowLeft aria-hidden="true" className="size-5" /> Mapa
            </a>
          )}
          {!embedded && (
            <a
              href="#carta"
              className={cx(
                "line-clamp-2 min-w-0 flex-1 text-balance text-center font-heading font-bold leading-[1.2] transition-opacity duration-200 lg:flex-none lg:px-2 lg:text-left lg:text-xl",
                !solid && "pointer-events-none opacity-0",
              )}
              tabIndex={solid ? undefined : -1}
            >
              {site.display_name}
            </a>
          )}
          <div
            className={cx(
              "mx-auto hidden lg:block",
              !solid && "rounded-full bg-black/55 text-white",
            )}
          >
            {children}
          </div>
          {/* En la app, la cuenta ya está en la fila de arriba. */}
          {!embedded && (
            <Account session={session} className={pill} name={customer?.name.split(" ")[0]} />
          )}
        </div>
      </header>
    </>
  );
}

function Account({
  session,
  name,
  className,
}: {
  session: SiteSession;
  name?: string;
  className: string;
}) {
  const icon = <UserRound aria-hidden="true" className="size-5" />;
  const app = session.appUrl();
  if (name || app)
    return (
      <a
        href={app ?? `${runtimeConfig().portalUrl}#/yo`}
        target={portalTarget}
        className={className}
      >
        {icon}
        <span className="max-w-24 truncate">{name ?? "Entrar"}</span>
      </a>
    );
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        void session.requireCustomer("Usa tu cuenta para pedir, reservar y juntar premios.")
      }
    >
      {icon} Entrar
    </button>
  );
}

function Tabs({
  tabs: shown,
  view,
  session,
}: {
  tabs: typeof tabs;
  view: View;
  session: SiteSession;
}) {
  if (shown.length < 2) return null;
  const active = view;
  return (
    <nav aria-label="Secciones" className="flex lg:gap-1">
      {shown.map(({ key, label, icon: Icon }) => (
        <a
          key={key}
          // Desde el dominio propio, reservar y ganar premios pasa en la app.
          href={((key === "reservar" || key === "premios") && session.appUrl(key)) || `#${key}`}
          aria-current={key === active ? "page" : undefined}
          className={cx(
            "grid min-h-16 flex-1 content-center justify-items-center gap-0.5 text-sm font-semibold transition-transform duration-150 ease-ui active:scale-95 lg:min-h-11 lg:grid-flow-col lg:items-center lg:gap-2 lg:rounded-full lg:px-5 lg:text-base",
            key === active
              ? "text-ink lg:bg-primary lg:text-on-primary"
              : "text-muted lg:text-current lg:hover:bg-current/10",
          )}
        >
          <span
            className={cx(
              "rounded-full px-5 py-1 transition-colors duration-200 lg:p-0",
              key === active && "bg-primary text-on-primary lg:bg-transparent",
            )}
          >
            <Icon aria-hidden="true" className="size-6 lg:size-5" />
          </span>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** Lo visitado queda montado: al volver, cada sección sigue como estaba. */
function useVisited(view: View) {
  const visited = useRef(new Set<View>());
  visited.current.add(view);
  return visited.current;
}

function useTopOnChange(view: View) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scrollTo({ top: 0, behavior: "instant" });
  }, [view]);
}

/** Avisa a la app que la portada ya está pintada, con su letra y su foto. */
function tellReady(session: SiteSession) {
  if (!embedded) return;
  let live = true;
  const photo = document.querySelector<HTMLImageElement>("section img");
  const slow = new Promise((done) => setTimeout(done, 1500));
  const painted = Promise.all([
    document.fonts.load(`700 48px "${session.site.theme.fonts.heading}"`).catch(() => {}),
    photo?.decode().catch(() => {}),
  ]);
  void Promise.race([painted, slow]).then(() =>
    requestAnimationFrame(() => {
      if (live) window.parent.postMessage({ type: "rl:lista" }, "*");
    }),
  );
  return () => {
    live = false;
  };
}

/** Una visita por pestaña y, de cada sección, una sola cuenta. */
function useDemand(session: SiteSession, view: View) {
  const sent = useRef(new Set<string>());
  // La app prepara la página antes de abrirla: eso todavía no es una visita.
  const [seen, setSeen] = useState(!embedded);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === window.parent && (e.data as { type?: string } | null)?.type === "rl:visible")
        setSeen(true);
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);
  useEffect(() => {
    if (!seen) return;
    const once = (kind: "visit" | "reserve" | "loyalty") => {
      const key = `rl:visto:${session.tenantId}:${kind}`;
      if (sent.current.has(key) || sessionStorage.getItem(key)) return;
      sent.current.add(key);
      sessionStorage.setItem(key, "1");
      session.demand(kind);
    };
    try {
      once("visit");
      if (view === "reservar") once("reserve");
      if (view === "premios") once("loyalty");
    } catch {
      // Sin almacenamiento no se cuenta: mejor eso que contar de más.
    }
  }, [session, view, seen]);
}
