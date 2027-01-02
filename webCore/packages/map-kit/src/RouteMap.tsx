import type { GeoJSONSource, Map as MapInstance, Marker } from "maplibre-gl";
import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { stirred } from "./calm";
import { calm, createMap, maplibregl } from "./create";
import { bearingOf, lengthOf, pointAt, turn, type LngLat } from "./line";
import "./map.css";
import {
  lineOf,
  Pin,
  samePlaces,
  type MapPin,
  type MapProps,
  type MapRoute,
  type Padding,
} from "./pins";
import { mapStyle, palettes, type MapTone } from "./style";

interface Camera {
  lng: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
  pad: Padding;
}

type Aim = "stop" | "all" | "free" | "me";
/** Guiando, la cámara va más cerca que al ver las paradas. */
const GUIDE_ZOOM = 17.2;
const sides = ["top", "bottom", "left", "right"] as const;

const DRAW_MS = 1700;
/** Rumbo del mapa. Al caminar gira un poco hacia donde se va, sin perder el norte. */
const HEADING = -24;
const SWAY = 20;
const lean = (to: number) => HEADING + Math.max(-SWAY, Math.min(SWAY, turn(HEADING, to) * 0.3));
/** Lo que tarda la cámara en acortar dos tercios de la distancia a su meta. */
const CHASE_MS = 170;

