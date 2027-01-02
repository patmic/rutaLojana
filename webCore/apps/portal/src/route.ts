import { useSyncExternalStore } from "react";

/** Las que van en el panel, con el mapa al lado. */
const panelPages = ["mapa", "pedidos", "reservas", "premios", "n"] as const;
/** Las que ocupan toda la pantalla. */
const fullPages = ["yo", "privacidad", "aceptar", "cupon"] as const;
export type PanelPage = (typeof panelPages)[number];
export type FullPage = (typeof fullPages)[number];
/** El QR se abre encima de lo que se esté viendo, sin cambiarlo. */
export type Page = PanelPage | FullPage | "qr";

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

/** Rutas con # para que el portal funcione igual en cualquier servidor. */
const useHash = () => useSyncExternalStore(subscribe, () => location.hash);

export function usePage(): Page {
  const name = useHash().split("/")[1];
  return [...panelPages, ...fullPages, "qr" as const].find((p) => p === name) ?? "mapa";
}

export const isFull = (p: Page): p is FullPage => fullPages.some((f) => f === p);

/** Lo que sigue al nombre de la página: el enlace de #/aceptar/…, el código de #/cupon/… o el negocio de #/n/…. */
export const useParam = () => useHash().split("/")[2] ?? "";

/** La sección del negocio: #/n/<negocio>/reservar. */
export const useSubview = () => useHash().split("/")[3] ?? "";
