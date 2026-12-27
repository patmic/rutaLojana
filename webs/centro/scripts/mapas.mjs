/**
 * Draws the streets around every business, to be painted with the colours of its page.
 * Usage: node scripts/mapas.mjs [overpass.json]   (without a file it asks OpenStreetMap once)
 * Reads lat/lng from src/data/negocios.ts and writes src/data/mapas/<slug>.json.
 * Data: OpenStreetMap contributors, ODbL; the page credits them on the map itself.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NEGOCIOS } from '../src/data/negocios.ts';

const HALF = 500; // the drawing is a square of 1000 units with the business in the centre
const METRES = 0.6; // per unit: 600 m from side to side
const FONT = 27;
const dir = new URL('../src/data/', import.meta.url);
const places = NEGOCIOS.map((n) => ({ id: n.slug, lat: n.sedes[0].lat, lng: n.sedes[0].lng }));

async function streets() {
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const lat = places.map((p) => p.lat),
    lng = places.map((p) => p.lng),
    m = 0.004;
  const box = [Math.min(...lat) - m, Math.min(...lng) - m, Math.max(...lat) + m, Math.max(...lng) + m].join();
  const query = `[out:json][timeout:50][bbox:${box}];(way[highway];way[waterway~"^(river|stream|canal)$"];way[natural=water];way[leisure~"^(park|garden|pitch|playground)$"];way[landuse~"^(grass|recreation_ground|forest|cemetery)$"];way[natural=wood];way[place=square];);out geom;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data: query }),
    headers: { 'user-agent': 'generic-client/1.0' },
  });
  if (!r.ok) throw new Error(`OpenStreetMap answered ${r.status}`);
  return r.json();
}

const KIND = [
  ['major', /^(motorway|trunk|primary|secondary)(_link)?$/],
  ['mid', /^tertiary(_link)?$/],
  ['minor', /^(residential|unclassified|living_street|pedestrian)$/],
  ['foot', /^(footway|steps|path)$/],
];
const kindOf = (tags) => {
  if (tags.highway) return KIND.find(([, re]) => re.test(tags.highway))?.[0];
  if (tags.waterway) return 'river';
  return tags.natural === 'water' ? 'water' : 'green';
};
const length = (line) => line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);

/** Douglas-Peucker: drops the points that move the line less than `tol` units. */
function simplify(line, tol) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0,
    at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const p = line[i];
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) [far, at] = [d, i];
  }
  return far <= tol ? [a, b] : [...simplify(line.slice(0, at + 1), tol).slice(0, -1), ...simplify(line.slice(at), tol)];
}

