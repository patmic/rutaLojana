/** Fechas "AAAA-MM-DD", sin hora ni zona: un mes que se paga es un mes del calendario. */
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];
const iso = (y: number, m: number, d: number) =>
  new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** Un mes después de un 31 es el último día del siguiente, igual que en la base de datos. */
export function addMonths(day: string, n: number) {
  const [y, m, d] = parts(day);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return iso(y, m + n, Math.min(d, last));
}

const say = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("es-EC", { timeZone: "UTC", ...options });
const month = (day: string) => say(day, { month: "long", year: "numeric" });
const short = (day: string) => say(day, { day: "numeric", month: "short", year: "numeric" });

/**
 * Qué paga: "enero de 2027", "enero a marzo de 2027" o, si no empieza un día 1,
 * "15 ene 2027 al 14 feb 2027". El segundo día ya no entra: ahí empieza lo que sigue.
 */
export function periodText(from: string, until: string) {
  const [y, m, d] = parts(from);
  if (d !== 1 || parts(until)[2] !== 1) {
    const [uy, um, ud] = parts(until);
    return `${short(from)} al ${short(iso(uy, um, ud - 1))}`;
  }
  const last = addMonths(until, -1);
  if (last === from) return month(from);
  return `${y === parts(last)[0] ? say(iso(y, m, 1), { month: "long" }) : month(from)} a ${month(last)}`;
}

interface Paid {
  covers_from: string | null;
  covers_until: string | null;
  voided_at: string | null;
}

/** Los meses que todavía no se pagan, del más antiguo en adelante. */
export function unpaidMonths(started: string, payments: Paid[], count = 12) {
  const paid = payments.filter((p) => !p.voided_at && p.covers_from);
  const out: { from: string; until: string }[] = [];
  let from = started;
  while (out.length < count) {
    const until = addMonths(from, 1);
    const p = paid.find((x) => x.covers_from! < until && x.covers_until! > from);
    if (p) from = p.covers_until!;
    else {
      out.push({ from, until });
      from = until;
    }
  }
  return out;
}
