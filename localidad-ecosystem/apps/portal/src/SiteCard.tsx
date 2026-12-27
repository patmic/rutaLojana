import {
  directionsUrl,
  openState,
  sendDemand,
  smallUrl,
  type SiteSummary,
} from "@localidad/api-sdk";
import { BusinessIcon, buttonClass, cx } from "@localidad/design-system";
import { inkOn } from "@localidad/map-kit";
import { ArrowRight, Navigation } from "lucide-react";
import { useRef } from "react";
import { openHref, prepareOpening } from "./open";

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
      {state.text}
    </span>
  );
}

/** Ficha del negocio. Toda la foto y el nombre abren su página. */
export function SiteCard({
  site,
  selected,
  onPoint,
}: {
  site: SiteSummary;
  selected?: boolean;
  /** En computadora, detenerse en la ficha lleva el mapa a este negocio. */
  onPoint?: () => void;
}) {
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const open = (e: { currentTarget: Element }) =>
    prepareOpening(site, e.currentTarget.closest("article")!);
  const located = site.latitude !== null && site.longitude !== null;
  return (
    <article
      onMouseEnter={() => (pause.current = setTimeout(() => onPoint?.(), 350))}
      onMouseLeave={() => clearTimeout(pause.current)}
      className={cx(
        "grid grid-cols-[5.75rem_1fr] gap-x-3.5 rounded-card bg-surface p-3 transition-shadow duration-200",
        selected ? "shadow-float" : "border border-line",
      )}
    >
      <a
        href={openHref(site)}
        onClick={open}
        className="col-span-2 grid grid-cols-subgrid items-center"
      >
        <Cover site={site} className="size-23 rounded-control" />
        <span className="grid min-w-0 gap-1">
          {site.promoted && <span className="text-sm text-muted">Promocionado</span>}
          <strong className="line-clamp-2 font-heading text-xl font-bold leading-tight">
            {site.display_name}
          </strong>
          {site.subtitle && (
            <span className="line-clamp-2 text-sm leading-snug text-muted">{site.subtitle}</span>
          )}
          <OpenNow site={site} />
        </span>
      </a>
      <div className="col-span-2 mt-3 flex gap-2">
        <a href={openHref(site)} onClick={open} className={buttonClass("primary", "md", "flex-1")}>
          Entrar <ArrowRight aria-hidden="true" className="size-5" />
        </a>
        {located && (
          <a
            href={directionsUrl({ latitude: site.latitude!, longitude: site.longitude! })}
            target="_blank"
            rel="noreferrer"
            onClick={() => sendDemand("directions", undefined, site.tenant_id)}
            className={buttonClass("secondary")}
          >
            <Navigation aria-hidden="true" className="size-5" /> Ir
            <span className="sr-only"> a {site.display_name}</span>
          </a>
        )}
      </div>
    </article>
  );
}
