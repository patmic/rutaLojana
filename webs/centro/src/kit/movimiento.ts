/**
 * Motion shared by every page; how it looks is in movimiento.css and in each page.
 *  - `.visto` is added once to titles, photos, maps, [data-r] and [data-cascada] when they reach the screen.
 *  - `--p` tells an element marked [data-p] how far it has gone, from 0 to 1.
 *  - `--mx` and `--my` (-1 to 1) follow the mouse over the first screen, with some inertia.
 */
const acepta = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const todos = <T extends Element>(q: string) => [...document.querySelectorAll<T>(q)];
const entre = (v: number) => Math.min(1, Math.max(0, v));

/** Wraps every word of a title, so each one can rise on its own. */
function parte(titulo: Element) {
  const paseo = document.createTreeWalker(titulo, NodeFilter.SHOW_TEXT);
  const textos: Text[] = [];
  while (paseo.nextNode()) textos.push(paseo.currentNode as Text);
  let i = 0;
  textos.forEach((t) =>
    t.replaceWith(
      ...t.data
        .split(/(\s+)/)
        .filter(Boolean)
        .map((trozo) => {
          if (!trozo.trim()) return trozo;
          const fuera = Object.assign(document.createElement('span'), { className: 'pal' });
          const dentro = Object.assign(document.createElement('span'), { textContent: trozo });
          dentro.style.setProperty('--i', String(i++));
          fuera.append(dentro);
          return fuera;
        }),
    ),
  );
}

/** Shows an element; a photo still on its way is waited for, so it never opens as an empty box. */
function muestra(el: Element) {
  const foto = el.querySelector('img');
  const ya = () => {
    el.classList.add('visto');
    // Once its children have settled, a list gives them back their own transitions.
    setTimeout(() => el.removeAttribute('data-cascada'), 2000);
  };
  if (!foto || foto.complete) return ya();
  ['load', 'error'].forEach((e) => foto.addEventListener(e, ya, { once: true }));
  setTimeout(ya, 1600);
}

/** The ways of measuring how far an element has gone, from its box and the height of the screen. */
const MEDIDAS: Record<string, (caja: DOMRect, alto: number) => number> = {
  pasa: (c, h) => (h - c.top) / (h + c.height), // from entering below to leaving above
  sube: (c, h) => (h - c.top) / h, // from entering below to reaching the top
  fija: (c, h) => -c.top / Math.max(1, c.height - h), // while its sticky child stays put
  sale: (c) => -c.top / c.height, // while it leaves above
};

function sigueAvance() {
  const partes = todos<HTMLElement>('[data-p]');
  let pedido = false;
  const mide = () => {
    pedido = false;
    partes.forEach((el) => el.style.setProperty('--p', entre(MEDIDAS[el.dataset.p!](el.getBoundingClientRect(), innerHeight)).toFixed(4)));
  };
  const pide = () => {
    if (!pedido) {
      pedido = true;
      requestAnimationFrame(mide);
    }
  };
  addEventListener('scroll', pide, { passive: true });
  addEventListener('resize', pide);
  mide();
}

function sigueRaton(zona: HTMLElement) {
  let x = 0,
    y = 0,
    metaX = 0,
    metaY = 0,
    cuadro = 0;
  const paso = () => {
    x += (metaX - x) * 0.07;
    y += (metaY - y) * 0.07;
    zona.style.setProperty('--mx', x.toFixed(4));
    zona.style.setProperty('--my', y.toFixed(4));
    cuadro = Math.abs(metaX - x) + Math.abs(metaY - y) > 0.002 ? requestAnimationFrame(paso) : 0;
  };
  zona.addEventListener('pointermove', (e) => {
    metaX = (e.clientX / innerWidth) * 2 - 1;
    metaY = (e.clientY / innerHeight) * 2 - 1;
    cuadro ||= requestAnimationFrame(paso);
  });
}

if (acepta) {
  document.documentElement.classList.add('mueve');
  todos('main h2, .visita h2').forEach(parte);
  const vigia = new IntersectionObserver(
    (cambios) =>
      cambios.forEach((c) => {
        if (c.isIntersecting) {
          vigia.unobserve(c.target);
          muestra(c.target);
        }
      }),
    { rootMargin: '0px 0px -10% 0px' },
  );
  todos('main h2, .visita h2, main .marco, .mapa, [data-r], [data-cascada]').forEach((el) => vigia.observe(el));
  sigueAvance();
  const hero = document.querySelector<HTMLElement>('.hero');
  if (hero && matchMedia('(hover: hover) and (pointer: fine)').matches) sigueRaton(hero);
}

// The floating WhatsApp button rests where the page shows its own: the first and last screens, and the parts where the visitor builds a message.
const flota = document.querySelector('.flota');
if (flota) {
  const ocupan = new Set<Element>();
  const vigia = new IntersectionObserver(
    (cambios) => {
      cambios.forEach((c) => (c.isIntersecting ? ocupan.add(c.target) : ocupan.delete(c.target)));
      flota.classList.toggle('fuera', ocupan.size > 0);
    },
    { rootMargin: '-30% 0px -12% 0px' },
  );
  todos('.hero, .cierre, main section:has([data-wa])').forEach((el) => vigia.observe(el));
}
