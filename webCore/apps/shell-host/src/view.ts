import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { isLite } from "@localidad/site-kit";
import { onStage } from "./embed";

/** Las secciones son iguales en todos los negocios, con el mismo orden. */
export type View = "carta" | "reservar" | "premios" | "pedido";

/** La página que corresponde a una dirección. En computadora el pedido va al lado de la carta. */
const pageOf = (url: string) => {
  const name = new URL(url).hash.slice(1) || "carta";
  return name === "pedido" && matchMedia("(min-width: 1024px)").matches ? "carta" : name;
};

/**
 * Entre secciones, lo que estaba se desvanece y lo nuevo aparece en su lugar. El pedido del
 * celular trae su propia animación.
 */
const subscribe = (cb: () => void) => {
  const go = (e: HashChangeEvent) => {
    const [from, to] = [pageOf(e.oldURL), pageOf(e.newURL)];
    const still =
      from === to ||
      from === "pedido" ||
      to === "pedido" ||
      !onStage.now ||
      // La versión ligera tiene su propio fundido, que no fotografía la página entera.
      isLite() ||
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return cb();
    document.startViewTransition(() => flushSync(cb));
  };
  addEventListener("hashchange", go);
  return () => removeEventListener("hashchange", go);
};

export function useView(available: View[]): View {
  const name = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  return available.find((v) => v === name) ?? available[0] ?? "carta";
}

/** Lo que hay detrás del pedido, y cómo volver a ello. */
export function useBehind(view: View) {
  const last = useRef<View>("carta");
  const inside = useRef(false);
  if (view !== "pedido") {
    last.current = view;
    inside.current = true;
  }
  const back = useCallback(() => {
    // Si se abrió desde esta página, cerrar es volver: así el botón "atrás" no lo reabre.
    if (!inside.current) return location.replace(`#${last.current}`);
    history.back();
    // El historial es de toda la app: si "atrás" fue a otra cosa, se cierra igual.
    setTimeout(() => {
      if (location.hash === "#pedido") location.replace(`#${last.current}`);
    }, 250);
  }, []);
  return [view === "pedido" ? last.current : view, back] as const;
}

/** Dónde quedó cada sección, para volver al mismo plato. */
const places = new Map<View, number>();
history.scrollRestoration = "manual";

/** Al volver a una sección, queda donde la persona la dejó. */
export function usePlaceInPage(view: View) {
  useLayoutEffect(() => {
    const top = places.get(view) ?? 0;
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
