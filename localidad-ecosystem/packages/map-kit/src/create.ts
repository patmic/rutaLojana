import * as maplibregl from "maplibre-gl";
import worker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapStyle, type MapTone } from "./style";

/** Parque Central de Loja. */
export const LOJA: [number, number] = [-79.2005, -3.9965];

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lanza un error si el equipo no puede dibujar el mapa (sin WebGL). */
export function createMap(container: HTMLElement, tone: MapTone, zoom = 14.2) {
  maplibregl.setWorkerUrl(worker);
  const map = new maplibregl.Map({
    container,
    style: mapStyle(tone),
    center: LOJA,
    zoom,
    maxPitch: 60,
    minZoom: 10,
    maxZoom: 19,
    attributionControl: false,
    fadeDuration: calm() ? 0 : 250,
    canvasContextAttributes: { antialias: true },
    locale: {
      "AttributionControl.ToggleAttribution": "Ver créditos del mapa",
      "GeolocateControl.FindMyLocation": "Ver dónde estoy",
      "GeolocateControl.LocationNotAvailable": "Ubicación no disponible",
      "NavigationControl.ZoomIn": "Acercar",
      "NavigationControl.ZoomOut": "Alejar",
      "Marker.Title": "Marcador",
      "Map.Title": "Mapa de Loja",
    },
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  // El crédito se pliega en su botón después de un momento.
  map.once("load", () => {
    setTimeout(() => {
      container
        .querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
    }, 4000);
  });
  return map;
}

export { maplibregl };
