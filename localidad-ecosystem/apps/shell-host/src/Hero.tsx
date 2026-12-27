import { openState } from "@localidad/api-sdk";
import { cx, Photo } from "@localidad/design-system";
import { LottiePlayer } from "@localidad/motion-kit/lottie";
import { Scene } from "@localidad/motion-kit/scene";
import { useHeroScroll } from "@localidad/motion-kit/scroll";
import type { SiteSession } from "@localidad/site-kit";
import { isDark } from "@localidad/theme-templates";
import { QrCode } from "lucide-react";
import { useRef } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Portada a toda pantalla. Dos acciones: pedir y mostrar el código. */
export function Hero({ session, menu }: { session: SiteSession; menu: string }) {
  const { site } = session;
  const { hero } = site.content;
  const ref = useRef<HTMLElement>(null);
  useHeroScroll(ref, site.theme.motion);
  const state = openState(site.opening_hours);
  return (
    <section
      ref={ref}
      aria-label={site.display_name}
      style={{ viewTransitionName: "portada" }}
      className={cx(
        "relative isolate flex h-[76svh] max-h-[46rem] min-h-[30rem] items-end overflow-hidden",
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
          <span className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/35 via-50% to-black/10" />
        </>
      ) : (
        <Mountains />
      )}
      {site.theme.scene && (
        <Scene kind={site.theme.scene} className="absolute inset-0 -z-10 size-full" />
      )}
      <div data-hero-copy className="mx-auto w-full max-w-7xl px-4 pb-18 pt-20 lg:pb-20">
        {site.theme.motion.lottie && (
          <LottiePlayer src={site.theme.motion.lottie} className="size-24" />
        )}
        <h1 className="max-w-4xl text-balance text-[clamp(2.75rem,12.5vw,6rem)] font-bold leading-[0.95] tracking-[-0.015em]">
          {site.display_name}
        </h1>
        {(hero.subtitle || hero.title) && (
          <p className="mt-3 max-w-xl text-balance text-xl leading-snug">
            {hero.subtitle || hero.title}
          </p>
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
        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={() =>
              document
                .getElementById("lo-nuestro")
                ?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" })
            }
            className={cx(action, "bg-white text-neutral-900")}
          >
            {session.has("orders") ? "Ordenar" : `Ver ${menu.toLowerCase()}`}
          </button>
          {session.has("loyalty") && (
            <button
              type="button"
              onClick={() => {
                const app = session.appUrl("premios");
                if (app) return location.assign(app);
                session.showCode();
                location.hash = "premios";
              }}
              className={cx(
                action,
                "border border-white/45 bg-black/30 text-white backdrop-blur-md",
              )}
            >
              <QrCode aria-hidden="true" className="size-5" /> Mi código
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

const action =
  "flex min-h-14 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-lg font-semibold transition-transform duration-150 ease-ui active:scale-[0.97] sm:flex-none sm:min-w-44";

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
