import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import { stirred } from "./calm";
import { pointAt, type LngLat } from "./line";
import "./map.css";
import { lineOf, Pin, samePlaces, type MapProps, type MapRoute } from "./pins";
import { palettes } from "./style";
import { EDITION, LEVELS, MAX_LEVEL, MIN_LEVEL, project, rangeOf, TILE, tilePath } from "./tiles";

interface Point {
  x: number;
  y: number;
}
/** Lo que mira la cámara, en píxeles del acercamiento mayor. */
interface Camera extends Point {
  zoom: number;
}
type Aim = "stop" | "all" | "free" | "me";

const ORIGIN = project([-79.2, -3.9965], MAX_LEVEL);
const place = (p: LngLat): Point => {
  const { x, y } = project(p, MAX_LEVEL);
  return { x: x - ORIGIN.x, y: y - ORIGIN.y };
};
const [WEST, SOUTH, EAST, NORTH] = LEVELS[MIN_LEVEL]!;
const TOP_LEFT = place([WEST, NORTH]);
const BOTTOM_RIGHT = place([EAST, SOUTH]);
/** A qué distancia se ve una parada: cada imagen a su tamaño exacto. */
const STOP_ZOOM = 17;
const MAX_ZOOM = 18.5;
/** Guiando, la cámara va un poco más cerca. */
const GUIDE_ZOOM = 17.6;
/** Lo que tarda la cámara en acortar dos tercios de la distancia a su meta. */
const CHASE_MS = 150;
/** Cuánto sigue el mapa después de soltarlo. */
const GLIDE_MS = 320;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** El mismo grosor que la línea del mapa 3D. */
const thick = (zoom: number, a: number, b: number) =>
  a + ((b - a) * (1.6 ** clamp(zoom - 13, 0, 6) - 1)) / (1.6 ** 6 - 1);

/** Una línea lista para dibujarse sobre las calles. */
function drawing(line: LngLat[]) {
  const points = line.map(place);
  if (points.length < 2) return;
  const x = Math.min(...points.map((p) => p.x)) - 40;
  const y = Math.min(...points.map((p) => p.y)) - 40;
  return {
    x,
    y,
    width: Math.max(...points.map((p) => p.x)) - x + 40,
    height: Math.max(...points.map((p) => p.y)) - y + 40,
    points: points.map((p) => `${(p.x - x).toFixed(1)},${(p.y - y).toFixed(1)}`).join(" "),
  };
}

/**
 * El mapa en 2D. Las calles son imágenes ya dibujadas: moverlo es correr dos capas, sin pintar
 * nada, y por eso va fluido donde el 3D se traba. Se maneja igual que RouteMap.
 */
