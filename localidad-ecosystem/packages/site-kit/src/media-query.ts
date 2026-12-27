import { useSyncExternalStore } from "react";

const desktop = matchMedia("(min-width: 1024px)");
const subscribe = (cb: () => void) => {
  desktop.addEventListener("change", cb);
  return () => desktop.removeEventListener("change", cb);
};

/** Pantalla ancha: hay espacio para dos columnas. */
export const useDesktop = () => useSyncExternalStore(subscribe, () => desktop.matches);