/** Keeps the pieces of a line inside the square (with a small margin). */
function clip(line, edge = HALF + 20) {
  const out = [];
  let run = [];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1],
      dx = line[i][0] - x0,
      dy = line[i][1] - y0;
    let t0 = 0,
      t1 = 1;
    for (const [p, q] of [
      [-dx, x0 + edge],
      [dx, edge - x0],
      [-dy, y0 + edge],
      [dy, edge - y0],
    ]) {
      if (p === 0) {
        if (q < 0) t0 = 2;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (t0 >= t1) {
      if (run.length > 1) out.push(run);
      run = [];
      continue;
    }
    if (!run.length || t0 > 0) {
      if (run.length > 1) out.push(run);
      run = [[x0 + dx * t0, y0 + dy * t0]];
    }
    run.push([x0 + dx * t1, y0 + dy * t1]);
    if (t1 < 1) {
      out.push(run);
      run = [];
    }
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** Joins pieces that share an end, so a street is one line and not one per block. */
function join(lines) {
  const rest = lines.map((l) => [...l]);
  const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const out = [];
  while (rest.length) {
    let line = rest.pop();
    for (let found = true; found;) {
      found = false;
      for (let i = 0; i < rest.length; i++) {
        const o = rest[i];
        const next =
          key(line.at(-1)) === key(o[0])
            ? [...line, ...o.slice(1)]
            : key(line.at(-1)) === key(o.at(-1))
              ? [...line, ...o.slice(0, -1).reverse()]
              : key(line[0]) === key(o.at(-1))
                ? [...o, ...line.slice(1)]
                : key(line[0]) === key(o[0])
                  ? [...o.slice(1).reverse(), ...line]
                  : undefined;
        if (!next) continue;
        // A street that turns back on itself is two lines, not one.
        const a = [line.at(-1)[0] - line[0][0], line.at(-1)[1] - line[0][1]],
          n = [next.at(-1)[0] - next[0][0], next.at(-1)[1] - next[0][1]];
        if (Math.hypot(...n) < Math.hypot(...a)) continue;
        line = next;
        rest.splice(i, 1);
        found = true;
        break;
      }
    }
    out.push(line);
  }
  return out;
}

const d = (lines, close = '') =>
  lines
    .map((l) => {
      let [px, py] = l[0].map(Math.round);
      let s = `M${px} ${py}`;
      for (const p of l.slice(1)) {
        const [x, y] = p.map(Math.round);
        if (x === px && y === py) continue;
        s += `l${x - px} ${y - py}`;
        [px, py] = [x, y];
      }
      return s + close;
    })
    .join('');

/** The stretch of a line from distance `from` to `from + size`. */
function stretch(line, from, size) {
  const out = [];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const s = Math.max(0, (from - run) / len),
      e = Math.min(1, (from + size - run) / len);
    if (s < e) {
      if (!out.length) out.push(at(s));
      out.push(at(e));
    }
    run += len;
  }
  return out;
}

// The map data has some names without accents or misspelt; the sign on the corner has them right.
const SPELLING = [
  [/^Rio /, 'Río '],
  [/\bJose\b/g, 'José'],
  [/\bJesus\b/, 'Jesús'],
  [/\bFelix\b/, 'Félix'],
  [/\bCristobal\b/, 'Cristóbal'],
  [/\bVictor\b/, 'Víctor'],
  [/\bRodriguez\b/, 'Rodríguez'],
  ['Kigman', 'Kingman'],
  ['Eguigüren', 'Eguiguren'],
  ['Huaycu', 'Huayco'],
  ['Demver', 'Denver'],
  [/Aguire$/, 'Aguirre'],
];
const spell = (n) => SPELLING.reduce((t, [from, to]) => t.replace(from, to), n);
const shorten = (n) =>
  n
    .replace(/^Avenida /, 'Av. ')
    .replace(/^Calle /, '')
    .replace(/^Pasaje /, 'Pje. ')
    .replace(/^Doctor /, 'Dr. ');

/** Street names where they fit: straight stretch, away from the pin and from the other names. */
function names(byName) {
  const taken = [];
  // Kept clear: the pin with the name above it, and the foot of the map with its link and credit.
  const free = (pts) =>
    pts.every(
      (p) =>
        !(Math.abs(p[0]) < 205 && p[1] > -125 && p[1] < 48) &&
        p[1] < 365 &&
        p[1] > 40 - HALF &&
        Math.abs(p[0]) < HALF - 14 &&
        taken.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > FONT * 1.5),
    );
  const list = [...byName].map(([name, { rank, lines }]) => ({
    name: shorten(name),
    rank,
    lines: join(lines)
      .map((l) => simplify(l, 4))
      .sort((a, b) => length(b) - length(a)),
  }));
  list.sort((a, b) => a.rank - b.rank || length(b.lines[0]) - length(a.lines[0]));
  const out = [];
  for (const { name, lines } of list) {
    const size = name.length * FONT * 0.56 + 24;
    search: for (const line of lines) {
      const total = length(line);
      for (let k = 0; k * 40 + size <= total; k++) {
        const middle = (total - size) / 2,
          from = middle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 40;
        if (from < 0 || from + size > total) continue;
        let piece = stretch(line, from, size);
        const [a, b] = [piece[0], piece.at(-1)];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < size * 0.985) continue; // too curved to read
        const pts = Array.from(
          { length: Math.ceil(size / 18) + 1 },
          (_, i) => stretch(line, Math.min(from + i * 18, from + size - 1), 1)[0],
        ).filter(Boolean);
        if (!free(pts)) continue;
        if (b[0] < a[0] || (Math.abs(b[0] - a[0]) < 6 && b[1] > a[1])) piece = piece.reverse();
        taken.push(...pts);
        out.push([name, d([piece])]);
        break search;
      }
    }
    if (out.length === 16) break;
  }
  return out;
}

const { elements } = await streets();
mkdirSync(new URL('mapas/', dir), { recursive: true });
for (const { id, lat, lng } of places) {
  const kx = (111_320 * Math.cos((lat * Math.PI) / 180)) / METRES,
    ky = 110_574 / METRES;
  const layers = { major: [], mid: [], minor: [], foot: [], river: [], water: [], green: [] };
  const byName = new Map();
  for (const e of elements) {
    if (e.type !== 'way') continue;
    const kind = kindOf(e.tags ?? {});
    if (!kind) continue;
    const line = e.geometry.map((g) => [(g.lon - lng) * kx, (lat - g.lat) * ky]);
    if (line.every((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > HALF * 2.4)) continue;
    // Areas are drawn whole: the square of the map hides what is left over.
    if (kind === 'green' || kind === 'water') {
      layers[kind].push(simplify(line, 2));
      continue;
    }
    const inside = clip(line);
    layers[kind].push(...inside);
    const rank = ['major', 'river', 'mid', 'minor'].indexOf(kind);
    if (e.tags.name && rank >= 0 && inside.length) {
      const name = spell(e.tags.name),
        n = byName.get(name) ?? { rank, lines: [] };
      n.rank = Math.min(n.rank, rank);
      n.lines.push(...inside);
      byName.set(name, n);
    }
  }
  const map = { labels: names(byName) };
  for (const [k, lines] of Object.entries(layers)) {
    const area = k === 'green' || k === 'water';
    const path = d(
      (area ? lines : join(lines)).map((l) => simplify(l, area ? 2 : 1.4)),
      area ? 'z' : '',
    );
    if (path) map[k] = path;
  }
  const text = JSON.stringify(map);
  writeFileSync(new URL(`mapas/${id}.json`, dir), `${text}\n`);
  console.log(id.padEnd(28), `${(text.length / 1024).toFixed(1)} KB`, map.labels.map((l) => l[0]).join(' · '));
}
