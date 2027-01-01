/** Lo que lleva el QR de un cliente. El prefijo evita leer por error otro QR del local. */
const PREFIX = "RUTALOJANA:";

export const qrValue = (code: string) => PREFIX + code;

/** La dirección que lleva un cupón impreso: la cámara de cualquier celular la abre. */
export const cardUrl = (portal: string, code: string) => `${portal}#/cupon/${code}`;
/** En grupos de cinco se lee y se dicta mejor. */
export const cardText = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** El código de un cupón impreso, leído del QR o escrito a mano; null si no es uno. */
export function readCard(value: string) {
  const code = (value.match(/#\/cupon\/([^/?&]+)/)?.[1] ?? value)
    .replace(/[\s-]/g, "")
    .toUpperCase();
  return /^[2-9A-HJKMNP-Z]{10}$/.test(code) ? code : null;
}

/** El código de seis números, o null si ese QR no es de un cliente de la ruta. */
export function readQr(value: string) {
  const code = value.startsWith(PREFIX) ? value.slice(PREFIX.length) : "";
  return /^\d{6}$/.test(code) ? code : null;
}
