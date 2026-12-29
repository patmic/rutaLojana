import { runtimeConfig } from "@localidad/api-sdk";
import { useEffect, useState } from "react";

/** Dentro de la app, que trae el mapa y las demás páginas. */
export const embedded = window.parent !== window;
/** Lo que lleva al portal sale del marco. */
export const portalTarget = embedded ? "_top" : undefined;

/** De cualquier sección a la ruta, de un toque. Entre secciones están las pestañas. */
export function goBack() {
  if (embedded) window.parent.postMessage({ type: "rl:volver" }, "*");
  else location.assign(runtimeConfig().portalUrl);
}

/**
 * La app prepara la página antes de mostrarla: `seen` dice si ya se ve, y `room`,
 * cuánto espacio dejan arriba a la derecha los botones del panel.
 */
export function useStage() {
  const [stage, setStage] = useState({ seen: !embedded, room: 0 });
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; room?: number } | null;
      if (e.source === window.parent && data?.type === "rl:visible")
        setStage({ seen: true, room: data.room ?? 0 });
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);
  return stage;
}
