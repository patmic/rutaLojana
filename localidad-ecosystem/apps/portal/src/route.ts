import { useSyncExternalStore } from "react";

export type Page = "mapa" | "pedidos" | "premios" | "yo" | "privacidad" | "aceptar";
const pages: Page[] = ["mapa", "pedidos", "premios", "yo", "privacidad", "aceptar"];

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

/** Rutas con # para que el portal funcione igual en cualquier servidor. */
export function usePage(): Page {
  const name = useSyncExternalStore(subscribe, () => location.hash).split("/")[1];
  return pages.find((p) => p === name) ?? "mapa";
}

/** Lo que sigue al nombre de la página, como el enlace de #/aceptar/<enlace>. */
export function useParam() {
  return useSyncExternalStore(subscribe, () => location.hash).split("/")[2] ?? "";
}
