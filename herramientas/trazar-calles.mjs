// Prepara las calles de Loja para que la app calcule los caminos a pie y en vehículo sin
// preguntarle a nadie. Hace falta solo si cambian las calles en OpenStreetMap o la zona del mapa
// (packages/map-kit/src/tiles.ts). Necesita internet y Node 22.18 o más.
//
//   node herramientas/trazar-calles.mjs [overpass.json]
//
// Datos: colaboradores de OpenStreetMap, licencia ODbL. El mapa ya los nombra.
//
// Al terminar, sube STREETS en packages/map-kit/src/tiles.ts si el archivo ya se publicó.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const kit = new URL("../webCore/packages/map-kit/src/", import.meta.url);
const { LEVELS, MIN_LEVEL, STREETS } = await import(new URL("tiles.ts", kit));
const [west, south, east, north] = LEVELS[MIN_LEVEL];

async function download() {
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2], "utf8"));
  const box = [south, west, north, east].join();
  const r = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "user-agent": "street-graph-build/1.0" },
    body: new URLSearchParams({
      data: `[out:json][timeout:90];(way[highway](${box});relation[type=restriction](${box}););out body geom qt;`,
    }),
  });
  if (!r.ok) throw new Error(`OpenStreetMap respondió ${r.status}`);
  return r.json();
}

/** Por dónde pasa un vehículo, del más rápido al más lento. Lo demás es solo a pie. */
const SPEED = [
  /^(motorway|trunk|primary)(_link)?$/,
  /^secondary(_link)?$/,
  /^tertiary(_link)?$/,
  /^(residential|unclassified|road)$/,
  /^(living_street|service)$/,
];
const WALK =
  /^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|pedestrian|footway|path|steps|track|corridor|cycleway)(_link)?$/;
const closed = (v) => /^(no|private|customers|delivery)$/.test(v ?? "");
const FOOT = 1;
const AHEAD = 2;
const BACK = 4;
const ROUND = 8;
const STEPS = 16;

function rules(t) {
  let flags = 0;
  const foot = t.foot ?? t.access;
  if (WALK.test(t.highway) && !closed(foot)) flags |= FOOT;
  const speed = SPEED.findIndex((re) => re.test(t.highway));
  const car = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  if (
    speed >= 0 &&
    !closed(car) &&
    !/driveway|parking_aisle/.test(t.service ?? "")
  ) {
    const round = /roundabout|circular/.test(t.junction ?? "");
    const way = t.oneway ?? (round || t.highway === "motorway" ? "yes" : "no");
    if (way === "-1") flags |= BACK;
    else flags |= /^(yes|1|true)$/.test(way) ? AHEAD : AHEAD | BACK;
    if (round) flags |= ROUND;
  }
  if (t.highway === "steps") flags |= STEPS;
  return { flags, speed: Math.max(0, speed) };
}

const { elements } = await download();
const ways = elements
  .filter(
    (e) =>
      e.type === "way" &&
      e.tags?.highway &&
      e.tags.area !== "yes" &&
      e.nodes?.length > 1,
  )
  .map((w) => ({ ...w, ...rules(w.tags) }))
  .filter((w) => w.flags & (FOOT | AHEAD | BACK));

// Una calle se corta donde se cruza con otra: cada pedazo es un tramo.
const uses = new Map();
for (const w of ways)
  w.nodes.forEach((n, i) =>
    uses.set(
      n,
      (uses.get(n) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1),
    ),
  );
let edges = [];
for (const w of ways) {
  let from = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (uses.get(w.nodes[i]) < 2) continue;
    const line = w.geometry.slice(from, i + 1).map((p) => [p.lon, p.lat]);
    edges.push({
      a: w.nodes[from],
      b: w.nodes[i],
      line,
      way: w.id,
      flags: w.flags,
      speed: w.speed,
      name: w.tags.name ?? "",
    });
    from = i;
  }
}

