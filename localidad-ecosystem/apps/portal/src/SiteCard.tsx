import { openState, smallUrl, type SiteRating, type SiteSummary } from "@localidad/api-sdk";
import { BusinessIcon, cx, Stars } from "@localidad/design-system";
import { inkOn } from "@localidad/map-kit";
import { Footprints } from "lucide-react";
import { openHref, prepareOpening } from "./open";
import { walkingTime, type Stop } from "./walk";

export function Cover({ site, className }: { site: SiteSummary; className?: string }) {
  const image = smallUrl(site.image_url);
  return (
    <span
      data-cover
      className={cx("relative block overflow-hidden", className)}
      style={{ background: site.color, color: inkOn(site.color) }}
    >
      <BusinessIcon
        template={site.template_id}
        className="absolute inset-0 m-auto size-2/5 max-w-14 opacity-90"
      />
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

export function OpenNow({ site }: { site: SiteSummary }) {
  const state = openState(site.opening_hours);
  if (!state) return null;
  return (
    <span className="flex items-center gap-2 text-sm font-semibold">
      <span
        aria-hidden="true"
        className={cx("size-2.5 shrink-0 rounded-full", state.open ? "bg-green-600" : "bg-muted")}
      />
      {state.text.replace(" a las ", " ")}
    </span>
  );
}

/** Ficha del negocio. Toda ella es un solo enlace: un toque y ya se está dentro. */
export function SiteCard({
  site,
  stop,
  ratings,
  selected,
}: {
  site: SiteSummary;
  /** Su lugar en la ruta elegida. */
  stop?: Stop;
  ratings?: SiteRating[];
  selected?: boolean;
}) {
  const rating = ratings?.find((r) => r.tenant_id === site.tenant_id);
  return (
    <a
      href={openHref(site)}
      onClick={(e) => prepareOpening(site, e.currentTarget)}
      className={cx(
        "group relative grid grid-cols-[7.25rem_1fr] overflow-hidden rounded-[1.4rem] bg-surface transition-[transform,box-shadow] duration-200 ease-ui active:scale-[0.985]",
        selected ? "shadow-float" : "border border-line",
      )}
    >
      <span className="relative">
        <Cover site={site} className="size-full min-h-40" />
        {stop && (
          <span
            className="absolute left-2.5 top-2.5 grid size-10 place-items-center rounded-full border-2 border-white text-lg font-extrabold tabular-nums"
            style={{ background: site.color, color: inkOn(site.color) }}
          >
            <span className="sr-only">Parada </span>
            {stop.number}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-col justify-center gap-1 p-4">
        {site.promoted && <span className="text-sm text-muted">Promocionado</span>}
        <strong className="line-clamp-2 text-balance font-heading text-[1.35rem] font-bold leading-[1.1]">
          {site.display_name}
        </strong>
        <span className="line-clamp-1 text-muted">{site.category || site.subtitle}</span>
        {ratings && <Stars average={rating?.average} count={rating?.count} />}
        <OpenNow site={site} />
        {stop && stop.number > 1 && (
          <span className="flex items-center gap-1.5 text-sm text-muted">
            <Footprints aria-hidden="true" className="size-4 shrink-0" />A{" "}
            {walkingTime(stop.meters)} a pie
          </span>
        )}
      </span>
    </a>
  );
}
