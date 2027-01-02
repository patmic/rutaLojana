import type { LoyaltyLevel } from "@localidad/api-sdk";

/** Nivel de quien ya ganó esas estrellas. Canjear premios no lo baja. */
export function levelOf(levels: LoyaltyLevel[], earned: number) {
  const index = Math.max(
    0,
    levels.findLastIndex((l) => earned >= l.from),
  );
  return { index, level: levels[index], next: levels[index + 1] };
}
