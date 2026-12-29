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

/** Por dónde se pasó dentro de este negocio, y cuánto medía el historial al llegar. */
let trail: { view: View; length: number }[] = [];
const step = (view: View) => ({ view, length: history.length });

// La app abrió el negocio en esta sección: desde aquí, "atrás" vuelve al mapa.
addEventListener("rl:ir", (e) => {
  trail = [step((e as CustomEvent<View>).detail)];
});

/** Regresa a la sección anterior. Devuelve false si ya se está en la primera. */
export function stepBack() {
  const last = trail.at(-1);
  const before = trail.at(-2);
  if (!last || !before) return false;
  // Si nada más entró al historial, se retrocede de verdad y el botón del celular
  // queda de acuerdo. El navegador deja de contar en 50.
  if (history.length === last.length && history.length < 50) history.back();
  else location.replace(`#${before.view}`);
  return true;
}

/** Dónde quedó cada sección, para volver al mismo plato. */
const places = new Map<View, number>();
history.scrollRestoration = "manual";

/** Lleva la cuenta del camino y deja cada sección donde la persona la dejó. */
export function useTrail(view: View) {
  useLayoutEffect(() => {
    const at = trail.findIndex((t) => t.view === view);
    trail = at >= 0 ? trail.slice(0, at + 1) : [...trail, step(view)];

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
