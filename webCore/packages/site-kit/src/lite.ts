import { useSyncExternalStore } from "react";
import { read, write } from "./store";

/** Vale para toda la visita, también en la página de cada negocio. */
const LITE_KEY = "rl:ligera";
const SLOW_KEY = "rl:lento";
const visit = () => sessionStorage;
/** Un teléfono lento sigue siéndolo, pero un mal rato no lo condena para siempre. */
const REMEMBER_MS = 14 * 86_400_000;
const EVENT = "rl:ligera";

const apps: [RegExp, string][] = [
  [/musical_ly|trill_|tiktok|bytedance|ultralite/i, "TikTok"],
  [/instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FB4A/, "Facebook"],
];
/** La red social en cuyo navegador se abrió la página, si es una. */
export const socialApp = (agent = navigator.userAgent) =>
  apps.find(([mark]) => mark.test(agent))?.[1];

/** La versión ligera: mapa en 2D, sin adornos y cargando solo lo que se ve. */
export const isLite = () => "lite" in document.documentElement.dataset;

export function goLite() {
  if (isLite()) return;
  document.documentElement.dataset.lite = "";
  write(LITE_KEY, true, visit);
  dispatchEvent(new Event(EVENT));
}

/** Se decide antes de dibujar nada: lo pesado ni se descarga. */
export function startLite() {
  const { deviceMemory = 4 } = navigator as { deviceMemory?: number };
  const slow = Date.now() - (read<number>(SLOW_KEY) ?? 0) < REMEMBER_MS;
  if (socialApp() || slow || deviceMemory <= 2 || read<boolean>(LITE_KEY, visit)) goLite();
}

export const useLite = () =>
  useSyncExternalStore((draw) => {
    addEventListener(EVENT, draw);
    return () => removeEventListener(EVENT, draw);
  }, isLite);

const WINDOW_MS = 3000;
/**
 * Mide si el equipo puede con la versión completa, cuando ya terminó de cargar. Pasa a la ligera
 * si en dos ratos distintos estuvo trabado casi la mitad del tiempo.
 */
export function watchPace() {
  if (isLite()) return;
  let rounds = 0;
  let bad = 0;
  const round = () => {
    const start = performance.now();
    let last = start;
    let stuck = 0;
    let away = document.hidden;
    const tick = (now: number) => {
      // Con la app en segundo plano el navegador no dibuja: ese rato no cuenta.
      away ||= document.hidden;
      if (now - last > 50) stuck += now - last;
      last = now;
      if (now - start < WINDOW_MS) return void requestAnimationFrame(tick);
      if (!away && stuck / (now - start) > 0.4) bad++;
      if (bad >= 2) {
        write(SLOW_KEY, Date.now());
        goLite();
      } else if (++rounds < 5) setTimeout(round, 1500);
    };
    requestAnimationFrame(tick);
  };
  setTimeout(round, 4000);
}
