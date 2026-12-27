import type { GeoJSONSource, Map as MapInstance, Marker } from "maplibre-gl";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { calm, createMap, maplibregl } from "./create";
import { bearingOf, lengthOf, pointAt, turn, type LngLat } from "./line";
import "./map.css";
import { mapStyle, palettes, type MapTone } from "./style";

export interface MapPin {
  id: string;
  longitude: number;
  latitude: number;
  label: string;
  color: string;
  icon: ReactNode;
  /** Parada de la ruta. Sin número se muestra el ícono. */
  number?: number;
  /** Cerrado ahora o fuera del filtro: se ve más tenue. */
  dim?: boolean;
  featured?: boolean;
}

export interface MapRoute {
  id: string;
  points: LngLat[];
  /** legs[i] es el camino a pie desde la parada anterior. El primero está vacío. */
  legs: LngLat[][];
}

export interface RouteMapHandle {
  /** Entre las paradas a y b, una parte f del camino (0 = en a). */
  walk(a: number, b: number, f: number): void;
}

interface Props {
  ref?: Ref<RouteMapHandle>;
  pins: MapPin[];
  /** Ruta dibujada. Sin ella se ven todos los negocios. */
  route?: MapRoute;
  selected?: string;
  onSelect: (id: string) => void;
  tone: MapTone;
  /** Espacio que tapan los paneles que flotan sobre el mapa. */
  padding: { top: number; bottom: number; left: number; right: number };
  /** El equipo no puede dibujar el mapa: la lista sigue funcionando. */
  onUnavailable?: () => void;
}

interface Camera {
  lng: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
}

