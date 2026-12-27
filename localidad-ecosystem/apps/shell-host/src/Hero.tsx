import { directionsUrl, openState, whatsappUrl } from "@localidad/api-sdk";
import { cx, Photo } from "@localidad/design-system";
import { LottiePlayer } from "@localidad/motion-kit/lottie";
import { Scene } from "@localidad/motion-kit/scene";
import { useHeroScroll } from "@localidad/motion-kit/scroll";
import type { SiteSession } from "@localidad/site-kit";
import { isDark } from "@localidad/theme-templates";
import { MessageCircle, Navigation, Phone } from "lucide-react";
import { useRef, type ReactNode } from "react";

export function Hero({ session }: { session: SiteSession }) {
  const { site } = session;
  const { hero } = site.content;
  const ref = useRef<HTMLElement>(null);
  useHeroScroll(ref, site.theme.motion);
  const state = openState(site.opening_hours);
  const place =
    site.latitude !== null && site.longitude !== null
      ? { latitude: site.latitude, longitude: site.longitude }
      : null;
  return (
    <section
      ref={ref}
      aria-label={site.display_name}
      style={{ viewTransitionName: "portada" }}
      className={cx(
        "relative isolate flex h-[58svh] max-h-[34rem] min-h-[27rem] items-end overflow-hidden",
        hero.image_url
          ? "bg-black text-white"
          : // Las brasas y las luces de la ciudad se ven sobre lo oscuro.
            isDark(site.theme.colors.background)
            ? "bg-background text-ink"
            : "bg-primary text-on-primary",
      )}
    >
      {hero.image_url ? (
        <>
          <span data-depth="0.25" className="absolute inset-0 -z-10">
            <Photo url={hero.image_url} eager className="size-full object-cover" />
          </span>
          {/* Sombra para que el texto se lea sobre cualquier foto. */}
          <span className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/45 via-55% to-black/15" />
        </>
      ) : (
        <Mountains />
      )}
      {site.theme.scene && (
        <Scene kind={site.theme.scene} className="absolute inset-0 -z-10 size-full" />
      )}
      <div data-hero-copy className="mx-auto w-full max-w-7xl px-4 pb-6 pt-20 lg:pb-10">
        {site.theme.motion.lottie && (
          <LottiePlayer src={site.theme.motion.lottie} className="size-24" />
        )}
        <h1 className="max-w-4xl text-[clamp(2.5rem,11vw,5.25rem)] font-bold leading-[0.98]">
          {site.display_name}
        </h1>
        {(hero.subtitle || hero.title) && (
          <p className="mt-3 max-w-xl text-xl leading-snug">{hero.subtitle || hero.title}</p>
        )}
        {state && (
          <p className="mt-3 flex items-center gap-2.5 font-semibold">
            <span
              aria-hidden="true"
              className={cx(
                "size-3 rounded-full ring-2 ring-white/70",
                state.open ? "bg-green-500" : "bg-neutral-500",
              )}
            />
            {state.text}
          </p>
        )}
        <div className="mt-5 flex gap-2">
          {place && (
            <Action href={directionsUrl(place)} onClick={() => session.demand("directions")}>
              <Navigation aria-hidden="true" className="size-5" /> Cómo llegar
            </Action>
          )}
          {site.contact_phone && (
            <>
              <Action
                href={whatsappUrl(
                  site.contact_phone,
                  `Hola, vi ${site.display_name} en Ruta Lojana.`,
                )}
                onClick={() => session.demand("whatsapp")}
              >
                <MessageCircle aria-hidden="true" className="size-5" /> WhatsApp
              </Action>
              <Action href={`tel:${site.contact_phone.replace(/[^\d+]/g, "")}`}>
                <Phone aria-hidden="true" className="size-5" /> Llamar
              </Action>
            </>
          )}
        </div>
        {hero.image_url && hero.image_credit && (
          <p className="mt-4 text-xs opacity-75">Foto: {hero.image_credit}</p>
        )}
      </div>
    </section>
  );
}

function Action({
  href,
  onClick,
  children,
}: {
  href: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className="flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-control bg-white px-1 py-2 text-center text-[0.95rem] font-semibold leading-tight text-neutral-900 transition-transform duration-150 ease-ui active:scale-[0.97] sm:flex-none sm:flex-row sm:gap-2 sm:rounded-full sm:px-5 sm:text-base"
    >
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
