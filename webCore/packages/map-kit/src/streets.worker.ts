import type { LngLat } from "./line";
import { Streets, type StreetData, type Travel } from "./streets";

export interface Ask {
  id: number;
  url: string;
  pairs: [LngLat, LngLat][];
  by: Travel;
  heading?: number;
}

/** Aparte, para que calcular un camino nunca trabe el mapa. */
let streets: Promise<Streets> | undefined;
const load = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return new Streets((await res.json()) as StreetData);
};

addEventListener("message", async ({ data }: MessageEvent<Ask>) => {
  try {
    streets ??= load(data.url);
    const city = await streets;
    const ways = data.pairs.map(([a, b]) => city.find(a, b, data.by, data.heading));
    postMessage({ id: data.id, ways });
  } catch {
    // Sin señal para traer las calles: el siguiente pedido vuelve a intentarlo.
    streets = undefined;
    postMessage({ id: data.id });
  }
});
