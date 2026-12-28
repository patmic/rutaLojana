import type { SiteSummary, WalkRoute } from "@localidad/api-sdk";
import { metersBetween, type LngLat, type MapRoute } from "@localidad/map-kit";

export interface Stop {
  site: SiteSummary;
  /** Número en la ruta: no cambia al filtrar. */
  number: number;
  /** A pie desde la parada anterior. */
  meters: number;
}
export interface Walk {
  id: string;
  name: string;
  /** De la ciudad, armada por antojo, o la que creó la persona. */
  kind: "ciudad" | "antojo" | "mia";
  meters: number;
  stops: Stop[];
  map: MapRoute;
}

/** Une las rutas con los negocios que hoy están activos y tienen ubicación. */
export function buildWalks(routes: WalkRoute[], sites: SiteSummary[]): Walk[] {
  const byId = new Map(sites.map((s) => [s.tenant_id, s]));
  return routes.flatMap((r) => {
    const stops = r.stops.flatMap((s) => {
      const site = byId.get(s.tenant_id);
      return site && site.latitude !== null && site.longitude !== null ? [{ ...s, site }] : [];
    });
    if (stops.length === 0) return [];
    return [
      {
        id: r.route_id,
        name: r.name,
        kind: "ciudad" as const,
        meters: stops.slice(1).reduce((n, s) => n + s.meters, 0),
        stops: stops.map((s, i) => ({ site: s.site, number: i + 1, meters: i ? s.meters : 0 })),
        map: {
          id: r.route_id,
          points: stops.map((s): LngLat => [s.site.longitude!, s.site.latitude!]),
          legs: stops.map((s, i) => (i ? (s.path as LngLat[]) : [])),
        },
      },
    ];
  });
}

const placed = (s: SiteSummary) => s.latitude !== null && s.longitude !== null;
const pointOf = (s: SiteSummary): LngLat => [s.longitude!, s.latitude!];
/** Por las calles se camina más que en línea recta. */
const DETOUR = 1.3;

/** Desde la primera, siempre a la más cercana que falta. */
function nearestFirst(first: SiteSummary, rest: SiteSummary[]) {
  const order = [first];
  const left = rest.filter((s) => s !== first);
  while (left.length) {
    const here = pointOf(order.at(-1)!);
    const far = left.map((s) => metersBetween(here, pointOf(s)));
    order.push(...left.splice(far.indexOf(Math.min(...far)), 1));
  }
  return order;
}

/** Ruta sin camino guardado: las paradas se unen en línea directa. */
function directWalk(id: string, name: string, kind: Walk["kind"], sites: SiteSummary[]): Walk {
  const points = sites.map(pointOf);
  const legs = points.map((p, i): LngLat[] => (i ? [points[i - 1]!, p] : []));
  const stops = sites.map((site, i) => ({
    site,
    number: i + 1,
    meters: i ? Math.round(metersBetween(points[i - 1]!, points[i]!) * DETOUR) : 0,
  }));
  return {
    id,
    name,
    kind,
    meters: stops.reduce((n, s) => n + s.meters, 0),
    stops,
    // Con sus paradas en el id: al cambiarlas, el mapa la dibuja otra vez.
    map: { id: `${id}:${sites.map((s) => s.tenant_id).join()}`, points, legs, direct: true },
  };
}

const cravings = [
  { id: "antojo-cafe", name: "Ruta del café", template: "template-cafeteria" },
  { id: "antojo-brasa", name: "Ruta de la brasa", template: "template-parrilla" },
];
const MIN_CRAVING = 3;

/** Todos los negocios de un mismo antojo, en el orden que menos se camina. */
export function cravingWalks(sites: SiteSummary[]): Walk[] {
  return cravings.flatMap(({ id, name, template }) => {
    const all = sites.filter((s) => s.template_id === template && placed(s));
    if (all.length < MIN_CRAVING) return [];
    const length = (list: SiteSummary[]) =>
      list.slice(1).reduce((n, s, i) => n + metersBetween(pointOf(list[i]!), pointOf(s)), 0);
    const best = all
      .map((first) => nearestFirst(first, all))
      .reduce((a, b) => (length(b) < length(a) ? b : a));
    return [directWalk(id, name, "antojo", best)];
  });
}

export const MY_WALK = "mi-ruta";
/** La ruta de la persona: empieza en la que eligió primero. */
export function myWalk(ids: string[], sites: SiteSummary[]): Walk[] {
  const chosen = ids.flatMap((id) => sites.find((s) => s.tenant_id === id && placed(s)) ?? []);
  if (chosen.length < 2) return [];
  return [directWalk(MY_WALK, "Mi ruta", "mia", nearestFirst(chosen[0]!, chosen))];
}

export const metersText = (m: number) =>
  m < 950
    ? `${Math.max(10, Math.round(m / 10) * 10)} m`
    : `${(m / 1000).toFixed(1).replace(".", ",")} km`;

/** A paso tranquilo: 4,5 km por hora. */
export function walkingTime(m: number) {
  const minutes = Math.max(1, Math.round(m / 75));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}
