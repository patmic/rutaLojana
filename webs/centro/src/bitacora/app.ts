/** The walking log: cards on the map, the list, the ones to go back to, and the notes of each business. */
import { openStatus } from '../kit/hours';
import { crearNotas, type Copia } from './notas';
import type { Datos, Estado, Nota, Parada } from './tipos';
import type { crearMapa } from './mapa';

const $ = <T extends HTMLElement>(s: string, en: ParentNode = document) => en.querySelector<T>(s)!;
const D: Datos = JSON.parse($('#datos').textContent!);
const pos = new Map(D.paradas.map((p, i) => [p.slug, i])),
  porSlug = new Map(D.paradas.map((p) => [p.slug, p]));
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ancha = matchMedia('(min-width: 900px)');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icono = (id: string) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;

const NOMBRE: Record<Estado, string> = { '': 'Por visitar', visitado: 'Visitado', volver: 'Por volver', confirmado: 'Confirmado' };
const MARCA: Record<Estado, string> = { '': 'senda', visitado: 'visto', volver: 'reloj', confirmado: 'estrella' };
const fecha = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const masDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};
const decirDia = (f: string) => {
  if (f === fecha()) return 'Hoy';
  if (f === fecha(masDias(1))) return 'Mañana';
  const [a, m, d] = f.split('-').map(Number);
  const t = new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(a, m - 1, d));
  return t[0].toUpperCase() + t.slice(1);
};
const decirMetros = (m: number) =>
  m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
