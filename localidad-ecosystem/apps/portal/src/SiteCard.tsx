import {
  openState,
  smallUrl,
  type NetworkCard,
  type SiteRating,
  type SiteSummary,
} from "@localidad/api-sdk";
import { BusinessIcon, cx, Stars } from "@localidad/design-system";
import { inkOn } from "@localidad/map-kit";
import { CalendarCheck, Gift } from "lucide-react";
import type { CSSProperties } from "react";
import { openHref, prepareOpening } from "./open";
import { metersText, walkingTime, type Stop } from "./walk";

/** Lo que no recibe pedidos no es de comida: lleva el ícono de tienda. */
export function SiteIcon({ site, className }: { site: SiteSummary; className?: string }) {
  return (
    <BusinessIcon
      template={site.modules.includes("orders") ? site.template_id : ""}
      className={className}
    />
  );
}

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
    <span className="flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className={cx(
          "size-2.5 shrink-0 rounded-full",
          state.open ? "bg-green-600" : "border-2 border-muted",
        )}
      />
      {brief ? (state.open ? "Abierto" : "Cerrado") : state.text.replace(" a las ", " ")}
    </span>
  );
}

/** Su número en la ruta, con el color del negocio. */
export function StopNumber({ stop, className }: { stop: Stop; className?: string }) {
  const { site } = stop;
  return (
    <span
      className={cx(
        "grid size-10 shrink-0 place-items-center rounded-[0.7rem] ring-1 ring-inset ring-white/15 font-heading text-lg font-extrabold tabular-nums",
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
  "flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-1 text-base font-semibold transition-transform duration-150 ease-ui active:scale-[0.97]";

/** Ficha de una parada. El primer toque la elige; ya elegida, la abre. */
export function SiteCard({
  stop,
  selected,
  booked,
  rating,
  card,
  onSelect,
}: {
  stop: Stop;
  selected: boolean;
  /** Hora de su próxima reserva aquí. */
  booked?: string;
  rating?: SiteRating;
  card?: NetworkCard;
  onSelect: () => void;
}) {
  const { site } = stop;
  const has = (m: string) => site.modules.includes(m);
  // Tocar la ficha ya abre la carta: el botón lleva a lo que no se ve desde aquí.
  const [label, view] = has("loyalty") ? ["Premios", "premios"] : ["Ver local", ""];
  return (
    <article
      data-selected={selected || undefined}
      aria-label={site.display_name}
      className="stop-card relative grid h-60 grid-cols-[5.75rem_minmax(0,1fr)] sm:grid-cols-[7rem_minmax(0,1fr)] overflow-hidden rounded-2xl bg-surface shadow-float"
      style={{ "--site": site.color, "--site-ink": inkOn(site.color) } as CSSProperties}
    >
      {/* Su portada en miniatura, sobre su color: así se reconoce al abrirla. */}
      <span aria-hidden="true" className="relative overflow-hidden bg-(--site) text-(--site-ink)">
        <SiteIcon site={site} className="absolute left-3.5 top-3.5 size-7" />
        <span className="absolute inset-x-2.5 -bottom-3 top-14 overflow-hidden rounded-[1.1rem] border-[3px] border-black/80 bg-black shadow-[0_10px_22px_-8px_rgb(0_0_0/0.6)]">
          <Cover site={site} className="size-full" />
          <span className="absolute inset-0 bg-linear-to-t from-black/85 via-black/10 via-65% to-transparent" />
          <span className="absolute inset-x-2 bottom-5 line-clamp-3 font-heading text-[0.8rem] font-bold leading-[1.05] text-white">
            {site.display_name}
          </span>
        </span>
      </span>
      <div className="flex min-w-0 flex-col p-3.5">
        <div className="flex items-center gap-2.5 text-sm leading-tight text-muted">
          <StopNumber stop={stop} className="size-9" />
          {booked ? (
            <span className="flex items-center gap-1.5 font-semibold text-primary">
              <CalendarCheck aria-hidden="true" className="size-4 shrink-0" /> Reservado {booked}
            </span>
          ) : stop.number > 1 ? (
            <span>
              {walkingTime(stop.meters)} a pie
              <br />
              {metersText(stop.meters)}
            </span>
          ) : (
            stop.number === 1 && <span>Empieza aquí</span>
          )}
          {site.promoted && <span className="ml-auto">Promocionado</span>}
        </div>
        <button
          type="button"
          onClick={() => {
            if (!selected) return onSelect();
            prepareOpening(site);
            location.hash = openHref(site);
          }}
          className="mt-2 grid justify-items-start gap-0.5 text-left after:absolute after:inset-0"
        >
          <strong className="line-clamp-2 font-heading text-[1.2rem] font-bold leading-[1.1]">
            {site.display_name}
          </strong>
          <span className="line-clamp-1">{site.category || site.subtitle}</span>
          {rating && <Stars average={rating.average} count={rating.count} />}
          <OpenNow site={site} />
          {card && card.goal && (
            <span className="flex items-center gap-1.5 text-sm">
              <Gift aria-hidden="true" className="size-4 text-primary" /> {card.balance} de{" "}
              {card.goal} estrellas
            </span>
          )}
        </button>
        <div className="relative z-1 mt-auto flex gap-2">
          {has("reservations") && (
            <a
              href={openHref(site, "reservar")}
              onClick={() => {
                onSelect();
                prepareOpening(site);
              }}
              className={cx(
                action,
                "bg-(--site) text-(--site-ink) ring-1 ring-inset ring-white/15",
              )}
            >
              {booked ? "Mi reserva" : "Reservar"}
            </a>
          )}
          <a
            href={openHref(site, view)}
            onClick={() => {
              onSelect();
              prepareOpening(site);
            }}
            className={cx(action, "border border-line")}
          >
            {label}
          </a>
        </div>
      </div>
    </article>
  );
}
