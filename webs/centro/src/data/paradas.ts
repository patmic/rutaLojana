/** The 46 stops of the board: 16 luxury webs and 30 simple ones, in the walking order of ruta.json. */
import { NEGOCIOS } from './negocios';
import { LUJO } from './lujo';
import { VISITAS } from './visitas';
import type { Parada } from '../bitacora/tipos';
import ruta from './ruta.json';

const todas = new Map<string, Omit<Parada, 'salida' | 'num'>>([
  ...LUJO.map(
    (n) =>
      [
        n.slug,
        {
          slug: n.slug,
          nombre: n.nombre,
          rubro: n.rubro,
          lujo: true,
          color: n.color,
          tinta: n.tinta,
          web: `https://${n.slug}.example.com/`,
          pedidos: !!n.pedidos,
          visita: n.visita,
          sedes: n.sedes,
        },
      ] as const,
  ),
  ...NEGOCIOS.map(
    (n) =>
      [
        n.slug,
        {
          slug: n.slug,
          nombre: n.nombre,
          rubro: n.rubro,
          lujo: false,
          color: n.color,
          tinta: n.tinta ?? '#ffffff',
          web: `/${n.slug}/`,
          pedidos: false,
          visita: VISITAS[n.slug],
          sedes: n.sedes,
        },
      ] as const,
  ),
]);

export const PARADAS: Parada[] = ruta.salidas.flatMap((s, i) =>
  s.paradas.map((slug, k) => ({ ...todas.get(slug)!, salida: i, num: k + 1 })),
);
export const SALIDAS = ruta.salidas.map((s) => ({ nombre: s.nombre, metros: s.metros, tramos: s.tramos as [number, number][][] }));
/** Metres on foot between any two stops; rows and columns follow PARADAS. */
export const METROS = ruta.metros;
if (ruta.orden.join() !== PARADAS.map((p) => p.slug).join()) throw new Error('ruta.json is out of date: run node scripts/ruta.mjs');
