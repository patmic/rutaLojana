import { directionsUrl, openState, whatsappUrl } from "@localidad/api-sdk";
import { cx, Lockup, Photo } from "@localidad/design-system";
import { LottiePlayer } from "@localidad/motion-kit/lottie";
import { Scene } from "@localidad/motion-kit/scene";
import { useHeroScroll } from "@localidad/motion-kit/scroll";
import type { SiteSession } from "@localidad/site-kit";
import { isDark, isVivid } from "@localidad/theme-templates";
import { ArrowDown, CalendarDays, ExternalLink, MessageCircle, Navigation } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Stars } from "./Stars";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lo que dura la bajada, y cuánto se espera a una carta que tarda en cargar. */
const GLIDE_MS = 900;
const FOLLOW_MS = 15_000;

/**
 * Baja a la carta aunque todavía esté cargando: le guarda una pantalla de alto para llegar de
 * una vez, y mientras aparece lo demás la mantiene arriba. Si la persona toca, manda ella.
 */
function toMenu() {
  const menu = document.getElementById("lo-nuestro");
  if (!menu) return;
  const start = performance.now();
  const go = () =>
    menu.scrollIntoView({
      behavior: calm() || performance.now() - start > GLIDE_MS ? "instant" : "smooth",
    });
  menu.style.minHeight = "100dvh";
  const grown = new ResizeObserver(go);
  grown.observe(document.body);
  const moves = ["touchstart", "pointerdown", "wheel", "keydown", "hashchange"];
  const stop = () => {
    grown.disconnect();
    clearTimeout(timer);
    for (const m of moves) removeEventListener(m, stop);
  };
  const timer = setTimeout(stop, FOLLOW_MS);
  for (const m of moves) addEventListener(m, stop, { passive: true });
  go();
}

/**
 * La portada: una pantalla completa con todo lo importante. Un negocio de color
 * fuerte pone su color debajo de la foto; los demás escriben sobre ella.
 */
export function Hero({ session, menu }: { session: SiteSession; menu: string }) {
  const { site } = session;
  const { hero } = site.content;
  const ref = useRef<HTMLElement>(null);
  useHeroScroll(ref, site.theme.motion);
  const state = openState(site.opening_hours);
  const { colors } = site.theme;
  const block = !!hero.image_url && isVivid(colors.background) && !isDark(colors.background);
  const straight = parseFloat(site.theme.radius) < 0.3;
  const inApp = session.appUrl() === null;
  return (
    <section
      ref={ref}
      aria-label={site.display_name}
      className={cx(
        "relative isolate flex h-[calc(100svh-var(--shell-tabs))] min-h-[31rem] flex-col justify-end overflow-hidden",
        block
          ? "bg-background text-ink"
          : hero.image_url
            ? "bg-black text-white"
            : isDark(colors.background)
              ? "bg-background text-ink"
              : "bg-primary text-on-primary",
      )}
    >
      {hero.image_url ? (
        <div
          className={cx(
            "-z-10 overflow-hidden",
            // Con color propio, la foto ocupa lo que deja libre el texto.
            block ? "relative -mb-9 min-h-0 flex-1" : "absolute inset-0",
          )}
          style={
            block
              ? {
                  clipPath: straight
                    ? "polygon(0 0, 100% 0, 100% calc(100% - 3.25rem), 0 calc(100% - 0.5rem))"
                    : "ellipse(115% 100% at 50% 0)",
                }
              : undefined
          }
        >
          <div data-depth="0.18" className="hero-photo absolute inset-0">
            <Photo url={hero.image_url} eager className="size-full object-cover" />
          </div>
          {!block && (
            <span className="absolute inset-0 bg-linear-to-t from-black/92 via-black/45 via-52% to-black/15" />
          )}
        </div>
      ) : (
        <Mountains />
      )}
      {site.theme.scene && !block && (
        <Scene kind={site.theme.scene} className="absolute inset-0 -z-10 size-full" />
      )}
      <div
        data-hero-copy
        className={cx(
          "mx-auto grid w-full max-w-7xl grid-cols-1 gap-3 px-4 pb-3 lg:pb-14 [&>*]:max-w-2xl",
          block && "pt-13",
        )}
      >
        {site.theme.motion.lottie && (
          <LottiePlayer src={site.theme.motion.lottie} className="size-20" />
        )}
        <Lockup
          text={site.display_name}
          height={(screen) => Math.max(76, Math.min(screen * 0.25, 260))}
          className={cx(!block && hero.image_url && "text-white", "mb-1")}
        />
        {(hero.subtitle || hero.title) && (
          <p className="line-clamp-2 max-w-md text-pretty text-[1.05rem] leading-snug lg:text-xl">
            {hero.subtitle || hero.title}
          </p>
        )}
        {state && (
          <p className="flex items-center gap-2 text-[0.95rem] font-semibold">
            <span
              aria-hidden="true"
              className={cx(
                "size-2.5 rounded-full",
                state.open ? "open-dot bg-green-500" : "border-2 border-current",
              )}
            />
            {state.text}
          </p>
        )}
        <div className="mt-1 flex gap-2.5">
          <button
            type="button"
            onClick={toMenu}
            className={cx(action, "bg-primary text-on-primary")}
          >
            {session.has("orders") ? "Ver la carta" : `Ver ${menu.toLowerCase()}`}
            <ArrowDown aria-hidden="true" className="size-5" />
          </button>
          {session.has("reservations") && (
            <a
              href={session.appUrl("reservar") ?? "#reservar"}
              className={cx(action, "border-[1.5px] border-current")}
            >
              <CalendarDays aria-hidden="true" className="size-5" /> Reservar
            </a>
          )}
        </div>
        <Stars session={session} />
        <div className="-mx-1 flex justify-between gap-1 text-[0.86rem] font-semibold sm:justify-start sm:gap-6">
          {site.latitude !== null && site.longitude !== null && (
            <Quick
              href={directionsUrl({ latitude: site.latitude, longitude: site.longitude })}
              icon={<Navigation />}
              onClick={() => session.demand("directions")}
            >
              Cómo llegar
            </Quick>
          )}
          {site.contact_phone && (
            <Quick
              href={whatsappUrl(site.contact_phone)}
              icon={<MessageCircle />}
              onClick={() => session.demand("whatsapp")}
            >
              WhatsApp
            </Quick>
          )}
          {site.website_url && inApp && (
            <Quick href={site.website_url} icon={<ExternalLink />}>
              Su web
            </Quick>
          )}
        </div>
      </div>
    </section>
  );
}

const action =
  "press flex min-h-12 min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-base font-semibold sm:flex-none sm:min-w-44";

function Quick({
  href,
  icon,
  onClick,
  children,
}: {
  href: string;
  icon: ReactNode;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
      className="press flex min-h-11 items-center gap-1 whitespace-nowrap px-1 [&_svg]:size-4.5"
    >
      {icon}
      {children}
    </a>
  );
}

/** Montañas de Loja: tres capas que se separan al desplazarse. */
function Mountains() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 320"
      preserveAspectRatio="none"
      className="absolute inset-x-0 bottom-0 -z-10 h-3/5 w-full"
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
      <path
        fill="currentColor"
        opacity=".10"
        d="M0 300 240 262l220 34 260-44 230 40 250-30v60H0Z"
      />
    </svg>
  );
}
