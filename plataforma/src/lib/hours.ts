/** Is the business open right now? Works on schema.org hours ("Mo-Sa 11:30-22:00"), in Loja time. */
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DAY = 24 * 60;
const UTC_OFFSET = -5 * 60; // Ecuador mainland, no daylight saving

export interface OpenStatus { open: boolean; label: string }

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const clock = (min: number) => `${Math.floor((min % DAY) / 60)}:${String(min % 60).padStart(2, '0')}`;
const at = (min: number) => `a la${Math.floor((min % DAY) / 60) === 1 ? '' : 's'} ${clock(min)}`;

/** Opening ranges per weekday, in minutes from that day's midnight; past midnight goes over 24 h. */
function week(openingHours: string[]): [number, number][][] {
  const days: [number, number][][] = DAYS.map(() => []);
  for (const row of openingHours) {
    const m = /^(\w\w)(?:-(\w\w))? (\d\d:\d\d)-(\d\d:\d\d)$/.exec(row);
    if (!m) continue;
    const from = DAYS.indexOf(m[1]);
    const to = m[2] ? DAYS.indexOf(m[2]) : from;
    const start = minutes(m[3]);
    const end = minutes(m[4]);
    for (let d = from; ; d = (d + 1) % 7) {
      days[d].push([start, end <= start ? end + DAY : end]);
      if (d === to) break;
    }
  }
  days.forEach((d) => d.sort((a, b) => a[0] - b[0]));
  return days;
}

/** undefined when the hours are unknown: then the page says nothing rather than guessing. */
export function openStatus(openingHours: string[], now: number): OpenStatus | undefined {
  const days = week(openingHours);
  if (!days.some((d) => d.length)) return undefined;
  const local = new Date(now + UTC_OFFSET * 60_000);
  const today = local.getUTCDay();
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();

  if (days[today].some(([s, e]) => s === 0 && e >= DAY - 1)) return { open: true, label: 'Abierto las 24 horas' };
  const current =
    days[today].find(([s, e]) => minute >= s && minute < e) ??
    days[(today + 6) % 7].find(([, e]) => minute + DAY < e);
  if (current) return { open: true, label: `Abierto ahora · cierra ${at(current[1])}` };

  for (let ahead = 0; ahead <= 7; ahead++) {
    const d = (today + ahead) % 7;
    const next = days[d].find(([s]) => ahead > 0 || s > minute);
    if (!next) continue;
    const when = ahead === 0 ? '' : ahead === 1 ? 'mañana ' : `el ${NAMES[d]} `;
    return { open: false, label: `Cerrado ahora · abre ${when}${at(next[0])}` };
  }
  return undefined;
}
