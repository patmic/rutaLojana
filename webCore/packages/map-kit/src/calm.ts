/** Cuánto debe llevar quieto el mapa para hacer detrás algo que pese. */
const QUIET_MS = 700;
let moved = -QUIET_MS;

/** El mapa o las fichas se movieron. */
export const stirred = () => {
  moved = performance.now();
};

/**
 * Llama cuando el mapa lleva un momento quieto: abrir una página o cargar una letra en plena
 * animación la traba. Devuelve cómo desistir.
 */
export function whenCalm(run: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    const left = moved + QUIET_MS - performance.now();
    if (left > 0) timer = setTimeout(check, left);
    else run();
  };
  check();
  return () => clearTimeout(timer);
}
