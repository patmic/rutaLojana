import {
  directionsUrl,
  openState,
  smallUrl,
  type NetworkCard,
  type SiteRating,
  type SiteSummary,
} from "@localidad/api-sdk";
import { BusinessIcon, cx, RouteBadge, Stars } from "@localidad/design-system";
import { inkOn, type Travel } from "@localidad/map-kit";
import { CalendarCheck, Star } from "lucide-react";
import { memo, type ComponentProps, type CSSProperties } from "react";
import { openHref, prepareOpening } from "./open";
import { byText, timeText, type Stop } from "./walk";

/**
 * Google Maps, ya en el modo elegido. En vehículo empieza a guiar de una vez, y si el teléfono
 * está conectado al auto, sale en su pantalla.
 */
export const guideUrl = (to: Parameters<typeof directionsUrl>[0], by: Travel) =>
  directionsUrl(to) +
  (by === "car" ? "&travelmode=driving&dir_action=navigate" : "&travelmode=walking");

/** Lo que no recibe pedidos no es de comida: lleva el ícono de tienda. */
export function SiteIcon({ site, className }: { site: SiteSummary; className?: string }) {
  return (
    <BusinessIcon
      template={site.modules.includes("orders") ? site.template_id : ""}
      className={className}
    />
  );
}

/** La ruta de un negocio y si la persona ya fue. */
export type Badge = { route: string; visited: boolean };

