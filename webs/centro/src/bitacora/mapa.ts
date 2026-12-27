/**
 * The map under the cards. Swiping the cards walks the route: the marker follows the real footpath and the camera goes with it.
 * Loaded after the cards: without signal or WebGL the board works the same, only without the map.
 */
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as Mapa, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import obrero from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { estilo, TONOS, type Tono } from './estilo';
import type { Estado, Parada, Salida } from './tipos';

type LL = [number, number];
interface Camara {
  lng: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
}
const RAD = Math.PI / 180;
const metros = (a: LL, b: LL) => Math.hypot((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) * 111_320;
const rumbo = (a: LL, b: LL) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD + 360) % 360;
const giro = (de: number, a: number) => ((a - de + 540) % 360) - 180;
/** The point at a share (0 to 1) of a line. */
function enLinea(l: LL[], f: number): LL {
  const pasos = l.slice(1).map((p, i) => metros(l[i], p));
  let queda = pasos.reduce((a, b) => a + b, 0) * f;
  for (let i = 0; i < pasos.length; i++) {
    if (queda <= pasos[i] && pasos[i]) {
      const k = queda / pasos[i];
      return [l[i][0] + (l[i + 1][0] - l[i][0]) * k, l[i][1] + (l[i + 1][1] - l[i][1]) * k];
    }
    queda -= pasos[i];
  }
  return l.at(-1)!;
}

export interface Opciones {
  caja: HTMLElement;
  tono: Tono;
  quieto: boolean;
  margen: () => { top: number; bottom: number; left: number; right: number };
  alTocar: (p: Parada) => void;
}

