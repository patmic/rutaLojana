import { Button, Sheet, toast } from "@localidad/design-system";
import { read, socialApp, write } from "@localidad/site-kit";
import { Copy, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";

const SEEN_KEY = "rl:puerta";
const visit = () => sessionStorage;
/** TikTok, Instagram y Facebook abren los enlaces dentro de ellos, con un navegador limitado. */
export const inside = socialApp();
const apple = /iPhone|iPad/.test(navigator.userAgent);
const browser = apple ? "Safari" : "Chrome";

/** La misma página, en Chrome. Solo Android deja pedirlo desde un enlace. */
const chromeUrl = () =>
  `intent://${location.host}${location.pathname}${location.search}${location.hash}` +
  "#Intent;scheme=https;package=com.android.chrome;end";

/** Pide abrir la ventana desde el botón de arriba. */
export const openDoor = () => dispatchEvent(new Event("rl:puerta"));

/**
 * Para quien llega desde una red social: seguir en la app o continuar aquí. Sale una vez por
 * visita, cuando termina la animación de entrada, y se puede cerrar desde el primer momento.
 */
export function Door({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  /** No se abrió desde aquí: se explica cómo hacerlo desde el menú de la red social. */
  const [byHand, setByHand] = useState(false);
  useEffect(() => {
    if (!inside) return;
    const show = () => {
      setByHand(false);
      setOpen(true);
    };
    addEventListener("rl:puerta", show);
    return () => removeEventListener("rl:puerta", show);
  }, []);
  useEffect(() => {
    if (!inside || !ready || read<boolean>(SEEN_KEY, visit)) return;
    const timer = setInterval(() => {
      // Espera a que el telón termine de subir.
      if (document.querySelector("#entrada, dialog[open]")) return;
      clearInterval(timer);
      write(SEEN_KEY, true, visit);
      setOpen(true);
    }, 150);
    return () => clearInterval(timer);
  }, [ready]);
  if (!inside) return null;

  const leave = () => {
    if (apple) return setByHand(true);
    // En un marco aparte: si la red social no entiende el enlace, el error no tapa la app.
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.src = chromeUrl();
    document.body.append(frame);
    setTimeout(() => {
      frame.remove();
      if (!document.hidden) setByHand(true);
    }, 1500);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("Enlace copiado.");
    } catch {
      toast("No se pudo copiar. Ábrelo desde el menú de arriba.", "info");
    }
  };
  return (
    <Sheet
      open={open}
      title={byHand ? `Ábrela en ${browser}` : "¿Cómo quieres verla?"}
      onClose={() => setOpen(false)}
    >
      {byHand ? (
        <div className="grid gap-4 pb-1">
          <p className="text-pretty text-lg leading-snug">
            En {inside}, toca los tres puntos de arriba y elige{" "}
            <strong>Abrir en el navegador</strong>.
          </p>
          <Button variant="secondary" onClick={() => void copy()}>
            <Copy aria-hidden="true" className="size-5" /> Copiar el enlace
          </Button>
          <Button onClick={() => setOpen(false)}>Seguir aquí</Button>
        </div>
      ) : (
        <div className="grid gap-4 pb-1">
          <p className="text-pretty text-lg leading-snug">
            En {browser} tienes el mapa en 3D y tu cuenta queda abierta. Aquí, en {inside}, ves una
            versión más ligera.
          </p>
          <Button onClick={leave}>
            <ExternalLink aria-hidden="true" className="size-5" /> Abrir en {browser}
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Seguir aquí
          </Button>
        </div>
      )}
    </Sheet>
  );
}
