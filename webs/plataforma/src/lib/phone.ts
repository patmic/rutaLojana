/** Ecuadorian phone numbers: typed any way, stored as +593..., shown the way people read them. */

/** undefined when it is not a full number (mobile 09..., landline with its area code 02 to 07). */
export function parsePhone(typed: string): string | undefined {
  if (!/^[\d\s()+.-]+$/.test(typed)) return undefined;
  const local = typed.replace(/\D/g, '').replace(/^(00)?593/, '').replace(/^0/, '');
  return /^(9\d{8}|[2-7]\d{7})$/.test(local) ? `+593${local}` : undefined;
}

export function showPhone(e164: string): string {
  const n = e164.replace('+593', '0');
  return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : `${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
}

export const isMobile = (e164: string) => e164.startsWith('+5939');
