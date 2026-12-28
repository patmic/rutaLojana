/**
 * El mapa de la ruta, de día y de noche: calles de OpenStreetMap servidas por
 * OpenFreeMap (sin clave ni costo) y pintadas con nuestros colores.
 */
import type { StyleSpecification } from "maplibre-gl";

export const palettes = {
  day: {
    ground: "#e9eeeb",
    block: "#dfe7e3",
    park: "#c4dccb",
    water: "#a9cfdc",
    edge: "#cfd9d4",
    street: "#ffffff",
    avenue: "#fff3d6",
    path: "#c3cec8",
    building: "#f7faf8",
    label: "#40524b",
    halo: "#f3f6f4",
    walk: "#e5311d",
    walkEdge: "#ffffff",
  },
  night: {
    ground: "#0d1614",
    block: "#101c19",
    park: "#123026",
    water: "#12323d",
    edge: "#0a1210",
    street: "#23332e",
    avenue: "#3a4437",
    path: "#1c2a26",
    building: "#1b2925",
    label: "#a9bbb4",
    halo: "#0d1614",
    walk: "#ff5b3d",
    walkEdge: "#0a1210",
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
