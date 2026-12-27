import { useSyncExternalStore } from "react";

export type Page = "mapa" | "pedidos" | "premios" | "yo" | "privacidad";
const pages: Page[] = ["mapa", "pedidos", "premios", "yo", "privacidad"];

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

/** Rutas con # para que el portal funcione igual en cualquier servidor. */
export function usePage(): Page {
  const name = useSyncExternalStore(subscribe, () => location.hash).split("/")[1];
  return pages.find((p) => p === name) ?? "mapa";
}

const desktop = matchMedia("(min-width: 1024px)");
const onDesktop = (cb: () => void) => {
  desktop.addEventListener("change", cb);
  return () => desktop.removeEventListener("change", cb);
};
export const useDesktop = () => useSyncExternalStore(onDesktop, () => desktop.matches);
