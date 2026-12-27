/**
 * Walking route of the board: node scripts/ruta.mjs (Node 22.6+). Writes src/data/ruta.json.
 * The order of each outing is decided here by hand after optimising it on real footpaths; the script asks OSRM
 * (openstreetmap.de, foot profile) for the distance between every pair of stops and for the path of each leg.
 */
import { writeFileSync } from 'node:fs';
import { NEGOCIOS } from '../src/data/negocios.ts';
import { LUJO } from '../src/data/lujo.ts';

// The luxury webs lead: outings 1 to 3 finish all 16, with the simple ones that are on the way. The fourth is the rest of downtown.
const SALIDAS = [
  [
    'Norte',
    'cecinas-la-y lagunas-del-compadre la-herencia costa-norte papas-del-hueco arsenia titanus-fitness sastreria-manuel-chalan pirata-cordovez tamal-lojano repe-y-bolon taller-monaco',
  ],
  [
    'Miradores',
    'barbaros bookstore-ecuador fogon-grill el-hortelano la-buona-pasta bicimania titu-cocktail brasa-y-lena destetical-odontologos carbonero-balcon carbonero-mirador',
  ],
  ['Sur', 'levelx-gym ricuras-sal-dulce optica-martinez vivet-veterinaria total-flex-gym taller-autocom'],
  [
    'Centro',
    'zamorano-real aure-joyeria verarte papas-del-soda cumanda-coffee orange-boutique sanducheria-criolla la-huerta donuts-factory la-rueca horno-odonnell casa-caoba akropolis tu-musika vega-studio colorearte zait-spa',
  ],
];
const HOST = 'https://routing.openstreetmap.de/routed-foot';
const punto = new Map([...LUJO, ...NEGOCIOS].map((n) => [n.slug, [n.sedes[0].lng, n.sedes[0].lat]]));
const orden = SALIDAS.flatMap(([, s]) => s.split(' '));
const faltan = [...punto.keys()].filter((s) => !orden.includes(s)).concat(orden.filter((s) => !punto.has(s)));
if (faltan.length || new Set(orden).size !== orden.length)
  throw new Error(`Check the outings: ${faltan.join(', ') || 'a stop is repeated'}`);

const pedir = async (ruta) => {
  const r = await fetch(`${HOST}/${ruta}`, { signal: AbortSignal.timeout(30_000) });
  const d = await r.json();
  if (d.code !== 'Ok') throw new Error(`${r.status} ${d.code} ${d.message ?? ''}`);
  return d;
};
const lugar = (slugs) => slugs.map((s) => punto.get(s).join(',')).join(';');
const cinco = ([a, b]) => [+a.toFixed(5), +b.toFixed(5)];

const { distances } = await pedir(`table/v1/foot/${lugar(orden)}?annotations=distance`);
const salidas = [];
for (const [nombre, texto] of SALIDAS) {
  const paradas = texto.split(' ');
  const { routes } = await pedir(`route/v1/foot/${lugar(paradas)}?overview=false&steps=true&geometries=geojson`);
  const tramos = routes[0].legs.map((l, i) => {
    const linea = l.steps.flatMap((s) => s.geometry.coordinates).filter((c, k, t) => !k || c.join() !== t[k - 1].join());
    return [punto.get(paradas[i]), ...linea, punto.get(paradas[i + 1])].map(cinco); // from door to door
  });
  salidas.push({ nombre, paradas, metros: Math.round(routes[0].distance), tramos });
}
writeFileSync(
  new URL('../src/data/ruta.json', import.meta.url),
  JSON.stringify({ salidas, orden, metros: distances.map((f) => f.map((d) => Math.round(d))) }),
);
for (const s of salidas)
  console.log(
    s.nombre,
    s.paradas.length,
    'paradas',
    s.metros,
    'm',
    s.tramos.reduce((a, t) => a + t.length, 0),
    'puntos',
  );
