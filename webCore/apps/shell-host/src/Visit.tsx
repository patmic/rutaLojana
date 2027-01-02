import {
  directionsUrl,
  hoursByDay,
  openState,
  runtimeConfig,
  type Location,
  type OpeningHours,
  type SocialLinks,
} from "@localidad/api-sdk";
import { cx, InDevelopment, Lockup } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import type { SiteSession } from "@localidad/site-kit";
import { Camera, Navigation, Phone } from "lucide-react";
import { portalTarget } from "./embed";

type Place = Pick<Location, "name" | "address" | "phone" | "latitude" | "longitude"> & {
  hours: OpeningHours;
};

const socialNames: Record<keyof SocialLinks, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};

/**
 * El cierre: una pantalla completa, en el color del negocio, con lo que hace falta
 * para ir. Es también el pie de la página, así nada queda cortado al final.
 */
export function Visit({ session }: { session: SiteSession }) {
  const { site } = session;
  const { about, social = {} } = site.content;
  const places: Place[] = [
    {
      name: site.locations.length ? "Local principal" : "",
      address: site.address,
      phone: site.contact_phone,
      latitude: site.latitude,
      longitude: site.longitude,
      hours: site.opening_hours,
    },
    ...site.locations.map((l) => ({ ...l, hours: l.opening_hours })),
  ];
  const compact = places.length > 1;
  const links = Object.entries(social).filter(([, url]) => url) as [keyof SocialLinks, string][];
  return (
    <>
      <section aria-label="Cómo reconocer el local" className="mx-auto max-w-7xl px-4 pb-14 pt-4">
        {about && (
          <p className="max-w-[38ch] text-pretty text-[clamp(1.3rem,5.6vw,2rem)] font-semibold leading-[1.28] tracking-[-0.01em]">
            {about}
          </p>
        )}
        <InDevelopment title="Foto de la entrada" icon={<Camera />} className="mt-8 max-w-xl">
          Aquí verás una foto actual de la fachada, para reconocer el local al llegar.
        </InDevelopment>
      </section>
      <section
        id="visitanos"
        aria-label="Visítanos"
        className={cx(
          "flex min-h-[calc(100svh-var(--shell-header)-var(--shell-tabs))] flex-col bg-primary px-4 pb-[calc(1rem+var(--shell-float,0rem))] text-on-primary lg:min-h-0 lg:pb-10 lg:pt-16",
          compact ? "pt-4" : "pt-6",
        )}
      >
        <div className="mx-auto w-full max-w-7xl">
          <Lockup
            as="h2"
            text="Te esperamos"
            height={(screen) => screen * (compact ? 0.072 : 0.12)}
            className="max-w-xl"
          />
          <div
            className={cx(
              "mt-3 grid gap-x-12 gap-y-4",
              compact && "sm:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]",
            )}
          >
            {places.map((p, i) => (
              <PlaceInfo
                key={i}
                place={p}
                compact={compact}
                onDirections={() => session.demand("directions")}
              />
            ))}
          </div>
        </div>
        <footer
          className={cx(
            "mx-auto mt-auto w-full max-w-7xl text-[0.8rem] leading-snug",
            compact ? "pt-3" : "pt-6",
          )}
        >
          {links.length > 0 && (
            <p className="mb-3 flex flex-wrap gap-x-5">
              {links.map(([key, url]) => (
                <a
                  key={key}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-base font-semibold underline"
                >
                  {socialNames[key]}
                </a>
              ))}
            </p>
          )}
          <div className="flex items-end justify-between gap-5 border-t border-current/30 pt-4">
            <p className="flex-1">
              {site.content.notice || `${site.display_name} es parte de Ruta Lojana.`}
              {site.content.hero.image_url && site.content.hero.image_credit && (
                <span className="mt-1 block text-[0.7rem] leading-tight">
                  Foto: {site.content.hero.image_credit}
                </span>
              )}
            </p>
            <a
              href={runtimeConfig().portalUrl}
              target={portalTarget}
              aria-label="Ir a Ruta Lojana"
              className="press shrink-0"
            >
              <Logo className="h-13 w-auto" />
            </a>
          </div>
        </footer>
      </section>
    </>
  );
}

function PlaceInfo({
  place,
  compact,
  onDirections,
}: {
  place: Place;
  /** Con varios locales, todos deben entrar en la misma pantalla. */
  compact: boolean;
  onDirections: () => void;
}) {
  const state = openState(place.hours);
  const button =
    "press flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-control px-3 font-semibold";
  return (
    <div className={cx(compact && "max-w-md")}>
      {place.name && (
        <div className="mb-0.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-[1.3rem] leading-tight">{place.name}</h3>
          {state && compact && <p className="text-[0.95rem] font-semibold">{state.text}</p>}
        </div>
      )}
      {place.address && (
        <p className={cx("leading-snug", !compact && "text-[1.1rem]")}>{place.address}</p>
      )}
      {state && (
        <>
          {!compact && (
            <p className={cx("mt-3 font-semibold", !state.open && "opacity-85")}>{state.text}</p>
          )}
          <dl
            className={cx(
              "grid grid-cols-[auto_1fr]",
              compact ? "text-[0.95rem] leading-snug" : "mt-2 border-t border-current/30",
            )}
          >
            {hoursByDay(place.hours).map((r) => (
              <div
                key={r.days}
                className={cx(
                  "col-span-2 grid grid-cols-subgrid gap-x-6",
                  !compact && "border-b border-current/30 py-1.5",
                )}
              >
                <dt>{r.days}</dt>
                <dd className="text-right tabular-nums">{r.ranges}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className={cx("flex gap-2.5", compact ? "mt-2" : "mt-5")}>
        {place.latitude !== null && place.longitude !== null && (
          <a
            href={directionsUrl({ latitude: place.latitude, longitude: place.longitude })}
            target="_blank"
            rel="noreferrer"
            onClick={onDirections}
            className={cx(button, "bg-on-primary text-primary")}
          >
            <Navigation aria-hidden="true" className="size-5" /> Cómo llegar
          </a>
        )}
        {place.phone && (
          <a
            href={`tel:${place.phone.replace(/[^\d+]/g, "")}`}
            className={cx(button, "border-[1.5px] border-current")}
          >
            <Phone aria-hidden="true" className="size-5" /> Llamar
          </a>
        )}
      </div>
    </div>
  );
}
