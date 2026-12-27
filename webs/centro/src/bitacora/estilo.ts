/** Map style of the board, by day and by night: OpenMapTiles vectors from OpenFreeMap, painted with our own colours. */
import type { StyleSpecification } from 'maplibre-gl';

export const TONOS = {
  dia: {
    suelo: '#e9eeeb',
    manzana: '#dfe7e3',
    parque: '#c4dccb',
    agua: '#a9cfdc',
    borde: '#cfd9d4',
    calle: '#ffffff',
    avenida: '#fff3d6',
    sendero: '#c3cec8',
    edificio: '#f7faf8',
    letra: '#40524b',
    halo: '#f3f6f4',
    senda: '#e5311d',
    andado: '#8d9b95',
    filo: '#ffffff',
  },
  noche: {
    suelo: '#0d1614',
    manzana: '#101c19',
    parque: '#123026',
    agua: '#12323d',
    borde: '#0a1210',
    calle: '#23332e',
    avenida: '#3a4437',
    sendero: '#1c2a26',
    edificio: '#1b2925',
    letra: '#a9bbb4',
    halo: '#0d1614',
    senda: '#ff5b3d',
    andado: '#5a6a64',
    filo: '#0a1210',
  },
};
export type Tono = keyof typeof TONOS;
/** The route starts invisible; mapa.ts paints it leg by leg. */
const NADA = ['step', ['line-progress'], 'rgba(0,0,0,0)', 2, 'rgba(0,0,0,0)'] as never;

export function estilo(tono: Tono): StyleSpecification {
  const c = TONOS[tono];
  const clase = (...v: string[]) => ['match', ['get', 'class'], v, true, false] as never;
  const ancho = (a: number, b: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 12, a, 18, b] as never;
  const via = (id: string, color: string, filtro: never, w: never) => ({
    id,
    type: 'line' as const,
    source: 'omt',
    'source-layer': 'transportation',
    filter: filtro,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: { 'line-color': color, 'line-width': w },
  });
  const GRANDES = clase('motorway', 'trunk', 'primary', 'secondary'),
    CHICAS = clase('tertiary', 'minor', 'service', 'busway');
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      senda: { type: 'geojson', lineMetrics: true, data: { type: 'FeatureCollection', features: [] } },
    },
    light: { anchor: 'map', position: [1.3, 220, 35], intensity: 0.28, color: '#ffffff' },
    layers: [
      { id: 'suelo', type: 'background', paint: { 'background-color': c.suelo } },
      {
        id: 'barrio',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landuse',
        filter: clase('school', 'hospital', 'commercial', 'retail', 'cemetery'),
        paint: { 'fill-color': c.manzana },
      },
      {
        id: 'monte',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landcover',
        filter: clase('wood', 'grass'),
        paint: { 'fill-color': c.parque, 'fill-opacity': 0.75 },
      },
      { id: 'parque', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.parque } },
      { id: 'lago', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.agua } },
      {
        id: 'rio',
        type: 'line',
        source: 'omt',
        'source-layer': 'waterway',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.agua, 'line-width': ancho(1.5, 16) },
      },
      {
        ...via('sendero', c.sendero, clase('path', 'track'), ancho(0.5, 3)),
        paint: { 'line-color': c.sendero, 'line-width': ancho(0.5, 3), 'line-dasharray': [1, 2] },
      },
      via('borde-chica', c.borde, CHICAS, ancho(1, 25)),
      via('borde-grande', c.borde, GRANDES, ancho(3, 37)),
      via('calle', c.calle, CHICAS, ancho(0.6, 21)),
      via('avenida', c.avenida, GRANDES, ancho(2.2, 32)),
      {
        id: 'senda-filo',
        type: 'line',
        source: 'senda',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.filo, 'line-width': ancho(4, 17), 'line-gradient': NADA },
      },
      {
        id: 'senda',
        type: 'line',
        source: 'senda',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.senda, 'line-width': ancho(2.6, 10), 'line-gradient': NADA },
      },
      {
        id: 'edificios',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 14.5,
        paint: {
          'fill-extrusion-color': c.edificio,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.6, ['coalesce', ['get', 'render_height'], 6]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.82,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'nombre-rio',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'waterway',
        minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 12 },
        paint: { 'text-color': c.letra, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
      },
      {
        id: 'nombre-calle',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 14.6,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14.6, 10.5, 17, 13],
        },
        paint: { 'text-color': c.letra, 'text-halo-color': c.halo, 'text-halo-width': 1.6 },
      },
    ],
  };
}