export function crearMapa({ caja, tono, quieto, margen, alTocar }: Opciones) {
  maplibregl.setWorkerUrl(obrero);
  const mapa: Mapa = new maplibregl.Map({
    container: caja,
    style: estilo(tono),
    center: [-79.2005, -4.0005],
    zoom: 13.2,
    pitch: 0,
    maxPitch: 65,
    minZoom: 11.5,
    maxZoom: 19,
    attributionControl: false,
    fadeDuration: quieto ? 0 : 250,
    canvasContextAttributes: { antialias: true },
  });
  mapa.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
  const gps = new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: false,
    showAccuracyCircle: true,
    fitBoundsOptions: { maxZoom: 16.5 },
  });
  mapa.addControl(gps, 'top-right');

  let salida: Salida | null = null,
    paradas: Parada[] = [],
    hitos = new Map<string, { marca: Marker; el: HTMLElement }>(),
    andado = new Set<string>();
  let trazo = 1,
    cuadro = 0,
    cam: Camara | null = null,
    meta: Camara | null = null,
    tono_ = tono;
  const caminante = new maplibregl.Marker({
    element: Object.assign(document.createElement('div'), { className: 'caminante', innerHTML: '<i></i>' }),
    pitchAlignment: 'map',
  });

  const linea = () => (salida ? salida.tramos.flatMap((t, i) => (i ? t.slice(1) : t)) : []);
  /** One line, coloured leg by leg: walked in grey, still ahead in red; `trazo` draws it on. */
  function pintar() {
    if (!salida || !mapa.getLayer('senda')) return;
    const c = TONOS[tono_],
      largos = salida.tramos.map((t) => t.slice(1).reduce((a, p, i) => a + metros(t[i], p), 0)),
      total = largos.reduce((a, b) => a + b, 0) || 1;
    const nada = 'rgba(0,0,0,0)';
    const escala = (color: (i: number) => string) => {
      const pasos: (number | string)[] = [];
      let en = 0;
      largos.forEach((l, i) => {
        if (i && en < trazo) pasos.push(en, color(i));
        en += l / total;
      });
      if (trazo < 1) pasos.push(Math.max(trazo, 0.0001), nada);
      return ['step', ['line-progress'], trazo <= 0 ? nada : color(0), ...(pasos.length ? pasos : [2, color(0)])] as never;
    };
    mapa.setPaintProperty(
      'senda',
      'line-gradient',
      escala((i) => (andado.has(paradas[i + 1]?.slug) ? c.andado : c.senda)),
    );
    mapa.setPaintProperty(
      'senda-filo',
      'line-gradient',
      escala(() => c.filo),
    );
  }
  function poner() {
    (mapa.getSource('senda') as GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: linea() },
    });
    pintar();
  }

  /** The free part of the screen, with room for the sign above its point. On a very low screen the map keeps 110 px, under the card if needed. */
  function libre() {
    const m = margen(),
      hueco = innerHeight - m.top - m.bottom,
      top = m.top + Math.max(0, Math.min(44, hueco - 150));
    return { ...m, top, bottom: Math.max(0, Math.min(m.bottom, innerHeight - top - 110)) };
  }

  /** The camera chases its goal a little every frame, so a quick swipe never jerks it. */
  function seguir() {
    cancelAnimationFrame(cuadro);
    const paso = () => {
      if (!meta) return;
      const aqui = mapa.getCenter();
      cam ??= { lng: aqui.lng, lat: aqui.lat, zoom: mapa.getZoom(), bearing: mapa.getBearing(), pitch: mapa.getPitch() };
      const k = quieto ? 1 : 0.11,
        g = giro(cam.bearing, meta.bearing);
      cam = {
        lng: cam.lng + (meta.lng - cam.lng) * k,
        lat: cam.lat + (meta.lat - cam.lat) * k,
        zoom: cam.zoom + (meta.zoom - cam.zoom) * k,
        pitch: cam.pitch + (meta.pitch - cam.pitch) * k,
        bearing: cam.bearing + g * k * 0.75,
      };
      mapa.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch, padding: libre() });
      if (
        Math.abs(meta.lng - cam.lng) + Math.abs(meta.lat - cam.lat) > 1e-6 ||
        Math.abs(meta.zoom - cam.zoom) > 0.002 ||
        Math.abs(g) > 0.1 ||
        Math.abs(meta.pitch - cam.pitch) > 0.1
      )
        cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
  }
  // A hand on the map stops the camera until the next swipe.
  const soltar = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) {
      cancelAnimationFrame(cuadro);
      cam = meta = null;
    }
  };
  mapa.on('dragstart', soltar);
  mapa.on('zoomstart', soltar);
  mapa.on('rotatestart', soltar);
  mapa.on('pitchstart', soltar);
  gps.on('geolocate', () => {
    cancelAnimationFrame(cuadro);
    cam = meta = null;
  });

  const llegada = (i: number): number => {
    const t = salida!.tramos[Math.max(0, i - 1)],
      fin = t.at(-1)!,
      antes = i ? enLinea(t, 0.55) : t[0];
    return i ? rumbo(antes, fin) : rumbo(t[0], enLinea(t, 0.6));
  };
  const lugar = (p: Parada): LL => [p.sedes[0].lng, p.sedes[0].lat];

  const listo = new Promise<void>((ok) =>
    mapa.once('load', () => {
      caja.classList.add('listo');
      ok();
    }),
  );
  void listo.then(() => setTimeout(() => caja.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 5000)); // the credit folds into its button
  mapa.on('style.load', poner);

  return {
    listo,
    /** A new outing: seen whole first, while the route draws itself, then from the first stop. */
    async salida(s: Salida, ps: Parada[]) {
      await listo;
      salida = s;
      paradas = ps;
      trazo = quieto ? 1 : 0;
      hitos.forEach((h) => h.marca.remove());
      hitos = new Map();
      ps.forEach((p, i) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `hito${p.lujo ? ' de-lujo' : ''}`;
        el.style.setProperty('--c', p.color);
        el.style.setProperty('--t', p.tinta);
        el.style.setProperty('--i', String(i));
        el.setAttribute('aria-label', `Parada ${p.num}: ${p.nombre}`);
        el.tabIndex = -1;
        const letrero = document.createElement('span'),
          num = document.createElement('b'),
          nom = document.createElement('i');
        num.textContent = String(p.num);
        nom.textContent = p.nombre;
        letrero.append(num, nom);
        el.append(letrero);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          alTocar(p);
        });
        hitos.set(p.slug, { el, marca: new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(lugar(p)).addTo(mapa) });
      });
      poner();
      const l = linea(),
        xs = l.map((c) => c[0]),
        ys = l.map((c) => c[1]),
        m = libre(),
        [w, e, so, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      // The whole outing inside the free part of the screen, with room for the signs.
      const zoom = Math.log2(
        (Math.min(
          Math.max(60, innerWidth - m.left - m.right - 70) / (e - w),
          Math.max(60, innerHeight - m.top - m.bottom - 76) / (n - so),
        ) *
          360) /
          512,
      );
      if (quieto) return;
      meta = { lng: (w + e) / 2, lat: (so + n) / 2, zoom: Math.min(zoom, 15.6), bearing: 0, pitch: 12 };
      seguir();
      const t0 = performance.now(),
        dura = 1700;
      await new Promise<void>((ok) => {
        const f = (t: number) => {
          if (salida !== s) return ok();
          const x = Math.min(1, (t - t0) / dura);
          trazo = 1 - (1 - x) ** 3;
          pintar();
          if (x < 1) requestAnimationFrame(f);
          else ok();
        };
        requestAnimationFrame(f);
      });
    },
    /** Between the visible stops a and b, a share f of the way (0 = at a). */
    andar(a: number, b: number, f: number) {
      if (!salida || !paradas[a]) return;
      const x = f * f * (3 - 2 * f);
      let aqui = lugar(paradas[a]),
        bajo = 0;
      if (b > a && f > 0) {
        const camino = salida.tramos.slice(a, b).flatMap((t, i) => (i ? t.slice(1) : t));
        aqui = enLinea(camino, f);
        bajo = Math.sin(Math.PI * f) * Math.min(1.1, camino.slice(1).reduce((s, p, i) => s + metros(camino[i], p), 0) / 420);
      }
      const g = llegada(a),
        h = b > a ? llegada(b) : g;
      caminante.setLngLat(aqui).addTo(mapa);
      meta = { lng: aqui[0], lat: aqui[1], zoom: 16.7 - bajo, bearing: g + giro(g, h) * x, pitch: 56 };
      seguir();
    },
    marcar(activa: string | null, visibles: Set<string>, estados: Map<string, Estado>) {
      andado = new Set([...estados].filter(([, e]) => e).map(([s]) => s));
      hitos.forEach(({ el, marca }, slug) => {
        el.dataset.e = estados.get(slug) ?? '';
        el.classList.toggle('activo', slug === activa);
        el.classList.toggle('aparte', !visibles.has(slug));
        marca.getElement().style.zIndex = slug === activa ? '3' : '';
      });
      pintar();
    },
    tono(t: Tono) {
      tono_ = t;
      mapa.setStyle(estilo(t));
    },
    ubicar: () => gps.trigger(),
    medir: () => {
      mapa.resize();
      if (meta) seguir();
    },
  };
}
