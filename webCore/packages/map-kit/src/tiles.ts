/**
 * El mapa 2D está hecho de imágenes ya dibujadas: el celular solo las mueve. Las dibuja
 * `herramientas/dibujar-mapa.mjs` con los mismos colores del mapa 3D. Si un negocio queda
 * fuera de estas zonas, se amplían aquí y se vuelve a correr.
 */
type Box = [west: number, south: number, east: number, north: number];
const CITY: Box = [-79.228, -4.036, -79.176, -3.958];
const CENTER: Box = [-79.2115, -4.0185, -79.1875, -3.9745];

/** Qué parte de la ciudad hay en cada acercamiento. */
export const LEVELS: Record<number, Box> = { 14: CITY, 15: CITY, 16: CITY, 17: CENTER };
export const MIN_LEVEL = 14;
export const MAX_LEVEL = 17;
/** Lo que mide cada imagen en pantalla. En el archivo mide el doble, para que se vea nítida. */
export const TILE = 256;
/** Cambia si se vuelven a dibujar: así nadie se queda con las anteriores. */
export const EDITION = "1";
/** Las calles con las que se calculan los caminos. Las prepara `herramientas/trazar-calles.mjs`. */
export const STREETS = "1";

/** Posición en el mapa completo a ese acercamiento, en píxeles. */
export function project([lng, lat]: readonly [number, number], level: number) {
  const size = TILE * 2 ** level;
  const s = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size,
  };
}

/** Columnas y filas de imágenes que existen en un acercamiento. */
export function rangeOf(level: number) {
  const [west, south, east, north] = LEVELS[level]!;
  const a = project([west, north], level);
  const b = project([east, south], level);
  return {
    x0: Math.floor(a.x / TILE),
    y0: Math.floor(a.y / TILE),
    x1: Math.floor(b.x / TILE),
    y1: Math.floor(b.y / TILE),
  };
}

export const tilePath = (tone: string, level: number, x: number, y: number) =>
  `mapa/${EDITION}/${tone}/${level}/${x}-${y}.webp`;
