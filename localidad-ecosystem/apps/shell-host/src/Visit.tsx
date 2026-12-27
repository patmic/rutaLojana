import {
  directionsUrl,
  hoursByDay,
  openState,
  whatsappUrl,
  type Location,
  type OpeningHours,
  type SocialLinks,
} from "@localidad/api-sdk";
import { buttonClass, cx } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { MessageCircle, Navigation, Phone } from "lucide-react";

type Place = Pick<Location, "name" | "address" | "phone" | "latitude" | "longitude"> & {
  hours: OpeningHours;
};

const socialNames: Record<keyof SocialLinks, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};

/** Dónde queda, cuándo abre y cómo encontrar al negocio en redes. */
export function Visit({ session }: { session: SiteSession }) {
  const { site } = session;
  const { about, social = {} } = site.content;
  const places: Place[] = [
    {
      name: site.locations.length ? "Local principal" : site.display_name,
      address: site.address,
      phone: site.contact_phone,
      latitude: site.latitude,
      longitude: site.longitude,
      hours: site.opening_hours,
    },
    ...site.locations.map((l) => ({ ...l, hours: l.opening_hours })),
  ];
  const links = Object.entries(social).filter(([, url]) => url) as [keyof SocialLinks, string][];
  return (
    <section
      aria-labelledby="visitanos"
      className="mx-auto mt-16 max-w-7xl border-t border-line px-4 pt-10"
    >
      <h2 id="visitanos" className="text-3xl font-bold">
        Visítanos
      </h2>
      {about && <p className="mt-3 max-w-prose text-lg">{about}</p>}
      <div className="mt-6 grid gap-x-12 gap-y-10 sm:grid-cols-[repeat(auto-fit,minmax(19rem,1fr))]">
        {places.map((p, i) => (
          <PlaceInfo
            key={i}
            place={p}
            name={site.display_name}
            onDirections={() => session.demand("directions")}
            onWrite={() => session.demand("whatsapp")}
          />
        ))}
      </div>
      {(links.length > 0 || site.website_url) && (
        <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
          {site.website_url && session.appUrl() === null && (
            <a
              href={site.website_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              Su página web
            </a>
          )}
          {links.map(([key, url]) => (
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              {socialNames[key]}
            </a>
          ))}
        </p>
      )}
    </section>
  );
}

function PlaceInfo({
  place,
  name,
  onDirections,
  onWrite,
}: {
  place: Place;
  name: string;
  onDirections: () => void;
  onWrite: () => void;
}) {
  const state = openState(place.hours);
  return (
    <div className="max-w-md">
      <h3 className="text-xl font-bold">{place.name}</h3>
      {place.address && <p className="text-muted">{place.address}</p>}
      {state && (
        <>
          <p className={cx("mt-3 font-semibold", !state.open && "text-muted")}>{state.text}</p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            {hoursByDay(place.hours).map((r) => (
              <div key={r.days} className="contents">
                <dt>{r.days}</dt>
                <dd className="text-right tabular-nums text-muted">{r.ranges}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5">
        {place.latitude !== null && place.longitude !== null && (
          <a
            href={directionsUrl({ latitude: place.latitude, longitude: place.longitude })}
            target="_blank"
            rel="noreferrer"
            onClick={onDirections}
            className={buttonClass("secondary")}
          >
            <Navigation aria-hidden="true" className="size-5" /> Cómo llegar
          </a>
        )}
        {place.phone && (
          <a
            href={whatsappUrl(place.phone, `Hola, vi ${name} en Ruta Lojana.`)}
            target="_blank"
            rel="noreferrer"
            onClick={onWrite}
            className={buttonClass("secondary")}
          >
            <MessageCircle aria-hidden="true" className="size-5" /> WhatsApp
          </a>
        )}
        {place.phone && (
          <a
            href={`tel:${place.phone.replace(/[^\d+]/g, "")}`}
            className={buttonClass("secondary")}
          >
            <Phone aria-hidden="true" className="size-5" /> Llamar
          </a>
        )}
      </div>
    </div>
  );
}
