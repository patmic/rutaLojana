/** Lo que lleva el QR de un cliente. El prefijo evita leer por error otro QR del local. */
const PREFIX = "RUTALOJANA:";

export const qrValue = (code: string) => PREFIX + code;

/** El código de seis números, o null si ese QR no es de un cliente de la ruta. */
export function readQr(value: string) {
  const code = value.startsWith(PREFIX) ? value.slice(PREFIX.length) : "";
  return /^\d{6}$/.test(code) ? code : null;
}
