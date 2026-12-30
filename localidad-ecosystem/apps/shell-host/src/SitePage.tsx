import { runtimeConfig, type ModuleKey } from "@localidad/api-sdk";
import { cx, Toaster } from "@localidad/design-system";
import { SignInSheet, useDesktop, useSession, type SiteSession } from "@localidad/site-kit";
import {
  ArrowLeft,
  CalendarDays,
  Gift,
  LayoutGrid,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, Title } from "./Bar";
import { embedded, goBack, portalTarget, useStage } from "./embed";
import { Hero } from "./Hero";
import { OrderPill } from "./OrderBar";
import { OrderLayer } from "./OrderLayer";
import { PlaceButton, SiteSheets } from "./PlaceSheet";
import { preloadModules, RemoteModule, saveData, whenIdle } from "./remotes";
import { useBehind, usePlaceInPage, useView, type View } from "./view";
import { Visit } from "./Visit";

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
  const { seen, room } = useStage();
  const [visited, warm] = useVisited(view);
  useDemand(session, view, seen);
  useEffect(() => tellReady(session), [session]);
  // La app prepara varias páginas a la vez. Lo que no se ve al abrir llega cuando ya la miran.
  useEffect(() => {
    if (!seen || saveData()) return;
    return whenIdle(() => {
      preloadModules(session);
      warm(...shown.map((t) => t.key));
    }, 2500);
  }, [session, seen]);
  // El pedido queda listo desde que hay algo en él: la primera vez abre sin parpadear.
  const busy = orders && (session.items > 0 || !!session.buyer);
  useEffect(() => {
    if (seen && busy) return whenIdle(() => warm("pedido"), 600);
  }, [seen, busy]);

  // En computadora el pedido va al lado de la carta, siempre a la vista.
  const split = desktop && orders && (view === "carta" || view === "pedido");
  // En el celular se abre encima, y lo que había detrás sigue en su sitio.
  const [behind, closeOrder] = useBehind(view);
  const page = split ? "carta" : behind;
  const home = page === "carta";
  usePlaceInPage(page);
  const layered = orders && !split && visited.has("pedido");
  const covered = layered && view === "pedido";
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
    <div className="min-h-dvh overflow-x-clip has-[.order-pill]:[--shell-float:4.25rem] pb-[calc(var(--shell-tabs)+env(safe-area-inset-bottom))] [--shell-header:3.5rem] [--shell-tabs:3.5rem] lg:[--shell-header:3.75rem] lg:[--shell-tabs:0rem]">
      <div inert={covered}>
        {desktop ? (
          <Header session={session} overHero={home} room={room}>
            <Tabs tabs={shown} view={page} session={session} />
          </Header>
        ) : (
          <Bar
            session={session}
            overHero={home}
            back={embedded || session.appUrl() === null}
            room={room}
          />
        )}
      </div>

      <main inert={covered}>
        {home && <Hero session={session} menu={menu} />}
        <div
          className={cx(
            "mx-auto w-full px-4",
            home
              ? "pt-3 lg:pt-16"
              : "pt-[calc(var(--shell-header)+1.25rem)] pb-[calc(2.5rem+var(--shell-float,0rem))]",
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
              <div id="lo-nuestro" className="scroll-mt-(--shell-header) snap-start">
                {remote("carta")}
              </div>
            </Section>
          )}
          {split && (
            <Section
              title={names.pedido}
              scrolls
              className="sticky top-[calc(var(--shell-header)+1.5rem)] max-h-[calc(100dvh-var(--shell-header)-3rem)] overflow-y-auto pb-2"
            >
              {remote("pedido")}
            </Section>
          )}
          {visited.has("reservar") && (
            <Section hidden={page !== "reservar"} title={names.reservar}>
              {remote("reservar")}
            </Section>
          )}
          {visited.has("premios") && (
            <Section hidden={page !== "premios"} title={names.premios}>
              {remote("premios")}
            </Section>
          )}
        </div>
        {home && <Visit session={session} />}
      </main>

      <div inert={covered} className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
        {orders && (
          <div className="pointer-events-none absolute inset-x-4 bottom-full mb-3 flex justify-center">
            <OrderPill session={session} live={seen && !visited.has("pedido")} />
          </div>
        )}
        <div className="border-t border-line bg-background pb-[env(safe-area-inset-bottom)]">
          <Tabs tabs={shown} view={page} session={session} />
        </div>
      </div>
      {layered && (
        <OrderLayer open={covered} title={names.pedido} room={room} onClose={closeOrder}>
          {remote("pedido")}
        </OrderLayer>
      )}
      <SiteSheets session={session} />
      <SignInSheet session={session} />
      <Toaster />
    </div>
  );
}

