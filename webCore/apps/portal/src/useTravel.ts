import { findWays, type Travel, type Way } from "@localidad/map-kit";
import { read, write } from "@localidad/site-kit";
import { useEffect, useMemo, useState } from "react";
import { alongWays, needsWays, type Walk } from "./walk";

const KEY = "rl:modo";

/** A pie o en vehículo. Se recuerda en el equipo. */
export function useMode() {
  const [by, setBy] = useState<Travel>(() => (read(KEY) === "car" ? "car" : "foot"));
  const choose = (next: Travel) => {
    setBy(next);
    write(KEY, next);
  };
  return [by, choose] as const;
}

const keyOf = (w: Walk, by: Travel) => `${w.map.id}:${by}:${w.map.points.join()}`;

/**
 * Las rutas por las calles que tocan según el modo. Las de a pie ya vienen guardadas; el resto se
 * calcula en el teléfono, primero la que se está viendo. Mientras tanto queda la que había.
 */
export function useTravel(
  walks: Walk[],
  current: string | undefined,
  by: Travel,
  onFail: () => void,
) {
  const [found, setFound] = useState<ReadonlyMap<string, (Way | null)[]>>(new Map());
  const todo = walks
    .filter((w) => needsWays(w, by) && !found.has(keyOf(w, by)))
    .sort((a, b) => Number(b.id === current) - Number(a.id === current));
  const next = todo[0];
  const key = next && keyOf(next, by);
  useEffect(() => {
    if (!next || !key) return;
    let live = true;
    const { points } = next.map;
    findWays(
      points.slice(1).map((p, i) => [points[i]!, p]),
      by,
    ).then(
      (ways) => live && setFound((all) => new Map(all).set(key, ways)),
      () => live && onFail(),
    );
    return () => {
      live = false;
    };
  }, [key]);
  return useMemo(
    () =>
      walks.map((w) => {
        const ways = needsWays(w, by) ? found.get(keyOf(w, by)) : undefined;
        return ways ? alongWays(w, ways, by) : w;
      }),
    [walks, by, found],
  );
}
