/**
 * The notes of the walk. They are kept on the phone at once, so they survive without signal, and copied to the server
 * (/bitacora.json, behind the private link; see guardia/nginx.conf) so every device shows the same ones.
 */
import type { Estado, Nota, Notas } from './tipos';

const K = 'bitacora',
  VIEJA = 'centro-visitados',
  REMOTO = '/bitacora.json';
const ESTADOS: Estado[] = ['', 'visitado', 'volver', 'confirmado'];
export type Copia = 'guardando' | 'servidor' | 'sin-red' | 'solo-aqui' | 'sin-permiso';

const vacia = (): Nota => ({ e: '', dueno: '', dia: '', hora: '', nota: '', t: 0 });
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Anything read back (phone or server) is checked: a broken entry is dropped, never shown. */
function limpiar(datos: unknown, slugs: Set<string>): Notas {
  const sale: Notas = {};
  if (!datos || typeof datos !== 'object') return sale;
  for (const [slug, v] of Object.entries(datos as Record<string, Partial<Nota>>)) {
    if (!slugs.has(slug) || !v || typeof v !== 'object' || typeof v.t !== 'number' || !Number.isFinite(v.t)) continue;
    sale[slug] = {
      e: ESTADOS.includes(v.e as Estado) ? (v.e as Estado) : '',
      dueno: texto(v.dueno, 120),
      nota: texto(v.nota, 2000),
      t: v.t,
      dia: /^\d{4}-\d\d-\d\d$/.test(v.dia ?? '') ? v.dia! : '',
      hora: /^\d\d:\d\d$/.test(v.hora ?? '') ? v.hora! : '',
    };
  }
  return sale;
}
/** Business by business, the newest note wins. */
const unir = (a: Notas, b: Notas): Notas => {
  const s = { ...a };
  for (const [k, v] of Object.entries(b)) if (!s[k] || v.t > s[k].t) s[k] = v;
  return s;
};
const falta = (en: Notas, de: Notas) => Object.entries(de).some(([k, v]) => !en[k] || en[k].t < v.t);

export function crearNotas(lista: string[], alCambiar: (slugs: string[]) => void, alCopiar: (c: Copia) => void) {
  const slugs = new Set(lista);
  const leer = (k: string) => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? 'null');
    } catch {
      return null;
    }
  };
  const guardar = () => {
    try {
      localStorage.setItem(K, JSON.stringify(notas));
    } catch {
      /* private mode: the server copy remains */
    }
  };
  let notas = limpiar(leer(K), slugs);
  // The first board only kept a list of visited businesses.
  const viejas = leer(VIEJA);
  if (Array.isArray(viejas)) for (const s of viejas) if (slugs.has(s) && !notas[s]) notas[s] = { ...vacia(), e: 'visitado', t: 1 };

  let espera = 0,
    enCurso: Promise<void> | null = null,
    repetir = false;
  async function copiar(): Promise<void> {
    if (enCurso) {
      repetir = true;
      return enCurso;
    }
    enCurso = (async () => {
      try {
        const r = await fetch(REMOTO, { cache: 'no-store', credentials: 'same-origin' });
        if (r.status === 403) return alCopiar('sin-permiso');
        if (!r.ok || !r.headers.get('content-type')?.includes('json')) return alCopiar(r.status === 404 ? 'solo-aqui' : 'sin-red');
        const remotas = limpiar(await r.json().catch(() => ({})), slugs);
        const nuevas = Object.keys(remotas).filter((k) => !notas[k] || remotas[k].t > notas[k].t);
        notas = unir(notas, remotas);
        if (nuevas.length) {
          guardar();
          alCambiar(nuevas);
        }
        if (falta(remotas, notas)) {
          const p = await fetch(REMOTO, {
            method: 'PUT',
            body: JSON.stringify(notas),
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
          });
          if (!p.ok) return alCopiar(p.status === 403 ? 'sin-permiso' : 'sin-red');
        }
        alCopiar('servidor');
      } catch {
        alCopiar('sin-red');
      }
    })().finally(() => {
      enCurso = null;
      if (repetir) {
        repetir = false;
        void copiar();
      }
    });
    return enCurso;
  }
  const pronto = (ms: number) => {
    clearTimeout(espera);
    espera = window.setTimeout(copiar, ms);
  };
  addEventListener('online', () => pronto(300));
  document.addEventListener('visibilitychange', () => (document.hidden ? (clearTimeout(espera), void copiar()) : pronto(300)));
  setInterval(() => {
    if (!document.hidden) void copiar();
  }, 60_000);
  void copiar();

  return {
    de: (slug: string): Nota => notas[slug] ?? vacia(),
    escribir(slug: string, cambio: Partial<Nota>) {
      notas[slug] = { ...(notas[slug] ?? vacia()), ...cambio, t: Date.now() };
      guardar();
      alCopiar('guardando');
      pronto(900);
      alCambiar([slug]);
    },
  };
}
