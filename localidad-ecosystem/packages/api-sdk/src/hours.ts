import type { components } from "./schema";

type OpeningHours = components["schemas"]["OpeningHours"];

const ZONE = "America/Guayaquil";
export const dayNames = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** Día (1 = lunes) y hora "HH:MM" en Loja, sin importar la zona del celular. */
export function nowInLoja(at = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1;
  return { day, time: `${get("hour")}:${get("minute")}` };
}

export interface OpenState {
  open: boolean;
  /** "Abierto hasta las 20:30", "Abre hoy a las 15:30", "Abre el lunes a las 08:00". */
  text: string;
}

/** Estado de hoy según el horario. Devuelve null si el negocio no lo ha puesto. */
export function openState(hours: OpeningHours, at = new Date()): OpenState | null {
  if (Object.values(hours).every((ranges) => ranges.length === 0)) return null;
  const { day, time } = nowInLoja(at);
  // Un turno que pasa de medianoche ("18:00" a "02:00") sigue siendo del día anterior.
  const yesterday = hours[String(day === 1 ? 7 : day - 1)] ?? [];
  const late = yesterday.find(([from, to]) => to! < from! && time < to!);
  if (late) return { open: true, text: `Abierto hasta las ${late[1]}` };
  const today = hours[String(day)] ?? [];
  const current = today.find(([from, to]) => time >= from! && (time < to! || to! < from!));
  if (current) return { open: true, text: `Abierto hasta las ${current[1]}` };
  const later = today.map((r) => r[0]!).filter((from) => from > time);
  if (later.length > 0) return { open: false, text: `Abre hoy a las ${later.sort()[0]}` };
  for (let i = 1; i <= 7; i++) {
    const next = ((day - 1 + i) % 7) + 1;
    const first = (hours[String(next)] ?? []).map((r) => r[0]!).sort()[0];
    if (!first) continue;
    const when = i === 1 ? "mañana" : `el ${dayNames[next - 1]!.toLowerCase()}`;
    return { open: false, text: `Abre ${when} a las ${first}` };
  }
  return null;
}

/** Une los días seguidos con el mismo horario: "Lunes a viernes, 08:00 a 20:30". */
export function hoursByDay(hours: OpeningHours) {
  const rows: { from: number; to: number; ranges: string }[] = [];
  for (let day = 1; day <= 7; day++) {
    const ranges = (hours[String(day)] ?? []).map(([a, b]) => `${a} a ${b}`).join(" y ");
    const last = rows.at(-1);
    if (last && last.ranges === ranges) last.to = day;
    else rows.push({ from: day, to: day, ranges });
  }
  return rows.map(({ from, to, ranges }) => ({
    days:
      from === to
        ? dayNames[from - 1]!
        : `${dayNames[from - 1]} ${to - from === 1 ? "y" : "a"} ${dayNames[to - 1]!.toLowerCase()}`,
    ranges: ranges || "Cerrado",
  }));
}