const minutos = (m: number) => Math.max(1, Math.round(m / 75)); // 4.5 km/h
const decirMinutos = (m: number) => {
  const t = minutos(m);
  return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60 ? `${t % 60} min` : ''}`.trim();
};
const abierto = (p: Parada) => openStatus(p.sedes[0].abre, Date.now());
const comoLlegar = (p: Parada, i = 0) =>
  `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.sedes[i].lat},${p.sedes[i].lng}`;
const enlaceWeb = (p: Parada) => new URL(p.web, location.origin).href;
/** The staff page of a business. Its address carries a key, so this page only knows a door: the guard checks who asks and sends them there. */
const enlacePedidos = (p: Parada) => `/pedidos/${p.slug}/`;

/* ---------- What is on screen, remembered between visits ---------- */
type Filtro = 'todas' | 'lujo' | 'abiertas';
const memoria = (() => {
  try {
    return JSON.parse(localStorage.getItem('bitacora-vista') ?? '{}');
  } catch {
    return {};
  }
})();
let salida: number = D.salidas[memoria.salida] ? memoria.salida : 0;
let filtro: Filtro = 'todas';
let activa: string = porSlug.has(memoria.activa) ? memoria.activa : D.paradas.find((p) => p.salida === salida)!.slug;
let visibles: Parada[] = [];
let mapa: ReturnType<typeof crearMapa> | null = null;
const recordar = () => {
  try {
    localStorage.setItem('bitacora-vista', JSON.stringify({ salida, activa }));
  } catch {
    /* private mode */
  }
};

const notas = crearNotas(
  D.paradas.map((p) => p.slug),
  (slugs) => queueMicrotask(() => refrescar(slugs)),
  (c) => decirCopia(c),
);
const estado = (p: Parada) => notas.de(p.slug).e;
const deSalida = (s: number) => D.paradas.filter((p) => p.salida === s);
const pasa = (p: Parada, f: Filtro) => f === 'todas' || (f === 'lujo' ? p.lujo : !!abierto(p)?.open);

/* ---------- Light: day or night by the hour, or by hand until tomorrow ---------- */
const luz = (() => {
  const h = new Date().getHours();
  let t: 'dia' | 'noche' = h < 6 || h >= 18 ? 'noche' : 'dia';
  try {
    const g = JSON.parse(localStorage.getItem('bitacora-luz') ?? 'null');
    if (g?.dia === fecha()) t = g.t === 'noche' ? 'noche' : 'dia';
  } catch {
    /* by the hour */
  }
  return t;
})();
const ponerLuz = (t: 'dia' | 'noche') => {
  document.documentElement.dataset.luz = t;
  $('meta[name="theme-color"]').setAttribute('content', t === 'dia' ? '#e9eeeb' : '#0d1614');
  $('#luz').innerHTML = icono(t === 'dia' ? 'luna' : 'sol');
  $('#luz').setAttribute('aria-label', t === 'dia' ? 'Ver de noche' : 'Ver de día');
};
ponerLuz(luz);
$('#luz').addEventListener('click', () => {
  const t = document.documentElement.dataset.luz === 'dia' ? 'noche' : 'dia';
  ponerLuz(t);
  mapa?.tono(t);
  try {
    localStorage.setItem('bitacora-luz', JSON.stringify({ t, dia: fecha() }));
  } catch {
    /* until reload */
  }
});

/* ---------- Outings ---------- */
const barra = $('#salidas');
barra.innerHTML = D.salidas.map((s, i) => `<button type="button" data-i="${i}"><b>${s.nombre}</b><span></span><i></i></button>`).join('');
function pintarSalidas() {
  barra.querySelectorAll<HTMLButtonElement>('button').forEach((b, i) => {
    const ps = deSalida(i),
      hechas = ps.filter((p) => estado(p)).length;
    b.setAttribute('aria-pressed', String(i === salida));
    b.setAttribute(
      'aria-label',
      `Salida ${D.salidas[i].nombre}: ${hechas} de ${ps.length} visitadas, ${decirMetros(D.salidas[i].metros)} a pie`,
    );
    $('span', b).textContent = `${hechas} de ${ps.length} · ${decirMetros(D.salidas[i].metros)}`;
    b.style.setProperty('--va', String(hechas / ps.length));
  });
  document.querySelectorAll<HTMLButtonElement>('#filtros button').forEach((b) => {
    const f = b.dataset.f as Filtro;
    b.setAttribute('aria-pressed', String(f === filtro));
    $('span', b).textContent = String(deSalida(salida).filter((p) => pasa(p, f)).length);
  });
}
barra.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) irASalida(+b.dataset.i!);
});
$('#filtros').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) {
    filtro = b.dataset.f as Filtro;
    pintarSalidas();
    pintarCartas();
  }
});

function irASalida(i: number, slug?: string) {
  const ps = deSalida(i);
  salida = i;
  filtro = 'todas';
  activa = slug ?? (ps.find((p) => !estado(p)) ?? ps[0]).slug;
  pintarSalidas();
  pintarCartas(false);
  recordar();
  const s = D.salidas[i];
  void mapa?.salida(s, ps).then(() => {
    if (D.salidas[salida] === s) andar();
  });
  marcarMapa();
}

/* ---------- Cards: swiping them walks the route ---------- */
const cartas = $('#cartas');
const sello = (e: Estado) => (e ? `<span class="sello" data-e="${e}">${NOMBRE[e]}</span>` : '');
function carta(p: Parada, antes?: Parada) {
  const a = abierto(p),
    m = antes ? D.metros[pos.get(antes.slug)!][pos.get(p.slug)!] : 0,
    e = estado(p);
  return `<li class="carta" data-slug="${p.slug}" data-e="${e}" style="--c:${p.color};--t:${p.tinta}">
    <button type="button" class="telefono" data-que="hoja" aria-label="Notas de ${esc(p.nombre)}"><img src="/vistas/${p.slug}.webp" alt="" width="400" height="800" loading="lazy" decoding="async">${sello(e)}</button>
    <div class="texto">
      <p class="camino"><span class="num">${p.num}</span><span>${antes ? `${decirMinutos(m)} a pie<br>${decirMetros(m)}` : 'Empieza<br>aquí'}</span>${p.lujo ? '<span class="lujo">De lujo</span>' : ''}</p>
      <h2>${esc(p.nombre)}</h2>
      <p class="que">${esc(p.rubro)}</p>
      <p class="abre ${a ? (a.open ? 'si' : 'no') : ''}">${a ? a.label.replace(' ahora', '') : 'Sin horario en Google'}</p>
      <div class="botones"><a class="boton fuerte" href="${p.web}" target="_blank" rel="noopener">Abrir web</a>${p.pedidos ? `<a class="boton" href="${enlacePedidos(p)}" target="_blank" rel="noopener">Pedidos</a>` : ''}<button type="button" class="boton" data-que="hoja">Anotar</button></div>
    </div>
  </li>`;
}
function pintarCartas(suave = true) {
  visibles = deSalida(salida).filter((p) => pasa(p, filtro));
  cartas.innerHTML =
    visibles.map((p, i) => carta(p, visibles[i - 1])).join('') ||
    `<li class="carta vacia"><p>Ninguna de esta salida está abierta a esta hora, según su horario en Google.</p></li>`;
  if (visibles.length && !visibles.some((p) => p.slug === activa))
    activa = (visibles.find((p) => p.num >= porSlug.get(activa)!.num) ?? visibles.at(-1)!).slug;
  const k = visibles.findIndex((p) => p.slug === activa);
  cartas.scrollTo({ left: Math.max(0, k) * paso(), behavior: 'instant' });
  if (suave && !quieto)
    cartas.animate(
      [
        { opacity: 0, transform: 'translateY(14px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' },
    );
  activar(k, true);
  andar();
}
const paso = () => {
  const c = cartas.children;
  return c.length > 1 ? (c[1] as HTMLElement).offsetLeft - (c[0] as HTMLElement).offsetLeft : 1;
};
let k_ = -1;
function activar(k: number, forzar = false) {
  if (k === k_ && !forzar) return;
  k_ = k;
  cartas.querySelectorAll('.carta').forEach((c, i) => c.classList.toggle('activa', i === k));
  if (visibles[k]) {
    activa = visibles[k].slug;
    recordar();
  }
  marcarMapa();
}
function andar() {
  if (!visibles.length) return;
  const x = Math.min(visibles.length - 1, Math.max(0, cartas.scrollLeft / paso())),
    i = Math.floor(x + 0.001),
    f = Math.max(0, x - i);
  activar(Math.round(x));
  mapa?.andar(visibles[i].num - 1, (visibles[i + 1] ?? visibles[i]).num - 1, f);
}
let cuadro = 0;
cartas.addEventListener(
  'scroll',
  () => {
    cuadro ||= requestAnimationFrame(() => {
      cuadro = 0;
      andar();
    });
  },
  { passive: true },
);
cartas.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-que="hoja"]'),
    c = (e.target as HTMLElement).closest<HTMLElement>('.carta');
  if (b && c?.dataset.slug) abrirHoja(porSlug.get(c.dataset.slug)!);
});
function irA(p: Parada) {
  verVista('ruta');
  if (p.salida !== salida) return irASalida(p.salida, p.slug);
  if (!visibles.includes(p)) {
    filtro = 'todas';
    activa = p.slug;
    pintarSalidas();
    return pintarCartas();
  }
  cartas.scrollTo({ left: visibles.indexOf(p) * paso(), behavior: quieto ? 'instant' : 'smooth' });
}
function marcarMapa() {
  mapa?.marcar(activa, new Set(visibles.map((p) => p.slug)), new Map(D.paradas.map((p) => [p.slug, estado(p)])));
}

/* ---------- List ---------- */
type Que = 'todas' | 'lujo' | 'abiertas' | '' | Exclude<Estado, ''>;
let que: Que | 'pendientes' = 'todas',
  busca = '';
const plano = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
function pintarLista() {
  const todos = D.paradas.map((p) => ({ p, n: notas.de(p.slug) })),
    cuenta = (e: Estado) => todos.filter((x) => x.n.e === e).length;
  $('#cuenta').innerHTML = `<b>${46 - cuenta('')}</b> de ${todos.length} visitadas`;
  $('#resumen').textContent =
    `${cuenta('confirmado')} ${cuenta('confirmado') === 1 ? 'confirmada' : 'confirmadas'}, ${cuenta('volver')} por volver y ${cuenta('')} por visitar. Las barras altas son las de lujo.`;
  $('#franja').innerHTML = D.salidas
    .map(
      (_, i) =>
        `<span>${deSalida(i)
          .map((p) => `<i data-e="${estado(p)}"${p.lujo ? ' class="de-lujo"' : ''}></i>`)
          .join('')}</span>`,
    )
    .join('');
  document.querySelectorAll<HTMLButtonElement>('#ver button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === que)));
  const pasaLista = (p: Parada, n: Nota) =>
    (que === 'todas' || (que === 'pendientes' ? !n.e : que === 'lujo' || que === 'abiertas' ? pasa(p, que) : n.e === que)) &&
    plano(`${p.nombre} ${p.rubro} ${p.sedes[0].direccion} ${n.dueno} ${n.nota}`).includes(plano(busca));
  const grupos = D.salidas
    .map((s, i) => ({ s, i, ps: todos.filter(({ p, n }) => p.salida === i && pasaLista(p, n)) }))
    .filter((g) => g.ps.length);
  $('#filas').innerHTML =
    grupos
      .map(
        ({ s, ps }) =>
          `<section><h2>${s.nombre}<span>${decirMetros(s.metros)}, ${decirMinutos(s.metros)} a pie</span></h2><ul>${ps.map(({ p, n }) => fila(p, n)).join('')}</ul></section>`,
      )
      .join('') || '<p class="nada">No hay ninguna así todavía.</p>';
}
function fila(p: Parada, n: Nota) {
  const a = abierto(p),
    dato = n.dueno || n.nota ? [n.dueno && `Dueño: ${n.dueno}`, n.nota].filter(Boolean).join('. ') : p.rubro;
  return `<li><button type="button" class="fila" data-slug="${p.slug}" data-e="${n.e}" style="--c:${p.color};--t:${p.tinta}"><span class="num">${p.num}</span>
    <span class="quien"><b>${esc(p.nombre)}</b><small>${esc(dato)}</small></span>
    <span class="como">${p.lujo ? '<span class="lujo">De lujo</span>' : ''}<span class="punto ${a ? (a.open ? 'si' : 'no') : ''}">${a ? (a.open ? 'Abierto' : 'Cerrado') : 'Llamar'}</span></span><span class="estado">${n.e ? icono(MARCA[n.e]) : ''}</span></button></li>`;
}
$('#ver').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) {
    que = b.dataset.f as typeof que;
    pintarLista();
  }
});
$('#busca').addEventListener('input', (e) => {
  busca = (e.target as HTMLInputElement).value;
  pintarLista();
});
const abrirDesde = (e: Event) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-slug]');
  if (!b || (e.target as HTMLElement).closest('a')) return;
  const p = porSlug.get(b.dataset.slug!)!;
  if (ancha.matches) irA(p);
  abrirHoja(p);
};
$('#filas').addEventListener('click', abrirDesde);

/* ---------- To go back ---------- */
function pintarVolver() {
  const hoy = fecha(),
    ahora = new Date().toTimeString().slice(0, 5);
  const citas = D.paradas
    .map((p) => ({ p, n: notas.de(p.slug) }))
    .filter((x) => x.n.e === 'volver')
    .sort((a, b) => `${a.n.dia || '9'}${a.n.hora || '99'}`.localeCompare(`${b.n.dia || '9'}${b.n.hora || '99'}`));
  const tarde = (n: Nota) => !!n.dia && (n.dia < hoy || (n.dia === hoy && !!n.hora && n.hora < ahora));
  const grupo = (n: Nota) => (tarde(n) ? 'Se pasó la hora' : n.dia ? decirDia(n.dia) : 'Sin fecha');
  const grupos: [string, typeof citas][] = [];
  for (const c of citas) {
    const g = grupo(c.n),
      u = grupos.find((x) => x[0] === g);
    u ? u[1].push(c) : grupos.push([g, [c]]);
  }
  $('#citas').innerHTML =
    grupos
      .map(
        ([g, cs]) =>
          `<section class="${g === 'Se pasó la hora' ? 'tarde' : ''}"><h2>${g}</h2><ul>${cs
            .map(
              ({ p, n }) => `<li class="cita" data-slug="${p.slug}" style="--c:${p.color};--t:${p.tinta}">
      <button type="button" class="hora">${n.hora ? n.hora.replace(/^0/, '') : icono('reloj')}</button>
      <button type="button" class="quien"><b>${esc(p.nombre)}</b><small>${esc([n.dueno && `Pregunta por ${n.dueno}`, g === 'Se pasó la hora' ? decirDia(n.dia) : '', n.nota].filter(Boolean).join('. ') || p.sedes[0].direccion)}</small></button>
      <span class="atajos">${p.sedes[0].tel ? `<a href="tel:${p.sedes[0].tel}" aria-label="Llamar a ${esc(p.nombre)}">${icono('telefono')}</a>` : ''}<a href="${comoLlegar(p)}" target="_blank" rel="noopener" aria-label="Cómo llegar a ${esc(p.nombre)}">${icono('llegar')}</a></span></li>`,
            )
            .join('')}</ul></section>`,
      )
      .join('') ||
    `<div class="nada"><p>Aquí aparecen los negocios a los que tienes que regresar, ordenados por día y hora.</p><p>Se llenan solos cuando marcas <b>Por volver</b> en uno.</p></div>`;
  const n = citas.length,
    g = $('#globo');
  g.textContent = String(n);
  g.hidden = !n;
  g.classList.toggle(
    'urge',
    citas.some((c) => c.n.dia === hoy || tarde(c.n)),
  );
}
$('#citas').addEventListener('click', abrirDesde);

/* ---------- Notes of one business ---------- */
const hoja = $<HTMLDialogElement>('#hoja'),
  cuerpo = $('#hoja-cuerpo');
let en: Parada | null = null,
  alAbrir: Estado = '';
const FRASES = ['No estaba el dueño', 'Estaba cerrado', 'Le gustó', 'Quiere pensarlo', 'No le interesa'];
const HORAS = ['09:00', '11:00', '15:00', '17:00', '19:00'];
function abrirHoja(p: Parada) {
  en = p;
  const n = notas.de(p.slug),
    s = p.sedes[0],
    a = abierto(p);
  alAbrir = n.e;
  const dias = Array.from({ length: 7 }, (_, i) => masDias(i)),
    corto = new Intl.DateTimeFormat('es-EC', { weekday: 'short', day: 'numeric' });
  const wa = p.sedes.find((x) => x.wa)?.wa;
  cuerpo.style.setProperty('--c', p.color);
  cuerpo.style.setProperty('--t', p.tinta);
  cuerpo.innerHTML = `
    <header class="portada" id="asa"><span class="tirador" aria-hidden="true"></span>
      <button type="button" class="cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button>
      <img src="/vistas/${p.slug}.webp" alt="" width="400" height="800"><div><p>${D.salidas[p.salida].nombre}, parada ${p.num}</p><h2 id="hoja-nombre">${esc(p.nombre)}</h2><p>${esc(p.rubro)}${p.lujo ? '<span class="lujo">De lujo</span>' : ''}</p></div>
      <span id="hoja-sello">${sello(n.e)}</span></header>
    <nav class="accesos" aria-label="Accesos">
      <a href="${p.web}" target="_blank" rel="noopener">${icono('web')}Abrir web</a>
      ${p.pedidos ? `<a href="${enlacePedidos(p)}" target="_blank" rel="noopener">${icono('pedidos')}Pedidos</a>` : ''}
      ${s.tel ? `<a href="tel:${s.tel}">${icono('telefono')}Llamar</a>` : ''}
      <a href="${comoLlegar(p)}" target="_blank" rel="noopener">${icono('llegar')}Llegar</a>
      ${wa ? `<a href="https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola, soy la persona que les visitó por la página web. Aquí la pueden ver: ${enlaceWeb(p)}`)}" target="_blank" rel="noopener">${icono('whatsapp')}Enviar</a>` : ''}
    </nav>
    <div class="estados" role="group" aria-label="Cómo quedó la visita">${(['visitado', 'volver', 'confirmado'] as Estado[]).map((e) => `<button type="button" data-e="${e}" aria-pressed="${n.e === e}">${icono(MARCA[e])}${NOMBRE[e]}</button>`).join('')}</div>
    <form class="apunte" autocomplete="off" onsubmit="return false">
      <label for="f-dueno">Dueño o encargado</label><input id="f-dueno" name="dueno" type="text" maxlength="120" autocapitalize="words" placeholder="Cómo se llama" value="${esc(n.dueno)}">
      <fieldset><legend>Cuándo volver</legend>
        <div class="fichas" id="f-dias">${dias.map((d, i) => `<button type="button" data-dia="${fecha(d)}">${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : corto.format(d).replace(',', '')}</button>`).join('')}<label class="otra">Otro día<input type="date" name="dia" min="${fecha()}" value="${n.dia}"></label></div>
        <div class="fichas" id="f-horas"><input type="time" name="hora" aria-label="Hora para volver" value="${n.hora}">${HORAS.map((h) => `<button type="button" data-hora="${h}">${h.replace(/^0/, '')}</button>`).join('')}</div>
      </fieldset>
      <label for="f-nota">Notas</label><textarea id="f-nota" name="nota" rows="3" maxlength="2000" placeholder="Qué te dijeron, qué hay que cambiar, precio conversado">${esc(n.nota)}</textarea>
      <div class="fichas" id="f-frases">${FRASES.map((f) => `<button type="button" data-frase="${f}">${f}</button>`).join('')}</div>
      <p class="copia" data-copia role="status"></p>
    </form>
    <section class="guion"><h3>Para la visita</h3><dl><div><dt>Muestra</dt><dd>${esc(p.visita.muestra)}</dd></div><div><dt>Confirma</dt><dd>${esc(p.visita.confirma)}</dd></div><div><dt>Ofrece después</dt><dd>${esc(p.visita.ofrece)}</dd></div></dl></section>
    <section class="local"><h3>El local</h3><p class="abre ${a ? (a.open ? 'si' : 'no') : ''}">${a ? a.label : 'Google no publica su horario. Llama antes de ir.'}</p>
      ${p.sedes
        .map(
          (
            x,
            i,
          ) => `<div>${x.nombre ? `<h4>${esc(x.nombre)}</h4>` : ''}<p>${esc(x.direccion)}${x.referencia ? `, ${esc(x.referencia)}` : ''}</p>${x.horario.length ? `<ul>${x.horario.map(([d, h]) => `<li><span>${esc(d)}</span> ${esc(h)}</li>`).join('')}</ul>` : ''}
      <p class="enlaces">${x.telVista ? `<a href="tel:${x.tel}">${x.telVista}</a>` : 'Sin teléfono publicado'}${i ? `<a href="${comoLlegar(p, i)}" target="_blank" rel="noopener">Cómo llegar</a>` : ''}<a href="https://maps.google.com/maps?cid=${x.cid}" target="_blank" rel="noopener">Ficha de Google</a></p></div>`,
        )
        .join('')}
      <p class="aparte">Horario normal según Google. En estos días festivos puede cambiar.</p></section>`;
  marcarFichas();
  decirCopia(copia);
  cuerpo.scrollTop = 0;
  if (!hoja.open) {
    hoja.showModal();
    history.pushState({ hoja: 1 }, '');
    requestAnimationFrame(() => hoja.classList.add('abierta'));
  }
}
function marcarFichas() {
  if (!en) return;
  const n = notas.de(en.slug);
  cuerpo.querySelectorAll<HTMLElement>('[data-dia]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dia === n.dia)));
  cuerpo.querySelectorAll<HTMLElement>('[data-hora]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hora === n.hora)));
  const suelto = !!n.dia && ![...cuerpo.querySelectorAll<HTMLElement>('[data-dia]')].some((b) => b.dataset.dia === n.dia);
  const otra = $('.otra', cuerpo);
  otra.classList.toggle('puesta', suelto);
  (otra.firstChild as Text).data = suelto ? decirDia(n.dia) : 'Otro día';
}
function ponerEstado(e: Estado) {
  if (!en) return;
  const antes = notas.de(en.slug).e,
    nuevo = e === antes ? '' : e;
  notas.escribir(en.slug, { e: nuevo });
  cuerpo.querySelectorAll<HTMLElement>('.estados button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.e === nuevo)));
  const hueco = $('#hoja-sello');
  hueco.innerHTML = sello(nuevo);
  if (nuevo) {
    navigator.vibrate?.(nuevo === 'confirmado' ? [18, 50, 18, 50, 40] : 18);
    if (!quieto)
      hueco.firstElementChild!.animate(
        [
          { transform: 'rotate(-9deg) scale(2.1)', opacity: 0 },
          { transform: 'rotate(-9deg) scale(0.94)', opacity: 1, offset: 0.6 },
          { transform: 'rotate(-9deg) scale(1)' },
        ],
        { duration: 380, easing: 'cubic-bezier(.23,1,.32,1)' },
      );
  }
}
/** A day or an hour to go back marks the business as "por volver" by itself. */
const ponerCita = (c: Partial<Nota>) => {
  if (!en) return;
  const n = notas.de(en.slug),
    hay = c.dia || c.hora;
  if (c.hora && !n.dia) c.dia = fecha();
  notas.escribir(en.slug, c);
  if (hay && n.e !== 'volver') ponerEstado('volver');
  llenar();
  marcarFichas();
};
const llenar = () => {
  if (!en) return;
  const n = notas.de(en.slug);
  for (const [k, v] of [
    ['dueno', n.dueno],
    ['nota', n.nota],
    ['dia', n.dia],
    ['hora', n.hora],
  ]) {
    const c = cuerpo.querySelector<HTMLInputElement>(`[name="${k}"]`);
    if (c && c !== document.activeElement && c.value !== v) c.value = v;
  }
};
cuerpo.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('button');
  if (!b || !en) return;
  const d = b.dataset,
    n = notas.de(en.slug);
  if ('cerrar' in d) history.back();
  else if (d.e) ponerEstado(d.e as Estado);
  else if (d.dia) ponerCita({ dia: d.dia === n.dia ? '' : d.dia });
  else if (d.hora) ponerCita({ hora: d.hora === n.hora ? '' : d.hora });
  else if (d.frase) {
    notas.escribir(en.slug, { nota: n.nota ? `${n.nota.replace(/\.?\s*$/, '')}. ${d.frase}` : d.frase });
    llenar();
  }
});
cuerpo.addEventListener('input', (ev) => {
  const c = ev.target as HTMLInputElement;
  if (!en) return;
  if (c.name === 'dia') ponerCita({ dia: c.value });
  else if (c.name === 'hora') ponerCita({ hora: c.value });
  else if (c.name === 'dueno' || c.name === 'nota') notas.escribir(en.slug, { [c.name]: c.value });
});

function cerrarHoja() {
  if (!hoja.open) return;
  const p = en!,
    hecho = !alAbrir && !!estado(p);
  en = null;
  hoja.classList.remove('abierta');
  $('.caja', hoja).style.transform = '';
  setTimeout(
    () => {
      hoja.close();
      if (hecho && document.body.dataset.vista === 'ruta') seguirRuta(p);
    },
    quieto ? 0 : 260,
  );
}
/** Done with this one: on to the next that is still to visit. */
function seguirRuta(p: Parada) {
  const s = visibles.find((x) => x.num > p.num && !estado(x)) ?? visibles.find((x) => !estado(x));
  if (s) irA(s);
  else decir(`Salida ${D.salidas[p.salida].nombre} completa.`);
}
addEventListener('popstate', cerrarHoja);
hoja.addEventListener('cancel', (e) => {
  e.preventDefault();
  history.back();
});
hoja.addEventListener('click', (e) => {
  if (e.target === hoja) history.back();
});
// Dragging the cover down closes it; a quick flick is enough.
let y0 = 0,
  t0 = 0,
  tira = false;
hoja.addEventListener('pointerdown', (e) => {
  const h = (e.target as HTMLElement).closest('#asa');
  if (!h || (e.target as HTMLElement).closest('button') || tira) return;
  tira = true;
  y0 = e.clientY;
  t0 = e.timeStamp;
  h.setPointerCapture(e.pointerId);
  $('.caja', hoja).style.transition = 'none';
});
hoja.addEventListener('pointermove', (e) => {
  if (tira) {
    const d = e.clientY - y0;
    $('.caja', hoja).style.transform = `translateY(${d > 0 ? d : d / 6}px)`;
  }
});
const suelta = (e: PointerEvent) => {
  if (!tira) return;
  tira = false;
  const d = e.clientY - y0,
    c = $('.caja', hoja);
  c.style.transition = '';
  if (d > 140 || (d > 24 && d / (e.timeStamp - t0) > 0.5)) history.back();
  else c.style.transform = '';
};
hoja.addEventListener('pointerup', suelta);
hoja.addEventListener('pointercancel', suelta);

/* ---------- Views, messages and refresh ---------- */
function verVista(v: string) {
  document.body.dataset.vista = v;
  document.querySelectorAll<HTMLButtonElement>('#pie button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  if (v === 'lista') pintarLista();
  if (v === 'volver') pintarVolver();
}
$('#pie').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) verVista(b.dataset.v!);
});
const aviso = $('#aviso');
let quita = 0;
function decir(t: string) {
  aviso.textContent = t;
  aviso.classList.add('ver');
  clearTimeout(quita);
  quita = window.setTimeout(() => aviso.classList.remove('ver'), 4200);
}
let copia: Copia = 'guardando';
function decirCopia(c: Copia) {
  copia = c;
  const t = {
    guardando: 'Guardando…',
    servidor: 'Guardado en el teléfono y en tu servidor.',
    'sin-red': 'Sin conexión: queda guardado aquí y se copia al volver la señal.',
    'solo-aqui': 'Guardado solo en este equipo.',
    'sin-permiso': 'Guardado solo aquí. Abre otra vez tu enlace privado para copiarlo al servidor.',
  }[c];
  document.querySelectorAll<HTMLElement>('[data-copia]').forEach((x) => {
    x.textContent = t;
    x.dataset.copia = c;
  });
}
function refrescar(slugs: string[]) {
  for (const s of slugs) {
    const c = cartas.querySelector<HTMLElement>(`[data-slug="${s}"]`),
      e = notas.de(s).e;
    if (!c || c.dataset.e === e) continue;
    c.dataset.e = e;
    c.querySelector('.sello')?.remove();
    $('.telefono', c).insertAdjacentHTML('beforeend', sello(e));
  }
  if (en && slugs.includes(en.slug)) {
    llenar();
    marcarFichas();
  }
  pintarSalidas();
  pintarVolver();
  if (document.body.dataset.vista === 'lista' || ancha.matches) pintarLista();
  marcarMapa();
}

pintarSalidas();
pintarCartas(false);
pintarLista();
pintarVolver();
verVista(ancha.matches ? 'lista' : 'ruta');
addEventListener('resize', () => {
  cartas.scrollTo({ left: Math.max(0, k_) * paso(), behavior: 'instant' });
  mapa?.medir();
});
setInterval(() => {
  if (!document.hidden && !hoja.open) {
    pintarSalidas();
    pintarVolver();
  }
}, 60_000);
$('#gps').addEventListener('click', () => (mapa ? mapa.ubicar() : decir('El mapa todavía no carga.')));

// The map comes last: the cards are already usable while it downloads.
const margen = () =>
  ancha.matches
    ? { top: 110, bottom: 280, left: 440, right: 0 }
    : { top: 120, bottom: innerHeight - $('#cartas').getBoundingClientRect().top + 8, left: 0, right: 0 };
import('./mapa')
  .then(async ({ crearMapa: crear }) => {
    mapa = crear({
      caja: $('#mapa'),
      tono: document.documentElement.dataset.luz as 'dia' | 'noche',
      quieto,
      margen,
      alTocar: (p) => (p.slug === activa ? abrirHoja(p) : irA(p)),
    });
    const s = D.salidas[salida];
    const llega = mapa.salida(s, deSalida(salida));
    await mapa.listo;
    marcarMapa();
    await llega;
    if (D.salidas[salida] === s) andar();
  })
  .catch((e) => {
    console.warn('map', e);
    document.body.classList.add('sin-mapa');
  });
