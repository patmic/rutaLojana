import { useLayoutEffect, useSyncExternalStore } from "react";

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

/** Dónde quedó cada sección, para volver al mismo plato. */
const places = new Map<View, number>();
history.scrollRestoration = "manual";

/** Al volver a una sección, queda donde la persona la dejó. */
export function usePlaceInPage(view: View) {
  useLayoutEffect(() => {
    // El pedido se lee siempre desde el principio.
    const top = view === "pedido" ? 0 : (places.get(view) ?? 0);
    let frames = 0;
    let turn = 0;
    // La portada vuelve a medirse en los primeros cuadros: se insiste hasta que asiente.
    const place = () => {
      scrollTo({ top, behavior: "instant" });
      if (top && ++frames < 12) turn = requestAnimationFrame(place);
      else turn = 0;
    };
    place();
    const keep = () => {
      if (!turn) places.set(view, scrollY);
    };
    // Si la persona mueve la página mientras tanto, manda ella.
    const release = () => {
      cancelAnimationFrame(turn);
      turn = 0;
    };
    addEventListener("scroll", keep, { passive: true });
    addEventListener("touchstart", release, { passive: true });
    addEventListener("wheel", release, { passive: true });
    return () => {
      release();
      removeEventListener("scroll", keep);
      removeEventListener("touchstart", release);
      removeEventListener("wheel", release);
    };
  }, [view]);
}
