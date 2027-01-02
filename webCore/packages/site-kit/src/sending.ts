import { read, write } from "./store";

export const CUT_TEXT =
  "Se cortó el internet y no sabemos si llegó. Toca otra vez: no se va a repetir.";

/** No hubo respuesta: el servidor pudo recibirlo o no. */
export const wasCut = (e: unknown) => (e as { status?: number } | null)?.status === 0;

/** Cambia "no hay conexión" por lo que importa saber: si volver a tocar lo repite o no. */
export const cut = (e: unknown, text = CUT_TEXT) =>
  wasCut(e) ? Object.assign(new Error(text), { name: "ApiError", status: 0 }) : e;

interface Sending {
  key: string;
  /** Lo que se envió, para saber si después lo cambiaron. */
  body: string;
}

/** Un envío que se quedó sin respuesta. Se guarda: puede cerrar la app antes de saberlo. */
export const pendingSend = {
  read: (id: string) => read<Sending>(`rl:envio:${id}`),
  save: (id: string, s: Sending | null) => write(`rl:envio:${id}`, s),
};

/** Una clave nueva para un envío. `crypto.randomUUID` no existe al probar por la red de casa, sin https. */
export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