function Section({
  title,
  titleHidden,
  hidden,
  scrolls,
  className,
  children,
}: {
  title: string;
  titleHidden?: boolean;
  hidden?: boolean;
  /** Se mueve aparte de la página. */
  scrolls?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      hidden={hidden}
      aria-label={title}
      data-scroll={scrolls || undefined}
      className={cx("min-w-0", className)}
    >
      {titleHidden ? <h2 className="sr-only">{title}</h2> : <Title className="mb-5">{title}</Title>}
      {children}
    </section>
  );
}

function Header({
  session,
  overHero,
  room,
  children,
}: {
  session: SiteSession;
  overHero: boolean;
  room: number;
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
  const inApp = embedded || session.appUrl() === null;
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
        <div
          className="mx-auto flex h-(--shell-header) max-w-[90rem] items-center gap-2 px-4"
          style={{ paddingRight: room ? `${room}px` : undefined }}
        >
          {inApp && (
            <button type="button" onClick={goBack} className={pill}>
              <ArrowLeft aria-hidden="true" className="size-5" />
              <span className="whitespace-nowrap">Ruta Lojana</span>
            </button>
          )}
          {
            <a
              href="#carta"
              className={cx(
                "min-w-0 truncate px-2 font-heading text-2xl leading-[1.1] transition-opacity duration-200",
                !solid && "pointer-events-none opacity-0",
              )}
              tabIndex={solid ? undefined : -1}
            >
              {site.display_name}
            </a>
          }
          {session.manyPlaces && (
            <PlaceButton
              session={session}
              floating={!solid}
              className={cx(
                "max-w-64 shrink-0",
                solid && "min-h-11 rounded-full border border-line px-3.5",
              )}
            />
          )}
          <div
            className={cx(
              "mx-auto hidden lg:block",
              !solid && "rounded-full bg-black/55 text-white",
            )}
          >
            {children}
          </div>
          {/* En la app, la cuenta ya está en la esquina del mapa. */}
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
          // Tocar la sección en la que ya se está la lleva al principio.
          onClick={() => key === active && scrollTo({ top: 0, behavior: "smooth" })}
          className={cx(
            "press grid min-h-(--shell-tabs) flex-1 content-center justify-items-center gap-0.5 text-[0.75rem] font-semibold lg:min-h-11 lg:grid-flow-col lg:items-center lg:gap-2 lg:rounded-full lg:px-5 lg:text-base",
            key === active
              ? "text-primary lg:bg-primary lg:text-on-primary"
              : "text-muted lg:text-current lg:hover:bg-current/10",
          )}
        >
          <Icon
            aria-hidden="true"
            className={cx(
              "size-6 transition-transform duration-300 ease-ui lg:size-5",
              key === active && "-translate-y-0.5 lg:translate-y-0",
            )}
            strokeWidth={key === active ? 2.4 : 2}
          />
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
  const [, draw] = useState(0);
  /** Monta secciones sin mostrarlas, para que abran ya cargadas. */
  const warm = useCallback((...views: View[]) => {
    const before = visited.current.size;
    for (const v of views) visited.current.add(v);
    if (visited.current.size > before) draw((n) => n + 1);
  }, []);
  return [visited.current, warm] as const;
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
      if (live)
        window.parent.postMessage(
          { type: "rl:lista", color: session.site.theme.colors.background },
          "*",
        );
    }),
  );
  return () => {
    live = false;
  };
}

/** Una visita por pestaña y, de cada sección, una sola cuenta. */
function useDemand(session: SiteSession, view: View, seen: boolean) {
  const sent = useRef(new Set<string>());
  // La app prepara la página antes de abrirla: eso todavía no es una visita.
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