export function FlatMap({
  ref,
  pins,
  route,
  guide,
  selected,
  onSelect,
  tone,
  padding,
  still,
  tiles = "/",
  onReady,
  onOverview,
  onLocateError,
}: MapProps & { tiles?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const walker = useRef<HTMLDivElement>(null);
  const me = useRef<HTMLDivElement>(null);
  const now = { pins, route, guide, tone, padding, still, tiles, onOverview, onLocateError };
  const live = useRef(now);
  live.current = now;

  const choose = useRef(onSelect);
  choose.current = onSelect;
  const size = useRef({ width: 0, height: 0 });
  /** La cámara, y el punto de la pantalla donde queda lo que mira. */
  const camera = useRef<Camera & { cx: number; cy: number }>({
    x: 0,
    y: 0,
    zoom: STOP_ZOOM,
    cx: 0,
    cy: 0,
  });
  const goal = useRef<Camera>(null);
  const aim = useRef<Aim>("free");
  const before = useRef<{ aim: Aim; camera: Camera }>(null);
  const frame = useRef(0);
  const scale = useRef(0);
  const images = useRef(new Map<string, HTMLImageElement>());
  const shown = useRef("");

  const look = (next: Aim) => {
    if ((aim.current === "all") !== (next === "all")) live.current.onOverview?.(next === "all");
    aim.current = next;
    if (next !== "all") before.current = null;
  };
  const stop = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    goal.current = null;
  };
  const free = () => {
    const { top, bottom, left, right } = live.current.padding;
    const { width, height } = size.current;
    return { cx: (left + width - right) / 2, cy: (top + height - bottom) / 2 };
  };

  /** Pone las imágenes que se ven, y las de alrededor para que no falten al mover el mapa. */
  const fill = () => {
    // De camino a otro lado solo se traen las del destino: las de paso no se alcanzan a ver.
    const c = { ...camera.current, ...goal.current };
    const { width, height } = size.current;
    if (!width) return;
    const k = 2 ** (c.zoom - MAX_LEVEL);
    const level = clamp(Math.round(c.zoom), MIN_LEVEL, MAX_LEVEL);
    const wanted = new Map<string, [number, number, number]>();
    const add = (at: number, margin: number) => {
      const side = TILE * 2 ** (MAX_LEVEL - at);
      const tile = (v: number, origin: number) => Math.floor((v + origin) / side);
      const x0 = tile(c.x - c.cx / k - margin * side, ORIGIN.x);
      const x1 = tile(c.x + (width - c.cx) / k + margin * side, ORIGIN.x);
      const y0 = tile(c.y - c.cy / k - margin * side, ORIGIN.y);
      const y1 = tile(c.y + (height - c.cy) / k + margin * side, ORIGIN.y);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          // Donde no hay tanto detalle va la imagen más general que la contiene.
          let [l, tx, ty] = [at, x, y];
          for (; l >= MIN_LEVEL; l--, tx >>= 1, ty >>= 1) {
            const r = rangeOf(l);
            if (tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1) break;
          }
          if (l >= MIN_LEVEL) wanted.set(`${live.current.tone}/${l}/${tx}/${ty}`, [l, tx, ty]);
        }
    };
    add(MIN_LEVEL, 0);
    add(level, 0.6);
    const key = [...wanted.keys()].join();
    if (key === shown.current) return;
    shown.current = key;
    let missing = 0;
    const settle = () => {
      if (--missing > 0 || shown.current !== key) return;
      // Lo anterior se retira cuando lo nuevo ya está: nunca se ve un hueco.
      for (const [id, img] of images.current)
        if (!wanted.has(id)) {
          img.remove();
          images.current.delete(id);
        }
      dispatchEvent(new Event("rl:mapa"));
    };
    const pending: HTMLImageElement[] = [];
    for (const [id, [l, x, y]] of wanted) {
      let img = images.current.get(id);
      if (!img) {
        const side = TILE * 2 ** (MAX_LEVEL - l);
        img = new Image();
        img.alt = "";
        img.decoding = "async";
        img.draggable = false;
        // Medio píxel de más tapa la costura entre imágenes.
        Object.assign(img.style, {
          left: `${x * side - ORIGIN.x}px`,
          top: `${y * side - ORIGIN.y}px`,
          width: `${side + 0.5}px`,
          height: `${side + 0.5}px`,
          zIndex: l,
        });
        img.src = new URL(
          tilePath(live.current.tone, l, x, y),
          new URL(live.current.tiles, location.href),
        ).href;
        images.current.set(id, img);
        ground.current!.append(img);
      }
      if (!img.complete) pending.push(img);
    }
    missing = pending.length + 1;
    for (const img of pending)
      for (const end of ["load", "error"]) img.addEventListener(end, settle, { once: true });
    settle();
  };

  /** Mueve las dos capas. Nada más cambia mientras el mapa se desliza. */
  const draw = () => {
    stirred();
    const c = camera.current;
    const k = 2 ** (c.zoom - MAX_LEVEL);
    const ratio = devicePixelRatio || 1;
    const tx = Math.round((c.cx - c.x * k) * ratio) / ratio;
    const ty = Math.round((c.cy - c.y * k) * ratio) / ratio;
    world.current!.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${k})`;
    marks.current!.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    if (k !== scale.current) {
      scale.current = k;
      for (const el of marks.current!.children) put(el as HTMLElement);
      const list = box.current!.classList;
      // Con el mapa lejos solo se ven los íconos; de cerca, también los nombres.
      list.toggle("rl-map-names", live.current.still || (c.zoom > 15.9 && !live.current.route));
      list.toggle("rl-map-far", c.zoom < 16.2);
    }
    fill();
  };
  /** Cada punto conserva su tamaño: solo cambia de lugar. */
  const put = (el: HTMLElement) => {
    const { x, y } = el.dataset;
    el.style.left = `${Number(x) * scale.current}px`;
    el.style.top = `${Number(y) * scale.current}px`;
  };
  /** Ya quieto, lo que se agrandó se vuelve a pintar nítido y la línea toma su grosor. */
  const rest = () => {
    const el = world.current;
    if (!el) return;
    const { zoom } = camera.current;
    const k = 2 ** (zoom - MAX_LEVEL);
    const width = `${thick(zoom, 2.6, 10) / k}`;
    if (el.style.getPropertyValue("--walk") === width) return;
    el.style.setProperty("--walk", width);
    el.style.setProperty("--walk-edge", `${thick(zoom, 4, 17) / k}`);
    el.style.willChange = "auto";
    requestAnimationFrame(() => (el.style.willChange = ""));
  };

  const bound = (c: Camera) => {
    c.zoom = clamp(c.zoom, MIN_LEVEL, MAX_ZOOM);
    c.x = clamp(c.x, TOP_LEFT.x, BOTTOM_RIGHT.x);
    c.y = clamp(c.y, TOP_LEFT.y, BOTTOM_RIGHT.y);
  };

  /** La cámara persigue su meta un poco en cada cuadro: un gesto rápido no la sacude. */
  const follow = (jump = calm()) => {
    if (frame.current && !jump) return;
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const step = (time: number) => {
      const c = camera.current;
      const to = { ...goal.current, ...free() };
      const t = jump ? 1 : 1 - Math.exp(-clamp(time - last, 1, 64) / CHASE_MS);
      last = time;
      let far = 0;
      for (const key of ["x", "y", "zoom", "cx", "cy"] as const) {
        const gap = (to[key] ?? c[key]) - c[key];
        c[key] += gap * t;
        far = Math.max(far, Math.abs(gap) * (key === "zoom" ? 200 : 1));
      }
      const done = jump || far < 0.4;
      if (done) Object.assign(c, to);
      draw();
      frame.current = done ? 0 : requestAnimationFrame(step);
      if (done) rest();
    };
    if (jump) step(last);
    else frame.current = requestAnimationFrame(step);
  };
  const go = (to: Camera, jump?: boolean) => {
    bound(to);
    goal.current = to;
    follow(jump);
  };

  /** La cámara va con la persona. */
  const trackMe = () => {
    const { guide: g } = live.current;
    if (!g) return;
    look("me");
    go({ ...place(g.me), zoom: GUIDE_ZOOM });
  };

  /** Encuadra la ruta, o todos los negocios si no hay una. */
  const showAll = (jump?: boolean) => {
    const { route: r, pins: all, padding } = live.current;
    const spread = [
      ...(r ? [...r.points, ...lineOf(r)] : all.map((a): LngLat => [a.longitude, a.latitude])),
      ...(live.current.guide ? [live.current.guide.me] : []),
    ].map(place);
    const { width, height } = size.current;
    if (!spread.length || !width) return;
    look("all");
    const xs = spread.map((a) => a.x);
    const ys = spread.map((a) => a.y);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const small = width < 700;
    const room = small ? 30 : 48;
    // En el celular, a la derecha van los botones del mapa.
    const p = { ...padding, right: padding.right + (small ? 50 : 0) };
    const k = Math.min(
      Math.max(60, width - p.left - p.right - room * 2) / Math.max(1, x1 - x0),
      // Las gotas nacen hacia arriba: necesitan más aire de ese lado.
      Math.max(60, height - p.top - p.bottom - room * 2) / Math.max(1, y1 - y0),
    );
    const zoom = Math.min(16.8, MAX_LEVEL + Math.log2(k));
    go(
      // Centrado en lo que queda libre, y no en toda la pantalla.
      { x: (x0 + x1) / 2 + (small ? 25 : 0) / 2 ** (zoom - MAX_LEVEL), y: (y0 + y1) / 2, zoom },
      jump,
    );
  };

  const watch = useRef<number>(undefined);
  useImperativeHandle(ref, () => ({
    overview() {
      if (aim.current === "all" && before.current) {
        const { aim: was, camera: to } = before.current;
        look(was);
        return was === "me" ? trackMe() : go(to);
      }
      const { x, y, zoom } = camera.current;
      // Si la cámara iba en camino, se vuelve a su meta y no a la mitad.
      before.current = { aim: aim.current, camera: { ...(goal.current ?? { x, y, zoom }) } };
      showAll();
    },
    locate() {
      if (live.current.guide) return trackMe();
      const fail = (why: "unknown" | "away") => live.current.onLocateError?.(why);
      if (!navigator.geolocation) return fail("unknown");
      if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current);
      let first = true;
      watch.current = navigator.geolocation.watchPosition(
        ({ coords }) => {
          const el = me.current;
          if (!el) return;
          const { x, y } = place([coords.longitude, coords.latitude]);
          if (x < TOP_LEFT.x || x > BOTTOM_RIGHT.x || y < TOP_LEFT.y || y > BOTTOM_RIGHT.y) {
            if (first) fail("away");
            first = false;
            return;
          }
          Object.assign(el.dataset, { x, y });
          el.hidden = false;
          put(el);
          if (!first) return;
          first = false;
          look("free");
          go({ x, y, zoom: Math.max(camera.current.zoom, STOP_ZOOM) });
        },
        () => {
          if (first) fail("unknown");
          first = false;
        },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
      );
    },
    walk(a, b, f) {
      const r = live.current.route;
      if (!r?.points[a]) return;
      let here = r.points[a];
      if (b > a && f > 0) {
        const way = r.legs.slice(a + 1, b + 1).flat();
        if (way.length > 1) here = pointAt(way, f);
      }
      const { x, y } = place(here);
      const el = walker.current!;
      Object.assign(el.dataset, { x, y });
      el.hidden = false;
      put(el);
      // Guiando, la cámara va con la persona y no con las fichas.
      if (live.current.guide) {
        if (aim.current === "all" && before.current) before.current.aim = "me";
        else trackMe();
        return;
      }
      const to = { x, y, zoom: STOP_ZOOM };
      // En la vista general solo camina la bolita, hasta que se toque otra vez el botón.
      if (aim.current === "all" && before.current) {
        before.current = { aim: "stop", camera: to };
        return;
      }
      const first = aim.current === "free" && !goal.current && !shown.current;
      look("stop");
      go(to, first || undefined);
    },
  }));

  // Los gestos: un dedo lo mueve, dos lo acercan. Nada de esto pasa por React.
  useEffect(() => {
    const el = box.current!;
    const fingers = new Map<number, Point>();
    let trail: (Point & { t: number })[] = [];
    let origin: Point = { x: 0, y: 0 };
    let moved = false;
    let queued = 0;
    const paint = () => {
      queued ||= requestAnimationFrame(() => {
        queued = 0;
        draw();
      });
    };
    const local = (e: { clientX: number; clientY: number }): Point => {
      const b = el.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const byHand = () => {
      stop();
      if (!before.current) look("free");
    };
    /** Acerca sin mover el punto que está bajo los dedos. */
    const zoomAt = (p: Point, zoom: number) => {
      const c = camera.current;
      const k = 2 ** (c.zoom - MAX_LEVEL);
      const at = { x: c.x + (p.x - c.cx) / k, y: c.y + (p.y - c.cy) / k };
      const z = clamp(zoom, MIN_LEVEL, MAX_ZOOM);
      const next = 2 ** (z - MAX_LEVEL);
      return { x: at.x - (p.x - c.cx) / next, y: at.y - (p.y - c.cy) / next, zoom: z };
    };
    const down = (e: PointerEvent) => {
      if (e.button) return;
      fingers.set(e.pointerId, local(e));
      if (fingers.size === 1) {
        moved = false;
        origin = local(e);
        trail = [];
      }
    };
    const move = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const is = local(e);
      if (!moved) {
        // Un toque con el dedo tembloroso sigue siendo un toque.
        if (fingers.size < 2 && Math.hypot(is.x - origin.x, is.y - origin.y) < 7) return;
        moved = true;
        byHand();
        for (const id of fingers.keys()) el.setPointerCapture(id);
      }
      const c = camera.current;
      if (fingers.size === 2) {
        const other = [...fingers].find(([id]) => id !== e.pointerId)![1];
        const grow =
          Math.hypot(is.x - other.x, is.y - other.y) /
          Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
        const mid = { x: (is.x + other.x) / 2, y: (is.y + other.y) / 2 };
        Object.assign(c, zoomAt(mid, c.zoom + Math.log2(grow)));
      }
      const k = 2 ** (c.zoom - MAX_LEVEL) * fingers.size;
      c.x -= (is.x - was.x) / k;
      c.y -= (is.y - was.y) / k;
      bound(c);
      fingers.set(e.pointerId, is);
      trail = [...trail.filter((p) => e.timeStamp - p.t < 90), { ...is, t: e.timeStamp }];
      paint();
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId) || fingers.size || !moved) return;
      const [a, b] = [trail[0], trail.at(-1)];
      const time = a && b ? b.t - a.t : 0;
      const c = camera.current;
      if (!time || calm() || e.timeStamp - b!.t > 60) return rest();
      // Suelto, sigue un poco hacia donde iba.
      const k = 2 ** (c.zoom - MAX_LEVEL);
      const push = GLIDE_MS / time / k;
      go({ x: c.x - (b!.x - a!.x) * push, y: c.y - (b!.y - a!.y) * push, zoom: c.zoom });
    };
    const click = (e: MouseEvent) => {
      if (!moved) return;
      e.stopPropagation();
      e.preventDefault();
      moved = false;
    };
    const twice = (e: MouseEvent) => {
      if ((e.target as Element).closest("button, a")) return;
      byHand();
      go(zoomAt(local(e), camera.current.zoom + 1));
    };
    let calmDown: ReturnType<typeof setTimeout>;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      byHand();
      const c = camera.current;
      Object.assign(c, zoomAt(local(e), c.zoom - clamp(e.deltaY, -120, 120) / 320));
      bound(c);
      paint();
      clearTimeout(calmDown);
      calmDown = setTimeout(rest, 160);
    };
    // Con el teclado, el punto al que se llega queda a la vista.
    const focus = (e: FocusEvent) => {
      const mark = (e.target as Element).closest<HTMLElement>(".rl-mark");
      if (!mark || !(e.target as Element).matches(":focus-visible")) return;
      byHand();
      const { x, y } = mark.dataset;
      go({ x: Number(x), y: Number(y), zoom: camera.current.zoom });
    };
    const resize = new ResizeObserver(([entry]) => {
      const first = !size.current.width;
      size.current = {
        width: entry!.contentRect.width,
        height: entry!.contentRect.height,
      };
      if (!size.current.width) return;
      if (aim.current === "all" && !before.current) showAll(first || undefined);
      else follow(first || undefined);
    });
    resize.observe(el);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("dblclick", twice);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("focusin", focus);
    return () => {
      stop();
      cancelAnimationFrame(queued);
      clearTimeout(calmDown);
      resize.disconnect();
      if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("dblclick", twice);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("focusin", focus);
      // Lo que se puso a mano se quita a mano.
      for (const img of images.current.values()) img.remove();
      images.current.clear();
      shown.current = "";
    };
  }, []);

  useLayoutEffect(() => {
    for (const el of marks.current!.children) put(el as HTMLElement);
  }, [pins]);

  useEffect(() => {
    if (size.current.width) fill();
  }, [tone]);

  // Al elegir una ruta, la cámara la lleva quien la eligió, con walk().
  const view = route ? route.id : pins.map((p) => p.id).join();
  const drawnRoute = useRef<MapRoute>(undefined);
  useLayoutEffect(() => {
    if (!route && pins.length === 0) return;
    // Las mismas paradas por otras calles: cambia la línea, y la cámara sigue donde estaba.
    const same = samePlaces(drawnRoute.current, route);
    drawnRoute.current = route;
    if (same) return;
    walker.current!.hidden = true;
    // Los nombres dependen de si hay ruta: se vuelve a decidir aunque no cambie el acercamiento.
    scale.current = 0;
    if (!route || before.current) showAll(!shown.current || undefined);
    else if (size.current.width) draw();
  }, [view]);

  const { top, bottom, left, right } = padding;
  useEffect(() => {
    if (!size.current.width) return;
    if (aim.current === "all") showAll();
    else if (aim.current !== "free") follow();
  }, [top, bottom, left, right]);

  useEffect(() => {
    const pin = pins.find((p) => p.id === selected);
    // Dentro de una ruta, la cámara la mueve walk().
    if (!pin || route || still) return;
    look("free");
    go({
      ...place([pin.longitude, pin.latitude]),
      zoom: Math.max(camera.current.zoom, STOP_ZOOM),
    });
  }, [selected, pins, route, still]);

  useEffect(() => onReady?.(), []);

  const wasGuiding = useRef(false);
  useLayoutEffect(() => {
    const el = me.current!;
    if (guide) {
      // La guía trae su propia ubicación.
      if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current);
      watch.current = undefined;
      const { x, y } = place(guide.me);
      Object.assign(el.dataset, { x, y });
      el.hidden = false;
      put(el);
      if (aim.current === "me" || (!wasGuiding.current && aim.current !== "all")) trackMe();
    } else if (wasGuiding.current) {
      el.hidden = true;
      if (before.current?.aim === "me") before.current.aim = "stop";
      if (aim.current === "me") look("free");
    }
    wasGuiding.current = !!guide;
  }, [guide]);

  const line = useMemo(() => drawing(lineOf(route)), [route]);
  const way = useMemo(() => drawing(guide?.line ?? []), [guide?.line]);

  return (
    <div
      ref={box}
      role="region"
      aria-label={route ? "Mapa de la ruta" : "Mapa de Loja con los negocios"}
      className="rl-map rl-flat"
      data-tone={tone}
      data-edition={EDITION}
      style={
        {
          "--rl-map-top": `${padding.top}px`,
          "--rl-map-bottom": `${padding.bottom}px`,
        } as CSSProperties
      }
    >
      <div ref={world} className="rl-flat-world">
        <div ref={ground} aria-hidden="true" />
        {line && (
          <svg
            key={route!.id}
            aria-hidden="true"
            className="rl-flat-walk"
            data-direct={route!.direct || undefined}
            width={line.width}
            height={line.height}
            style={{ left: line.x, top: line.y }}
          >
            {!route!.direct && <polyline points={line.points} stroke={palettes[tone].walkEdge} />}
            <polyline points={line.points} stroke={palettes[tone].walk} />
          </svg>
        )}
        {way && (
          <svg
            aria-hidden="true"
            className="rl-flat-walk rl-flat-guide"
            width={way.width}
            height={way.height}
            style={{ left: way.x, top: way.y }}
          >
            <polyline points={way.points} stroke={palettes[tone].walkEdge} />
            <polyline points={way.points} stroke={palettes[tone].guide} />
          </svg>
        )}
      </div>
      <div ref={marks} className="rl-flat-world">
        <div ref={walker} hidden className="rl-mark rl-mark-center">
          <div className="rl-walker" />
        </div>
        <div ref={me} hidden className="rl-mark rl-mark-center">
          <div
            className="rl-me"
            role="img"
            aria-label="Estás aquí"
            data-heading={guide?.heading !== undefined || undefined}
            style={{ rotate: `${guide?.heading ?? 0}deg` }}
          />
        </div>
        {pins.map((pin) => {
          const { x, y } = place([pin.longitude, pin.latitude]);
          return (
            <div key={pin.id} className="rl-mark" data-x={x} data-y={y}>
              <Pin pin={pin} selected={pin.id === selected} onSelect={(id) => choose.current(id)} />
            </div>
          );
        })}
      </div>
      <p className="rl-flat-credits">
        <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap
        </a>
      </p>
    </div>
  );
}
