import type { LngLat } from "./line";
import type { Travel, Way } from "./streets";
import type { Ask } from "./streets.worker";
import { STREETS } from "./tiles";

let worker: Worker | undefined;
let last = 0;
const waiting = new Map<
  number,
  { done: (ways: (Way | null)[]) => void; fail: (e: Error) => void }
>();
const failAll = () => {
  for (const w of waiting.values()) w.fail(new Error("Sin caminos"));
  waiting.clear();
};

/**
 * El camino por las calles entre cada par de puntos, a pie o en vehículo. Las calles se traen la
 * primera vez que hacen falta. Falla si no hay señal para traerlas; un camino es null si uno de
 * sus puntos está lejos de Loja.
 */
export function findWays(pairs: [LngLat, LngLat][], by: Travel, heading?: number) {
  if (!worker) {
    worker = new Worker(new URL("./streets.worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<{ id: number; ways?: [] }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ways) w?.done(data.ways);
      else w?.fail(new Error("Sin caminos"));
    });
    worker.addEventListener("error", () => {
      worker = undefined;
      failAll();
    });
  }
  return new Promise<(Way | null)[]>((done, fail) => {
    const id = ++last;
    waiting.set(id, { done, fail });
    const url = new URL(`/calles/${STREETS}.json`, location.href).href;
    worker!.postMessage({ id, url, pairs, by, heading } satisfies Ask);
  });
}
