import { runtimeConfig } from "@localidad/api-sdk";
import "@maplibre/maplibre-gl-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(workerUrl);

export const LOJA: L.LatLngTuple = [-3.9931, -79.2042];

/** Mapa base común. El proveedor se cambia con PUBLIC_MAP_STYLE_URL. */
export function createMap(box: HTMLElement, options: L.MapOptions) {
  const map = L.map(box, { center: LOJA, maxZoom: 19, ...options });
  L.maplibreGL({ style: runtimeConfig().mapStyleUrl }).addTo(map);
  return map;
}

export { L };
