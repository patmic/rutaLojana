import { useSyncExternalStore } from "react";

/** Las secciones son iguales en todos los negocios, con el mismo orden. */
export type View = "carta" | "reservar" | "premios" | "pedido";

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

export function useView(available: View[]): View {
  const name = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  return available.find((v) => v === name) ?? available[0] ?? "carta";
}