/** Lo que queda en la parte de la red de la que se puede entrar y salir. */
function reachable(list, ahead, back) {
  const next = new Map();
  const prev = new Map();
  const link = (m, a, b) => m.set(a, [...(m.get(a) ?? []), b]);
  for (const e of list) {
    if (e.flags & ahead) (link(next, e.a, e.b), link(prev, e.b, e.a));
    if (e.flags & back) (link(next, e.b, e.a), link(prev, e.a, e.b));
  }
  const flood = (graph, start) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length)
      for (const n of graph.get(queue.pop()) ?? [])
        if (!seen.has(n)) (seen.add(n), queue.push(n));
    return seen;
  };
  let best = new Set();
  const tried = new Set();
  for (const start of next.keys()) {
    if (tried.has(start)) continue;
    const behind = flood(prev, start);
    const both = new Set([...flood(next, start)].filter((n) => behind.has(n)));
    for (const n of both) tried.add(n);
    tried.add(start);
    if (both.size > best.size) best = both;
    if (best.size > next.size / 2) break;
  }
  return best;
}
const onFoot = reachable(edges, FOOT, FOOT);
const byCar = reachable(edges, AHEAD, BACK);
for (const e of edges) {
  if (!onFoot.has(e.a) || !onFoot.has(e.b)) e.flags &= ~FOOT;
  if (!byCar.has(e.a) || !byCar.has(e.b)) e.flags &= ~(AHEAD | BACK);
}
edges = edges.filter((e) => e.flags & (FOOT | AHEAD | BACK));

/** Quita los puntos que mueven la línea menos de un metro. */
function simple(line) {
  if (line.length < 3) return line;
  const k = Math.cos((line[0][1] * Math.PI) / 180);
  const flat = ([x, y]) => [x * k * 111_320, y * 111_320];
  const [a, b] = [flat(line[0]), flat(line.at(-1))];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let [far, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const p = flat(line[i]);
    const d = len
      ? Math.abs(
          (b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1]),
        ) / len
      : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) [far, at] = [d, i];
  }
  return far <= 1
    ? [line[0], line.at(-1)]
    : [
        ...simple(line.slice(0, at + 1)).slice(0, -1),
        ...simple(line.slice(at)),
      ];
}

const names = [""];
const nodes = new Map();
const points = [];
const grid = ([lng, lat]) => [
  Math.round((lng - west) * 1e5),
  Math.round((lat - south) * 1e5),
];
const nodeOf = (id, p) => {
  if (!nodes.has(id)) {
    nodes.set(id, nodes.size);
    points.push(...grid(p));
  }
  return nodes.get(id);
};
const rows = edges.map((e) => {
  let name = names.indexOf(e.name);
  if (name < 0) name = names.push(e.name) - 1;
  const inner = simple(e.line).slice(1, -1).flatMap(grid);
  return [
    nodeOf(e.a, e.line[0]),
    nodeOf(e.b, e.line.at(-1)),
    e.flags,
    e.speed,
    name,
    ...inner,
  ];
});

// Los giros prohibidos: [tramo por el que se llega, tramo por el que no se puede seguir].
const bans = [];
for (const r of elements) {
  const kind = r.type === "relation" && r.tags?.restriction;
  if (!kind) continue;
  const part = (role) => r.members.find((m) => m.role === role);
  const [from, via, to] = ["from", "via", "to"].map(part);
  if (via?.type !== "node" || !from || !to) continue;
  const touch = (way) =>
    edges.flatMap((e, i) =>
      e.way === way && (e.a === via.ref || e.b === via.ref) ? [i] : [],
    );
  const outs = touch(to.ref);
  for (const i of touch(from.ref)) {
    if (kind.startsWith("no_")) for (const o of outs) bans.push([i, o]);
    else if (kind.startsWith("only_") && outs.length)
      edges.forEach((e, o) => {
        if (
          (e.a === via.ref || e.b === via.ref) &&
          !outs.includes(o) &&
          o !== i
        )
          bans.push([i, o]);
      });
  }
}

const dir = new URL("../webCore/apps/portal/public/calles/", import.meta.url);
mkdirSync(dir, { recursive: true });
const text = JSON.stringify({
  origin: [west, south],
  names,
  points,
  edges: rows,
  bans,
});
writeFileSync(new URL(`${STREETS}.json`, dir), text);
console.log(
  `${rows.length} tramos, ${nodes.size} cruces, ${names.length - 1} calles, ${bans.length} giros prohibidos, ${Math.round(text.length / 1024)} KB`,
);