export function Cover({ site, className }: { site: SiteSummary; className?: string }) {
  const image = smallUrl(site.image_url);
  return (
    <span
      className={cx("relative block overflow-hidden", className)}
      style={{ background: site.color, color: inkOn(site.color) }}
    >
      <SiteIcon site={site} className="absolute inset-0 m-auto size-2/5 max-w-14 opacity-90" />
      {image && (
        <img
          src={image}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}

export function OpenNow({ site, brief }: { site: SiteSummary; brief?: boolean }) {
  const state = openState(site.opening_hours);
  if (!state) return null;
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-sm">
      <span
        aria-hidden="true"
        className={cx(
          "size-2 shrink-0 rounded-full",
          state.open ? "bg-green-600" : "border-2 border-muted",
        )}
      />
      {brief
        ? state.open
          ? "Abierto"
          : "Cerrado"
        : state.text.replace(" a las ", " ").replace("Abierto hasta las ", "Hasta las ")}
    </span>
  );
}

/** Su número en la ruta, con el color del negocio. */
export function StopNumber({ stop, className }: { stop: Stop; className?: string }) {
  const { site } = stop;
  return (
    <span
      className={cx(
        "grid size-10 shrink-0 place-items-center rounded-full font-heading text-lg tabular-nums ring-1 ring-inset ring-white/20",
        className,
      )}
      style={{ background: site.color, color: inkOn(site.color) }}
    >
      {stop.number ? (
        <>
          <span className="sr-only">Parada </span>
          {stop.number}
        </>
      ) : (
        <SiteIcon site={site} className="size-5" />
      )}
    </span>
  );
}

const action =
  "press flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1.5 text-[0.92rem] font-semibold lg:h-11 lg:px-3 lg:text-[0.95rem]";

/** Siempre la misma: la ficha de un negocio sin votos no se redibuja por recibir otra igual. */
const unrated = { average: 0, count: 0 };
/** Sin votos, las estrellas van vacías. Sin datos todavía, no se muestran. */
export type Rating = Pick<SiteRating, "average" | "count">;
export const ratingOf = (ratings: SiteRating[] | undefined, id: string): Rating | undefined =>
  ratings && (ratings.find((r) => r.tenant_id === id) ?? unrated);

/** Ficha de una parada. El primer toque la elige; ya elegida, la abre. */
export const SiteCard = memo(Card, (a, b) => {
  const facts = (c: ComponentProps<typeof Card>) => [
    c.stop,
    c.selected,
    c.booked,
    c.rating,
    c.card,
    c.walking,
    c.by,
    c.badge?.route,
    c.badge?.visited,
  ];
  const before = facts(a);
  return facts(b).every((v, i) => v === before[i]);
});
function Card({
  stop,
  selected,
  booked,
  rating,
  card,
  badge,
  walking,
  by,
  onSelect,
}: {
  stop: Stop;
  selected: boolean;
  /** Hora de su próxima reserva aquí. */
  booked?: string;
  rating?: Rating;
  card?: NetworkCard;
  badge?: Badge;
  /** Ya se está caminando la ruta: importa más cómo llegar que los premios. */
  walking: boolean;
  /** Cómo se recorre la ruta. */
  by: Travel;
  /** Debe llamar siempre a la última función: la ficha no se redibuja por recibir otra. */
  onSelect: () => void;
}) {
  const { site } = stop;
  const has = (m: string) => site.modules.includes(m);
  // Tocar la ficha ya abre la carta: el botón lleva a lo que no se ve desde aquí.
  const [label, view] = has("loyalty") ? ["Premios", "premios"] : ["Ver local", ""];
  // En pantallas anchas, "Cómo llegar" ya está entre las flechas.
  const guide =
    walking && site.latitude !== null && site.longitude !== null
      ? { latitude: site.latitude, longitude: site.longitude }
      : undefined;
  const go = () => {
    onSelect();
    prepareOpening(site);
  };
  return (
    <article
      data-selected={selected || undefined}
      aria-label={site.display_name}
      className="stop-card relative grid h-33 grid-rows-[minmax(0,1fr)] grid-cols-[6.75rem_minmax(0,1fr)] overflow-hidden rounded-[1.35rem] bg-surface lg:h-49 lg:grid-cols-[8.5rem_minmax(0,1fr)] lg:shadow-float"
      style={{ "--site": site.color, "--site-ink": inkOn(site.color) } as CSSProperties}
    >
      <span data-photo className="relative">
        <Cover site={site} className="size-full" />
        <StopNumber stop={stop} className="absolute left-2 top-2 size-8 text-base lg:size-9" />
        {badge?.visited && (
          <span
            className={cx(
              "absolute bottom-2 left-2 grid size-8 place-items-center rounded-full bg-white shadow-float",
              // En el celular las cinco estrellas vacías ocupan casi todo el ancho de la foto.
              rating?.count === 0 &&
                "max-lg:bottom-auto max-lg:left-auto max-lg:right-2 max-lg:top-2",
            )}
          >
            <RouteBadge {...badge} className="size-6" />
            <span className="sr-only">Visitado</span>
          </span>
        )}
        {rating && (
          <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-sm font-semibold tabular-nums text-white lg:hidden">
            {rating.count > 0 ? (
              <>
                <Star aria-hidden="true" className="size-3.5 fill-[#f0b400] text-[#f0b400]" />
                <span className="sr-only">Calificación de los clientes: </span>
                {rating.average.toLocaleString("es-EC", { minimumFractionDigits: 1 })}
              </>
            ) : (
              <>
                <span className="sr-only">Sin calificaciones</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    aria-hidden="true"
                    className="-mr-0.5 size-3.5 text-[#f0b400] last:mr-0"
                  />
                ))}
              </>
            )}
          </span>
        )}
      </span>
      <div className="flex min-h-0 min-w-0 flex-col py-2.5 pl-3 pr-2.5 lg:p-3.5">
        <button
          type="button"
          onClick={() => {
            if (!selected) return onSelect();
            prepareOpening(site);
            location.hash = openHref(site);
          }}
          className="flex min-h-0 flex-1 flex-col items-start text-left after:absolute after:inset-0"
        >
          {/* El nombre y el rubro van arriba; el horario y las estrellas, siempre abajo, junto a los
              botones. Lo que sobra queda en medio. Un nombre largo se corta en dos líneas.
              Lo que no entra salta a otra columna, que no se ve: con un nombre de dos líneas se va
              el rubro entero, y los botones nunca se salen de la ficha. */}
          <span className="flex min-h-0 w-full flex-1 flex-col flex-wrap overflow-hidden">
            <strong
              className={cx(
                "line-clamp-2 w-full font-heading leading-[1.04] [overflow-wrap:anywhere]",
                site.display_name.length > 22
                  ? "text-[1.08rem] lg:text-[1.35rem]"
                  : "text-[1.35rem] lg:text-[1.55rem]",
              )}
            >
              {site.display_name}
            </strong>
            <span className="line-clamp-1 w-full pt-0.5 text-[0.92rem] leading-tight text-muted">
              {site.category || site.subtitle}
            </span>
          </span>
          <span className="mt-0.5 flex h-5 max-w-full shrink-0 items-center gap-2.5 overflow-hidden text-sm">
            {booked ? (
              <span className="flex items-center gap-1.5 truncate font-semibold text-primary">
                <CalendarCheck aria-hidden="true" className="size-4 shrink-0" /> {booked}
              </span>
            ) : (
              <OpenNow site={site} />
            )}
            {card?.goal ? (
              <span className="flex items-center gap-1 whitespace-nowrap font-semibold tabular-nums">
                <Star aria-hidden="true" className="size-3.5 fill-[#f0b400] text-[#f0b400]" />
                {card.balance}/{card.goal}
              </span>
            ) : (
              stop.number > 1 &&
              !booked && (
                <span className="hidden truncate text-muted lg:block">
                  {timeText(stop.seconds)} {byText[by]}
                </span>
              )
            )}
          </span>
          {rating && (
            <Stars
              average={rating.average}
              count={rating.count}
              className="hidden h-4 shrink-0 leading-none lg:flex"
            />
          )}
        </button>
        {/* El mismo aire sobre los botones que debajo. */}
        <div className="relative z-1 mt-2.5 flex shrink-0 gap-1.5 lg:mt-3.5">
          {has("reservations") && (
            <a
              href={openHref(site, "reservar")}
              onClick={go}
              className={cx(
                action,
                "bg-(--site) text-(--site-ink) ring-1 ring-inset ring-white/15",
              )}
            >
              {booked ? "Mi reserva" : "Reservar"}
            </a>
          )}
          {guide && (
            <a
              href={guideUrl(guide, by)}
              target="_blank"
              rel="noreferrer"
              className={cx(action, "border border-line lg:hidden")}
            >
              Cómo llegar
            </a>
          )}
          <a
            href={openHref(site, view)}
            onClick={go}
            className={cx(action, "border border-line", guide && "hidden lg:flex")}
          >
            {label}
          </a>
        </div>
      </div>
    </article>
  );
}
