/**
 * El mapa de la ruta, de día y de noche: calles de OpenStreetMap servidas por
 * OpenFreeMap (sin clave ni costo) y pintadas con nuestros colores.
 */
import type { StyleSpecification } from "maplibre-gl";

export const palettes = {
  day: {
    ground: "#edefee",
    block: "#e3e7e6",
    park: "#cfe3c9",
    water: "#a8cbe0",
    edge: "#d3d9dc",
    street: "#ffffff",
    avenue: "#ffe7b8",
    path: "#c6cfd0",
    building: "#fbfaf7",
    label: "#3f4c63",
    halo: "#f6f7f7",
    walk: "#e2492a",
    guide: "#1a73e8",
    walkEdge: "#ffffff",
  },
  night: {
    ground: "#0d1526",
    block: "#111b30",
    park: "#14323a",
    water: "#173a5c",
    edge: "#0a101e",
    street: "#26344f",
    avenue: "#4a4a4c",
    path: "#1d2942",
    building: "#1c2942",
    label: "#aeb9ce",
    halo: "#0d1526",
    walk: "#ff6b45",
    guide: "#5b9dff",
    walkEdge: "#0a101e",
  },
};
export type MapTone = keyof typeof palettes;

/** La ruta empieza invisible: RouteMap la dibuja de principio a fin. */
export const HIDDEN_LINE = [
  "step",
  ["line-progress"],
  "rgba(0,0,0,0)",
  2,
  "rgba(0,0,0,0)",
] as never;

export function mapStyle(tone: MapTone): StyleSpecification {
  const c = palettes[tone];
  const ofClass = (...v: string[]) => ["match", ["get", "class"], v, true, false] as never;
  const width = (a: number, b: number) =>
    ["interpolate", ["exponential", 1.6], ["zoom"], 12, a, 18, b] as never;
  const road = (id: string, color: string, filter: never, w: never) => ({
    id,
    type: "line" as const,
    source: "omt",
    "source-layer": "transportation",
    filter,
    layout: { "line-cap": "round" as const, "line-join": "round" as const },
    paint: { "line-color": color, "line-width": w },
  });
  const MAIN = ofClass("motorway", "trunk", "primary", "secondary"),
    MINOR = ofClass("tertiary", "minor", "service", "busway");
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      walk: {
        type: "geojson",
        lineMetrics: true,
        data: { type: "FeatureCollection", features: [] },
      },
      guide: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
    light: { anchor: "map", position: [1.3, 220, 35], intensity: 0.28, color: "#ffffff" },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": c.ground } },
      {
        id: "district",
        type: "fill",
        source: "omt",
        "source-layer": "landuse",
        filter: ofClass("school", "hospital", "commercial", "retail", "cemetery"),
        paint: { "fill-color": c.block },
      },
      {
        id: "forest",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ofClass("wood", "grass"),
        paint: { "fill-color": c.park, "fill-opacity": 0.75 },
      },
      {
        id: "park",
        type: "fill",
        source: "omt",
        "source-layer": "park",
        paint: { "fill-color": c.park },
      },
      {
        id: "lake",
        type: "fill",
        source: "omt",
        "source-layer": "water",
        paint: { "fill-color": c.water },
      },
      {
        id: "river",
        type: "line",
        source: "omt",
        "source-layer": "waterway",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.water, "line-width": width(1.5, 16) },
      },
      {
        ...road("path", c.path, ofClass("path", "track"), width(0.5, 3)),
        paint: { "line-color": c.path, "line-width": width(0.5, 3), "line-dasharray": [1, 2] },
      },
      road("edge-chica", c.edge, MINOR, width(1, 25)),
      road("edge-grande", c.edge, MAIN, width(3, 37)),
      road("street", c.street, MINOR, width(0.6, 21)),
      road("avenue", c.avenue, MAIN, width(2.2, 32)),
      {
        id: "walk-edge",
        type: "line",
        source: "walk",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": width(4, 17), "line-gradient": HIDDEN_LINE },
      },
      {
        id: "walk",
        type: "line",
        source: "walk",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": width(2.6, 10), "line-gradient": HIDDEN_LINE },
      },
      {
        id: "walk-direct",
        type: "line",
        source: "walk",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": c.walk,
          "line-width": width(2, 7),
          "line-dasharray": [0.1, 2],
          "line-opacity": 0,
        },
      },
      {
        id: "guide-edge",
        type: "line",
        source: "guide",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.walkEdge, "line-width": width(5, 21) },
      },
      {
        id: "guide",
        type: "line",
        source: "guide",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.guide, "line-width": width(3.4, 14) },
      },
      {
        id: "buildings",
        type: "fill-extrusion",
        source: "omt",
        "source-layer": "building",
        minzoom: 14.5,
        paint: {
          "fill-extrusion-color": c.building,
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14.5,
            0,
            15.6,
            ["coalesce", ["get", "render_height"], 6],
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.82,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "river-name",
        type: "symbol",
        source: "omt",
        "source-layer": "waterway",
        minzoom: 14,
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Italic"],
          "text-size": 12,
        },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.4 },
      },
      {
        id: "street-name",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 14.6,
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 320,
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 14.6, 10.5, 17, 13],
        },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.6 },
      },
    ],
  };
}