/** Tinta con más contraste sobre el color del negocio, según WCAG. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.2 ? "#16201d" : "#ffffff";
}

const lineOf = (route?: MapRoute) => route?.legs.flat() ?? [];
const DRAW_MS = 1700;

/** Mapa de los negocios y de la ruta que se camina entre ellos. */
export function RouteMap({
  ref,
  pins,
  route,
  selected,
  onSelect,
  tone,
  padding,
  onUnavailable,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance>(null);
  const walker = useRef<Marker>(null);
  const [spots, setSpots] = useState<{ pin: MapPin; el: HTMLElement }[]>([]);
  const live = useRef({ padding, onUnavailable, route, tone, drawn: 0 });
  Object.assign(live.current, { padding, onUnavailable, route, tone });
  const chase = useRef<{ frame: number; from: Camera | null; to: Camera | null }>({
    frame: 0,
    from: null,
    to: null,
  });

  const stop = () => {
    cancelAnimationFrame(chase.current.frame);
    chase.current.from = chase.current.to = null;
  };

  /** Pinta la línea hasta donde va dibujada. */
  const paint = () => {
    const m = map.current;
    if (!m?.getLayer("walk")) return;
    const { drawn, tone: t } = live.current;
    const none = "rgba(0,0,0,0)";
    const upTo = (color: string) =>
      [
        "step",
        ["line-progress"],
        drawn > 0 ? color : none,
        drawn < 1 ? Math.max(drawn, 0.0001) : 2,
        none,
      ] as never;
    m.setPaintProperty("walk", "line-gradient", upTo(palettes[t].walk));
    m.setPaintProperty("walk-edge", "line-gradient", upTo(palettes[t].walkEdge));
  };
  const setLine = () => {
    const points = lineOf(live.current.route);
    (map.current?.getSource("walk") as GeoJSONSource | undefined)?.setData(
      points.length > 1
        ? {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: points },
          }
        : { type: "FeatureCollection", features: [] },
    );
    paint();
  };

  /** La cámara persigue su meta un poco en cada cuadro: un gesto rápido no la sacude. */
  const follow = () => {
    const c = chase.current;
    cancelAnimationFrame(c.frame);
    const step = () => {
      const m = map.current;
      if (!m || !c.to) return;
      const here = m.getCenter();
      const from = (c.from ??= {
        lng: here.lng,
        lat: here.lat,
        zoom: m.getZoom(),
        bearing: m.getBearing(),
        pitch: m.getPitch(),
      });
      const k = calm() ? 1 : 0.11;
      const spin = turn(from.bearing, c.to.bearing);
      from.lng += (c.to.lng - from.lng) * k;
      from.lat += (c.to.lat - from.lat) * k;
      from.zoom += (c.to.zoom - from.zoom) * k;
      from.pitch += (c.to.pitch - from.pitch) * k;
      from.bearing += spin * (calm() ? 1 : k * 0.75);
      m.jumpTo({
        center: [from.lng, from.lat],
        zoom: from.zoom,
        bearing: from.bearing,
        pitch: from.pitch,
        padding: live.current.padding,
      });
      const pending =
        Math.abs(c.to.lng - from.lng) + Math.abs(c.to.lat - from.lat) > 1e-6 ||
        Math.abs(c.to.zoom - from.zoom) > 0.002 ||
        Math.abs(c.to.pitch - from.pitch) > 0.1 ||
        Math.abs(turn(from.bearing, c.to.bearing)) > 0.1;
      if (pending) c.frame = requestAnimationFrame(step);
    };
    c.frame = requestAnimationFrame(step);
  };

  useImperativeHandle(ref, () => ({
    walk(a, b, f) {
      const m = map.current;
      const r = live.current.route;
      if (!m || !r?.points[a]) return;
      m.stop();
      const arrival = (i: number) => {
        const leg = r.legs[Math.max(1, i)];
        if (!leg || leg.length < 2) return m.getBearing();
        return i
          ? bearingOf(pointAt(leg, 0.55), leg.at(-1)!)
          : bearingOf(leg[0]!, pointAt(leg, 0.6));
      };
      let here = r.points[a]!;
      let lower = 0;
      if (b > a && f > 0) {
        const way = r.legs.slice(a + 1, b + 1).flat();
        if (way.length > 1) {
          here = pointAt(way, f);
          lower = Math.sin(Math.PI * f) * Math.min(1.1, lengthOf(way) / 420);
        }
      }
      const start = arrival(a);
      const ease = f * f * (3 - 2 * f);
      walker.current?.setLngLat(here).addTo(m);
      chase.current.to = {
        lng: here[0],
        lat: here[1],
        zoom: 16.6 - lower,
        bearing: start + turn(start, b > a ? arrival(b) : start) * ease,
        pitch: 54,
      };
      follow();
    },
  }));

  useEffect(() => {
    let m: MapInstance;
    try {
      m = createMap(box.current!, tone);
    } catch {
      live.current.onUnavailable?.();
      return;
    }
    map.current = m;
    const dot = document.createElement("div");
    dot.className = "rl-walker";
    walker.current = new maplibregl.Marker({ element: dot, pitchAlignment: "map" });
    const gps = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 16 },
    });
    m.addControl(gps, "top-right");
    // Con el mapa lejos solo se ven los íconos; de cerca, también los nombres.
    const names = () => {
      const near = m.getZoom();
      box.current?.classList.toggle("rl-map-names", near > 14.9 && !live.current.route);
      box.current?.classList.toggle("rl-map-far", near < 15.2);
    };
    m.on("zoom", names);
    names();
    m.on("style.load", setLine);
    // Una mano sobre el mapa suelta la cámara hasta el siguiente gesto en las fichas.
    const byHand = (e: { originalEvent?: unknown }) => e.originalEvent && stop();
    m.on("dragstart", byHand);
    m.on("zoomstart", byHand);
    m.on("rotatestart", byHand);
    m.on("pitchstart", byHand);
    gps.on("geolocate", stop);
    return () => {
      stop();
      map.current = null;
      m.remove();
    };
  }, []);

  const firstTone = useRef(true);
  useEffect(() => {
    if (firstTone.current) firstTone.current = false;
    else map.current?.setStyle(mapStyle(tone));
  }, [tone]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const markers: Marker[] = [];
    const next = pins.map((pin) => {
      const el = document.createElement("div");
      markers.push(
        new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([pin.longitude, pin.latitude])
          .addTo(m),
      );
      return { pin, el };
    });
    setSpots(next);
    return () => markers.forEach((marker) => marker.remove());
  }, [pins]);

  // Al elegir una ruta se ve completa mientras se dibuja.
  const everyone = pins.map((p) => p.id).join();
  const view = route ? route.id : everyone;
  useEffect(() => {
    const m = map.current;
    if (!m || (!route && pins.length === 0)) return;
    stop();
    walker.current?.remove();
    const spread: LngLat[] = route
      ? [...route.points, ...lineOf(route)]
      : pins.map((p) => [p.longitude, p.latitude]);
    if (spread.length === 0) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const p of spread) bounds.extend(p);
    m.fitBounds(bounds, {
      padding: extra(live.current.padding, box.current!.clientWidth < 700 ? 30 : 48),
      maxZoom: 15.8,
      pitch: box.current!.clientWidth < 700 ? 24 : 42,
      bearing: route ? -24 : -14,
      duration: calm() ? 0 : 1100,
    });
    live.current.drawn = calm() || !route ? 1 : 0;
    setLine();
    if (!route || calm()) return;
    let frame = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const x = Math.min(1, Math.max(0, (now - start) / DRAW_MS));
      live.current.drawn = 1 - (1 - x) ** 3;
      paint();
      if (x < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [view]);

  useEffect(() => {
    const pin = pins.find((p) => p.id === selected);
    // Dentro de una ruta, la cámara la mueve walk().
    if (!pin || route) return;
    map.current?.flyTo({
      center: [pin.longitude, pin.latitude],
      zoom: Math.max(map.current.getZoom(), 16.4),
      pitch: 52,
      bearing: -20,
      padding: live.current.padding,
      duration: calm() ? 0 : 1300,
      curve: 1.25,
    });
  }, [selected, pins, route]);

  return (
    <div
      ref={box}
      role="region"
      aria-label={route ? "Mapa de la ruta" : "Mapa de Loja con los negocios"}
      className="rl-map"
      data-tone={tone}
      style={
        {
          "--rl-map-top": `${padding.top}px`,
          "--rl-map-bottom": `${padding.bottom}px`,
        } as CSSProperties
      }
    >
      {spots.map(({ pin, el }) =>
        createPortal(
          <button
            type="button"
            className="rl-pin"
            data-number={pin.number !== undefined || undefined}
            data-selected={pin.id === selected || undefined}
            data-dim={pin.dim || undefined}
            data-featured={pin.featured || undefined}
            style={{ "--pin": pin.color, "--pin-ink": inkOn(pin.color) } as CSSProperties}
            aria-label={pin.number ? `Parada ${pin.number}: ${pin.label}` : pin.label}
            aria-pressed={pin.id === selected}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(pin.id);
            }}
          >
            <span className="rl-pin-drop" aria-hidden="true">
              {pin.number ?? pin.icon}
            </span>
            <span className="rl-pin-name" aria-hidden="true">
              {pin.label}
            </span>
          </button>,
          el,
          pin.id,
        ),
      )}
    </div>
  );
}

const extra = (p: Props["padding"], n: number) => ({
  top: p.top + n,
  bottom: p.bottom + n,
  left: p.left + n,
  right: p.right + n,
});
