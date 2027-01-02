import { nowInLoja } from "@localidad/api-sdk";
import type { MapTone } from "./style";

/** De noche en Loja, el mapa se ve de noche. */
export function toneNow(at = new Date()): MapTone {
  const { time } = nowInLoja(at);
  return time >= "06:15" && time < "18:30" ? "day" : "night";
}
