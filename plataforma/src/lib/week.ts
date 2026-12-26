/**
 * The week as the owner edits it: seven days from Monday, each with its opening ranges (none = closed).
 * From it come both texts of the page: the rows people read and the schema.org hours.
 */
export interface Range { from: string; to: string } // "08:00"; `to` earlier than `from` ends after midnight
export type Week = Range[][];

const CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (hhmm: string) => hhmm.replace(/^0(?=\d:)/, '');
export const isAllDay = (r: Range) => r.from === '00:00' && (r.to === '00:00' || r.to === '23:59');

/** undefined when the hours are unknown. */
export function weekFrom(openingHours: string[]): Week | undefined {
  const week: Week = CODES.map(() => []);
  let known = false;
  for (const row of openingHours) {
    const m = /^(\w\w)(?:-(\w\w))? (\d\d:\d\d)-(\d\d:\d\d)$/.exec(row);
    const first = m ? CODES.indexOf(m[1]) : -1;
    const last = m?.[2] ? CODES.indexOf(m[2]) : first;
    if (!m || first < 0 || last < 0) continue;
    known = true;
    for (let d = first; ; d = (d + 1) % 7) {
      week[d].push({ from: m[3], to: m[4] });
      if (d === last) break;
    }
  }
  return known ? week : undefined;
}

/** Consecutive days with the same hours, together. */
function groups(week: Week): { first: number; last: number; ranges: Range[] }[] {
  const out: { first: number; last: number; ranges: Range[] }[] = [];
  week.forEach((ranges, d) => {
    const prev = out.at(-1);
    if (prev && JSON.stringify(prev.ranges) === JSON.stringify(ranges)) prev.last = d;
    else out.push({ first: d, last: d, ranges });
  });
  return out;
}

export const weekRows = (week: Week) =>
  groups(week).map(({ first, last, ranges }) => ({
    days:
      last - first === 6 ? 'Todos los días'
      : first === last ? capital(DAY_NAMES[first])
      : `${capital(DAY_NAMES[first])} ${last - first === 1 ? 'y' : 'a'} ${DAY_NAMES[last]}`,
    time: !ranges.length ? 'Cerrado' : ranges.some(isAllDay) ? '24 horas' : ranges.map((r) => `${short(r.from)} – ${short(r.to)}`).join(' y '),
  }));

export const weekOpeningHours = (week: Week) =>
  groups(week).flatMap(({ first, last, ranges }) =>
    ranges.map((r) => `${CODES[first]}${last > first ? `-${CODES[last]}` : ''} ${r.from}-${r.to}`));
