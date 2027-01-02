import type { SiteSummary, WalkRoute } from "@localidad/api-sdk";
import {
  metersBetween,
  WALK_SPEED,
  type LngLat,
  type MapRoute,
  type Travel,
  type Way,
} from "@localidad/map-kit";

export interface Stop {
  site: SiteSummary;
  /** Número en la ruta: no cambia al filtrar. */
  number: number;
  /** Desde la parada anterior. */
  meters: number;
  seconds: number;
}
export interface Walk {
  id: string;
  name: string;
  /** Por zona de la ciudad, por antojo, o la que creó la persona. */
  kind: "ciudad" | "antojo" | "mia";
  /** Cómo se recorre: de esto dependen el camino y los tiempos. */
  by: Travel;
  meters: number;
  seconds: number;
  stops: Stop[];
  map: MapRoute;
}

/** Las que juntan un mismo antojo. Las demás son por zona. */
const cravings = new Set(["cafe", "brasa"]);

/** Une las rutas con los negocios que hoy están activos y tienen ubicación. */
export function buildWalks(routes: WalkRoute[], sites: SiteSummary[]): Walk[] {
  const byId = new Map(sites.map((s) => [s.tenant_id, s]));
  return routes.flatMap((r) => {
    const stops = r.stops.flatMap((s) => {
      const site = byId.get(s.tenant_id);
      return site && site.latitude !== null && site.longitude !== null ? [{ ...s, site }] : [];
    });
    if (stops.length === 0) return [];
    const meters = stops.slice(1).reduce((n, s) => n + s.meters, 0);
    return [
      {
        id: r.route_id,
        name: r.name,
        kind: cravings.has(r.route_id) ? ("antojo" as const) : ("ciudad" as const),
        by: "foot" as const,
        meters,
        seconds: meters / WALK_SPEED,
        stops: stops.map((s, i) => ({
          site: s.site,
          number: i + 1,
          meters: i ? s.meters : 0,
          seconds: i ? s.meters / WALK_SPEED : 0,
        })),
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
  const stops = sites.map((site, i) => {
    const meters = i ? Math.round(metersBetween(points[i - 1]!, points[i]!) * DETOUR) : 0;
    return { site, number: i + 1, meters, seconds: meters / WALK_SPEED };
  });
  const meters = stops.reduce((n, s) => n + s.meters, 0);
  return {
    id,
    name,
    kind,
    by: "foot",
    meters,
    seconds: meters / WALK_SPEED,
    stops,
    // Con sus paradas en el id: al cambiarlas, el mapa la dibuja otra vez.
    map: { id: `${id}:${sites.map((s) => s.tenant_id).join()}`, points, legs, direct: true },
  };
}

/** Un camino guardado que ya no llega a su parada: el negocio cambió de lugar. */
const FAR = 60;
/** Le falta un camino por las calles: no se guardó, o es para ir de otra forma. */
export const needsWays = ({ map }: Walk, by: Travel) =>
  by === "car" ||
  !!map.direct ||
  map.legs.some(
    (leg, i) =>
      i > 0 &&
      (leg.length < 2 ||
        metersBetween(leg[0]!, map.points[i - 1]!) > FAR ||
        metersBetween(leg.at(-1)!, map.points[i]!) > FAR),
  );

/** La misma ruta, con sus mismas paradas, por los caminos que se le dan. */
export function alongWays(walk: Walk, ways: (Way | null)[], by: Travel): Walk {
  const stops = walk.stops.map((s, i) => {
    const way = i ? ways[i - 1] : undefined;
    return way ? { ...s, meters: Math.round(way.meters), seconds: way.seconds } : s;
  });
  return {
    ...walk,
    by,
    stops,
    meters: stops.reduce((n, s) => n + s.meters, 0),
    seconds: stops.reduce((n, s) => n + s.seconds, 0),
    map: {
      id: `${walk.map.id}:${by}`,
      points: walk.map.points,
      legs: walk.map.points.map((p, i) =>
        i ? (ways[i - 1]?.line ?? [walk.map.points[i - 1]!, p]) : [],
      ),
    },
  };
}

export const MY_WALK = "mi-ruta";

/**
 * La ruta cuya insignia lleva un negocio: la que se está viendo, si está en ella;
 * si no, la suya por antojo y después la de su zona.
 */
export function badgeOf(walks: Walk[], id: string, current?: Walk) {
  const has = (w: Walk) => w.kind !== "mia" && w.stops.some((s) => s.site.tenant_id === id);
  if (current && has(current)) return current.id;
  return (walks.find((w) => w.kind === "antojo" && has(w)) ?? walks.find(has))?.id;
}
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

export const byText = { foot: "a pie", car: "en vehículo" } as const;
export function timeText(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}
