/** Convierte "099 123 4567" en "+593991234567". Acepta números ya internacionales. */
export function normalizePhone(input: string) {
  const compact = input.replace(/[\s()-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("00")) return `+${compact.slice(2)}`;
  if (compact.startsWith("593")) return `+${compact}`;
  return `+593${compact.replace(/^0/, "")}`;
}

/** "+593991234567" como se escribe en Ecuador: "0991234567". */
export const localPhone = (phone: string) => phone.replace(/^\+593/, "0");

/**
 * Si el número, ya normalizado, está completo. En Ecuador: celular de 9 dígitos que empieza
 * en 9, o fijo de 8 que empieza en 2 a 7.
 */
export const validPhone = (normalized: string) =>
  normalized.startsWith("+593")
    ? /^\+593(9\d{8}|[2-7]\d{7})$/.test(normalized)
    : /^\+[1-9]\d{7,14}$/.test(normalized);
