export type LngLat = [number, number];

const RAD = Math.PI / 180;

export const metersBetween = (a: LngLat, b: LngLat) =>
  Math.hypot((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) * 111_320;

/** Rumbo de a hacia b, en grados desde el norte. */
export const bearingOf = (a: LngLat, b: LngLat) =>
  (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD + 360) % 360;

/** El giro más corto entre dos rumbos, de -180 a 180. */
export const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export const lengthOf = (line: LngLat[]) =>
  line.slice(1).reduce((sum, p, i) => sum + metersBetween(line[i]!, p), 0);

/** Punto que está a una fracción (0 a 1) de la línea. */
export function pointAt(line: LngLat[], share: number): LngLat {
  let left = lengthOf(line) * share;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const step = metersBetween(a, b);
    if (step && left <= step) {
      const k = left / step;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    left -= step;
  }
  return line.at(-1)!;
}