/** Mapa de los negocios y de la ruta que se camina entre ellos. */
export default function RouteMap({
  ref,
  pins,
  route,
  guide,
  selected,
  onSelect,
  tone,
  padding,
  still,
  onReady,
  onUnavailable,
  onOverview,
  onLocateError,
}: MapProps & {
  /** El equipo no puede dibujar el mapa en 3D. */
  onUnavailable?: () => void;
}) {
  const choose = useRef(onSelect);
  choose.current = onSelect;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance>(null);
  const walker = useRef<Marker>(null);
  const me = useRef<Marker>(null);
  const [spots, setSpots] = useState<{ pin: MapPin; el: HTMLElement }[]>([]);
  const live = useRef({
    padding,
    onUnavailable,
    onOverview,
    onLocateError,
    route,
    guide,
    pins,
    tone,
    still,
    drawn: 0,
  });
  Object.assign(live.current, {
    padding,
    onUnavailable,
    onOverview,
    onLocateError,
    route,
    guide,
    pins,
    tone,
    still,
  });
  const gps = useRef<{ trigger(): boolean }>(null);
  // Lo que mira la cámara: si cambia el espacio libre, lo vuelve a encuadrar.
  const aim = useRef<Aim>("free");
  /** Dónde estaba la cámara antes de ver la ruta completa. */
  const before = useRef<{ aim: Aim; camera: Camera }>(null);
  const look = (next: Aim) => {
    if ((aim.current === "all") !== (next === "all")) live.current.onOverview?.(next === "all");
    aim.current = next;
    if (next !== "all") before.current = null;
  };
  const chase = useRef<{
    frame: number;
    from: Camera | null;
    to: Omit<Camera, "pad"> | null;
  }>({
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
    const direct = !!live.current.route?.direct;
    m.setPaintProperty("walk", "line-gradient", upTo(palettes[t].walk));
    m.setPaintProperty("walk-edge", "line-gradient", upTo(palettes[t].walkEdge));
    m.setPaintProperty("walk", "line-opacity", direct ? 0 : 1);
    m.setPaintProperty("walk-edge", "line-opacity", direct ? 0 : 1);
    m.setPaintProperty("walk-direct", "line-opacity", direct ? drawn : 0);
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

  const setGuide = () => {
    const points = live.current.guide?.line ?? [];
    (map.current?.getSource("guide") as GeoJSONSource | undefined)?.setData(
      points.length > 1
        ? {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: points },
          }
        : { type: "FeatureCollection", features: [] },
    );
  };

  /** La cámara persigue su meta un poco en cada cuadro: un gesto rápido no la sacude. */
  const follow = () => {
    const c = chase.current;
    cancelAnimationFrame(c.frame);
    let last = performance.now();
    const step = (now: number) => {
      const m = map.current;
      if (!m || !c.to) return;
      const here = m.getCenter();
      const from = (c.from ??= {
        lng: here.lng,
        lat: here.lat,
        zoom: m.getZoom(),
        bearing: m.getBearing(),
        pitch: m.getPitch(),
        pad: { ...live.current.padding, ...m.getPadding() },
      });
      // Por tiempo y no por cuadro: igual de suave en cualquier pantalla.
      const k = calm() ? 1 : 1 - Math.exp(-Math.min(64, Math.max(1, now - last)) / CHASE_MS);
      last = now;
      const spin = turn(from.bearing, c.to.bearing);
      from.lng += (c.to.lng - from.lng) * k;
      from.lat += (c.to.lat - from.lat) * k;
      from.zoom += (c.to.zoom - from.zoom) * k;
      from.pitch += (c.to.pitch - from.pitch) * k;
      from.bearing += spin * k;
      const free = live.current.padding;
      for (const side of sides) from.pad[side] += (free[side] - from.pad[side]) * k;
      m.jumpTo({
        center: [from.lng, from.lat],
        zoom: from.zoom,
        bearing: from.bearing,
        pitch: from.pitch,
        padding: from.pad,
      });
      const pending =
        sides.some((side) => Math.abs(free[side] - from.pad[side]) > 0.5) ||
        Math.abs(c.to.lng - from.lng) + Math.abs(c.to.lat - from.lat) > 1e-6 ||
        Math.abs(c.to.zoom - from.zoom) > 0.002 ||
        Math.abs(c.to.pitch - from.pitch) > 0.1 ||
        Math.abs(turn(from.bearing, c.to.bearing)) > 0.1;
      if (pending) c.frame = requestAnimationFrame(step);
    };
    c.frame = requestAnimationFrame(step);
  };

  /** La cámara va con la persona y mira hacia donde avanza. */
  const trackMe = () => {
    const m = map.current;
    const { guide: g } = live.current;
    if (!m || !g) return;
    m.stop();
    look("me");
    const ahead = g.line.length > 1 ? bearingOf(g.me, pointAt(g.line, 0.2)) : m.getBearing();
    chase.current.to = {
      lng: g.me[0],
      lat: g.me[1],
      zoom: GUIDE_ZOOM,
      bearing: g.heading ?? ahead,
      pitch: 52,
    };
    follow();
  };

  /** Encuadra la ruta, o todos los negocios si no hay una. */
  const showAll = () => {
    const m = map.current;
    const { route: r, pins: all, padding: free } = live.current;
    if (!m) return;
    const spread: LngLat[] = r
      ? [...r.points, ...lineOf(r)]
      : all.map((p) => [p.longitude, p.latitude]);
    if (live.current.guide) spread.push(live.current.guide.me);
    if (spread.length === 0) return;
    stop();
    look("all");
    const bounds = new maplibregl.LngLatBounds();
    for (const p of spread) bounds.extend(p);
    const small = box.current!.clientWidth < 700;
    // fitBounds suma este espacio al que el mapa ya tiene: se descuenta.
    const now = m.getPadding();
    const room = { ...free, right: free.right + (small ? 50 : 0) };
    for (const side of sides) room[side] += (small ? 30 : 48) - (now[side] ?? 0);
    m.fitBounds(bounds, {
      padding: room,
      maxZoom: 15.8,
      pitch: small ? 24 : 42,
      bearing: r ? HEADING : -14,
      duration: calm() ? 0 : 1100,
    });
  };

  useImperativeHandle(ref, () => ({
    overview() {
      const m = map.current;
      if (!m) return;
      if (aim.current === "all" && before.current) {
        const { aim: was, camera } = before.current;
        look(was);
        if (was === "me") return trackMe();
        chase.current.to = was === "stop" ? camera : null;
        m.easeTo({
          center: [camera.lng, camera.lat],
          zoom: camera.zoom,
          bearing: camera.bearing,
          pitch: camera.pitch,
          padding: live.current.padding,
          duration: calm() ? 0 : 900,
        });
        return;
      }
      const { lng, lat } = m.getCenter();
      // Si la cámara iba en camino, se vuelve a su meta y no a la mitad.
      const { to } = chase.current;
      before.current = {
        aim: aim.current,
        camera: {
          lng,
          lat,
          zoom: m.getZoom(),
          bearing: m.getBearing(),
          pitch: m.getPitch(),
          ...(aim.current === "stop" && to),
          pad: live.current.padding,
        },
      };
      showAll();
    },
    locate: () => (live.current.guide ? trackMe() : void gps.current?.trigger()),
    walk(a, b, f) {
      const m = map.current;
      const r = live.current.route;
      if (!m || !r?.points[a]) return;
      // En la vista general solo camina la bolita: la cámara se queda lejos hasta que
      // la persona toque otra vez el botón, y ahí se acerca a donde haya llegado.
      const far = aim.current === "all" ? before.current : null;
      if (!far && !live.current.guide) {
        m.stop();
        look("stop");
      }
      const arrival = (i: number) => {
        const leg = r.legs[Math.max(1, i)];
        if (!leg || leg.length < 2) return HEADING;
        return lean(
          i ? bearingOf(pointAt(leg, 0.55), leg.at(-1)!) : bearingOf(leg[0]!, pointAt(leg, 0.6)),
        );
      };
      let here = r.points[a]!;
      let lower = 0;
      if (b > a && f > 0) {
        const way = r.legs.slice(a + 1, b + 1).flat();
        if (way.length > 1) {
          here = pointAt(way, f);
          lower = Math.sin(Math.PI * f) * Math.min(0.7, lengthOf(way) / 600);
        }
      }
      const start = arrival(a);
      const ease = f * f * (3 - 2 * f);
      walker.current?.setLngLat(here).addTo(m);
      // Guiando, la cámara va con la persona y no con las fichas.
      if (live.current.guide) {
        if (far) far.aim = "me";
        else trackMe();
        return;
      }
      const to = {
        lng: here[0],
        lat: here[1],
        zoom: 16.6 - lower,
        bearing: start + turn(start, b > a ? arrival(b) : start) * ease,
        pitch: 54,
      };
      if (far) {
        far.aim = "stop";
        far.camera = { ...to, pad: live.current.padding };
        return;
      }
      chase.current.to = to;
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
    const spot = document.createElement("div");
    spot.className = "rl-me";
    spot.setAttribute("role", "img");
    spot.setAttribute("aria-label", "Estás aquí");
    me.current = new maplibregl.Marker({
      element: spot,
      pitchAlignment: "map",
      rotationAlignment: "map",
    });
    // Con el mapa lejos solo se ven los íconos; de cerca, también los nombres.
    const names = () => {
      const near = m.getZoom();
      box.current?.classList.toggle(
        "rl-map-names",
        live.current.still || (near > 14.9 && !live.current.route),
      );
      box.current?.classList.toggle("rl-map-far", near < 15.2);
    };
    m.on("move", stirred);
    m.on("zoom", names);
    names();
    m.on("style.load", () => {
      setLine();
      setGuide();
    });
    // Quien tapa el mapa mientras carga ya puede apartarse.
    m.once("idle", () => {
      dispatchEvent(new Event("rl:mapa"));
      dispatchEvent(new Event("rl:mapa-3d"));
    });
    // Una mano sobre el mapa suelta la cámara hasta el siguiente gesto en las fichas.
    const byHand = (e: { originalEvent?: unknown }) => {
      if (!e.originalEvent) return;
      stop();
      // Mover el mapa con la ruta completa a la vista no la termina.
      if (!before.current) look("free");
    };
    m.on("dragstart", byHand);
    m.on("zoomstart", byHand);
    m.on("rotatestart", byHand);
    m.on("pitchstart", byHand);
    return () => {
      stop();
      map.current = null;
      m.remove();
    };
  }, []);

  // La guía trae su propia ubicación: el buscador del mapa se retira para no seguir a dos.
  const guiding = !!guide;
  useEffect(() => {
    const m = map.current;
    if (!m || guiding) return;
    const finder = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 17 },
      trackUserLocation: true,
    });
    m.addControl(finder, "top-right");
    gps.current = finder;
    finder.on("trackuserlocationstart", () => {
      stop();
      look("free");
    });
    finder.on("error", () => live.current.onLocateError?.("unknown"));
    return () => {
      gps.current = null;
      // Al cerrar el mapa ya se fue con él.
      if (map.current) m.removeControl(finder);
    };
  }, [guiding]);
  const wasGuiding = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    setGuide();
    if (guide) {
      const el = me
        .current!.setLngLat(guide.me)
        .setRotation(guide.heading ?? 0)
        .getElement();
      el.toggleAttribute("data-heading", guide.heading !== undefined);
      me.current!.addTo(m);
      if (aim.current === "me" || (!wasGuiding.current && aim.current !== "all")) trackMe();
    } else {
      me.current!.remove();
      if (before.current?.aim === "me") before.current.aim = "stop";
      if (aim.current === "me") look("free");
    }
    wasGuiding.current = !!guide;
  }, [guide]);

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

  // Al elegir una ruta se dibuja; la cámara la lleva quien la eligió, con walk().
  const everyone = pins.map((p) => p.id).join();
  const view = route ? route.id : everyone;
  const drawnRoute = useRef<MapRoute>(undefined);
  useEffect(() => {
    if (!map.current || (!route && pins.length === 0)) return;
    // Las mismas paradas por otras calles: cambia la línea, y la cámara sigue donde estaba.
    const same = samePlaces(drawnRoute.current, route);
    drawnRoute.current = route;
    if (!same) {
      stop();
      walker.current?.remove();
    }
    if (!route || (before.current && !same)) showAll();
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

  const { top, bottom, left, right } = padding;
  useEffect(() => {
    if (aim.current === "all") showAll();
    else if (aim.current !== "free" && chase.current.to) follow();
  }, [top, bottom, left, right]);

  useEffect(() => {
    const pin = pins.find((p) => p.id === selected);
    // Dentro de una ruta, la cámara la mueve walk().
    if (!pin || route || still) return;
    map.current?.flyTo({
      center: [pin.longitude, pin.latitude],
      zoom: Math.max(map.current.getZoom(), 16.4),
      pitch: 52,
      bearing: -20,
      padding: live.current.padding,
      duration: calm() ? 0 : 1300,
      curve: 1.25,
    });
  }, [selected, pins, route, still]);

  // Va al final: lo de arriba ya dejó la cámara en su punto de partida.
  useEffect(() => {
    if (map.current) onReady?.();
  }, []);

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
          <Pin pin={pin} selected={pin.id === selected} onSelect={(id) => choose.current(id)} />,
          el,
          pin.id,
        ),
      )}
    </div>
  );
}
