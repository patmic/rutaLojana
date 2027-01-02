import { Button } from "@localidad/design-system";
import { Share, SquarePlus } from "lucide-react";
import { useEffect, useState } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
// El aviso del navegador llega una vez, apenas abre la página.
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  saved = e as InstallEvent;
  listeners.forEach((l) => l());
});

const installed = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;
// iPadOS se presenta como Mac, pero tiene pantalla táctil.
const isApple = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function useInstall() {
  const [event, setEvent] = useState(saved);
  useEffect(() => {
    const update = () => setEvent(saved);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return { event, available: !installed() && (!!event || isApple()) };
}

export function Install({ state }: { state: ReturnType<typeof useInstall> }) {
  if (state.event)
    return (
      <Button
        className="justify-self-start"
        onClick={async () => {
          await state.event!.prompt();
          const { outcome } = await state.event!.userChoice;
          if (outcome === "accepted") {
            saved = null;
            listeners.forEach((l) => l());
          }
        }}
      >
        Instalar Ruta Lojana
      </Button>
    );
  return (
    <ol className="grid gap-3">
      <li className="flex items-center gap-3">
        <Share aria-hidden="true" className="size-6 shrink-0" /> En Safari, toca Compartir.
      </li>
      <li className="flex items-center gap-3">
        <SquarePlus aria-hidden="true" className="size-6 shrink-0" /> Elige “Agregar a inicio”.
      </li>
    </ol>
  );
}
