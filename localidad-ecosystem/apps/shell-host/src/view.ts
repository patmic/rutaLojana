import type { ModuleKey } from "@localidad/api-sdk";
import { useSyncExternalStore } from "react";

export type View = "carta" | "reservar" | "premios" | "pedido";

/** Las tres secciones son iguales en todos los negocios, con el mismo orden. */
export const viewModule: Record<View, ModuleKey> = {
  carta: "catalog",
  reservar: "reservations",
  premios: "loyalty",
  pedido: "orders",
};

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

export function useView(available: View[]): View {
  const name = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  return available.find((v) => v === name) ?? available[0] ?? "carta";
}
