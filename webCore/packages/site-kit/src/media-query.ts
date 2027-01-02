import { useSyncExternalStore } from "react";

const watch = (query: string) => {
  const media = matchMedia(query);
  const subscribe = (cb: () => void) => {
    media.addEventListener("change", cb);
    return () => media.removeEventListener("change", cb);
  };
  return () => useSyncExternalStore(subscribe, () => media.matches);
};

/** Pantalla ancha: hay espacio para dos columnas. */
export const useDesktop = watch("(min-width: 1024px)");
/** De tableta para arriba: caben tres columnas angostas. */
export const useTablet = watch("(min-width: 768px)");
