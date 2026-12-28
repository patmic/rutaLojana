/**
 * Turns the 46 stops of the board into the files that Ruta Lojana imports: one per business, plus the routes.
 * Usage (inside webs/centro/): WEBS_DOMINIO=<real domain> node --experimental-strip-types scripts/ruta-lojana.mjs
 * Writes ../ruta-lojana-datos/, which git ignores: it carries real phones and addresses.
 * Prices are only copied when the business already publishes them; rewards and levels are examples and say so.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { NEGOCIOS } from '../src/data/negocios.ts';
import { LUJO } from '../src/data/lujo.ts';

const raiz = join(import.meta.dirname, '..');
const app = join(raiz, '../..');
const dominio = process.env.WEBS_DOMINIO;
const salida = join(raiz, '../ruta-lojana-datos');
const plataforma = join(raiz, '../plataforma');
const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ruta = leer(join(raiz, 'src/data/ruta.json'));
const fotos = leer(join(raiz, 'src/data/fotos.json'));
const creditos = {};
mkdirSync(salida, { recursive: true });

function copiar(origen, nombre, credito) {
  if (!existsSync(origen)) throw new Error(`Missing file: ${origen}`);
  mkdirSync(dirname(join(salida, nombre)), { recursive: true });
  copyFileSync(origen, join(salida, nombre));
  if (credito) creditos[nombre] = { credit: credito };
  return nombre;
}
const foto = (slug, id) => {
  const f = fotos[`${slug}/${id}`];
  if (!f) throw new Error(`Unknown photo ${slug}/${id}`);
  return copiar(join(raiz, `public/fotos/${slug}/${id}.webp`), `fotos/${slug}-${id}.webp`, f.credito);
};
const fotoLujo = (p) => p && copiar(join(plataforma, 'public', p.src), `fotos/${p.src.split('/').slice(-2).join('-')}`, p.credit);

/* ---------- Hours: "Mo-Sa 09:00-19:00" becomes { "1": [["09:00", "19:00"]] } ---------- */
const DIAS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function horario(abre) {
  const semana = {};
  for (const linea of abre) {
    const [dias, horas] = linea.split(' ');
    const [a, b = a] = dias.split('-').map((d) => DIAS.indexOf(d));
    const [de, hasta] = horas.split('-');
    for (let d = a; d <= b; d++) (semana[d + 1] ??= []).push([de, hasta]);
  }
  for (const tramos of Object.values(semana)) tramos.sort((x, y) => x[0].localeCompare(y[0]));
  return semana;
}

/* ---------- Colour: the one of the board, darkened only until it reads on white ---------- */
const rgb = (h) => {
  const x = h.length === 4 ? h.replace(/[0-9a-f]/gi, '$&$&') : h;
  return [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
};
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const luz = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const enBlanco = (c) => 1.05 / (luz(c) + 0.05);
function legible(h, minimo) {
  let c = rgb(h);
  while (enBlanco(c) < minimo) c = c.map((v) => v * 0.94);
  return hex(c);
}
const mezcla = (h, k) => hex(rgb(h).map((v) => 255 - (255 - v) * k));

/* ---------- Kinds: food takes orders and tables; the rest show a catalogue ---------- */
const TIPO = {
  tipico: { template: 'template-gastronomia', icon: 'tamal', heading: 'Fraunces' },
  parrilla: { template: 'template-parrilla', icon: 'parrilla', heading: 'Oswald' },
  cafe: { template: 'template-cafeteria', icon: 'cafe', heading: 'DM Serif Display' },
  bar: { template: 'template-mirador', icon: 'copa', heading: 'Syne' },
  dulce: { template: 'template-dulceria', icon: 'postre', heading: 'Gloock' },
  mesa: { template: 'template-mesa', icon: 'copa', heading: 'Playfair Display' },
  tienda: { template: 'template-mesa', icon: 'estrella', heading: 'Bricolage Grotesque', comida: false },
  servicio: { template: 'template-mesa', icon: 'estrella', heading: 'Montserrat', comida: false },
};
const tipoDe = {
  'cecinas-la-y': 'parrilla', arsenia: 'mesa', 'pirata-cordovez': 'tipico', 'tamal-lojano': 'cafe', 'repe-y-bolon': 'cafe',
  'fogon-grill': 'parrilla', 'carbonero-balcon': 'bar', 'carbonero-mirador': 'parrilla', 'ricuras-sal-dulce': 'cafe',
  'papas-del-soda': 'tipico', 'papas-del-hueco': 'tipico', 'sanducheria-criolla': 'tipico', 'la-buona-pasta': 'mesa',
  'brasa-y-lena': 'parrilla', 'costa-norte': 'tipico', 'la-herencia': 'cafe', 'la-huerta': 'bar', 'donuts-factory': 'dulce',
  'el-hortelano': 'dulce', 'horno-odonnell': 'dulce', 'cumanda-coffee': 'cafe', 'titu-cocktail': 'bar',
  'aure-joyeria': 'tienda', 'taller-monaco': 'tienda', 'orange-boutique': 'tienda', 'la-rueca': 'tienda', colorearte: 'tienda',
  'casa-caoba': 'tienda', 'tu-musika': 'tienda', 'lagunas-del-compadre': 'tienda', bicimania: 'tienda', 'bookstore-ecuador': 'tienda',
  verarte: 'tienda', 'optica-martinez': 'tienda',
};

/* ---------- What each downtown page already offers: [name, description, photo] ---------- */
const CARTA = {
  akropolis: { 'Tu evento': [['Boda'], ['Quince años'], ['Grado'], ['Bautizo'], ['Evento de empresa']], 'Para la fiesta': [['Centros de mesa', '', 'centros'], ['Bebidas', '', 'bebidas'], ['DJ', '', 'dj']] },
  'aure-joyeria': { Compromiso: [['Anillos de compromiso', '', 'mano'], ['Solitarios', '', 'diamante']], Grado: [['Anillos de grado', '', 'granate']], Gemas: [['Anillos con esmeralda', '', 'esmeralda'], ['Piedras de color', '', 'verde']] },
  barbaros: { Servicios: [['Corte', '', 'melena'], ['Barba', '', 'canas'], ['Corte y barba', '', 'silla'], ['Diseño']] },
  bicimania: { Bicicletas: [['Montaña', '', 'salto'], ['Ruta', '', 'ruta'], ['Paseo', '', 'morada']], Repuestos: [['Ruedas y llantas', '', 'rueda'], ['Cambios y cadena', '', 'cambios'], ['Frenos', '', 'llanta']], Taller: [['Mantenimiento completo']] },
  'bookstore-ecuador': { Libros: [['Novela juvenil', 'Romance, fantasía y las que todo el mundo está leyendo.', 'leer'], ['Infantiles', 'Para leerles y para que lean solos.', 'infantil'], ['Clásicos', 'Los que siempre vuelven a pedir en el colegio y en la vida.', 'estante'], ['Misterio', 'Para no dormir hasta el último capítulo.', 'pila'], ['Sagas completas', 'Si empezaste el primero, te conseguimos los que siguen.'], ['Desarrollo personal', 'Hábitos, finanzas y cabeza tranquila.']] },
  'brasa-y-lena': { 'De la brasa': [['Costillas de cerdo', 'Doradas por fuera, jugosas por dentro.', 'costillas'], ['Parrillada para compartir', 'Varias carnes, una sola mesa.', 'hero'], ['Asado con menestra', 'Con arroz y menestra al lado.']], 'Para acompañar': [['Menestra', 'También como porción aparte.'], ['Salsas', 'Para acompañar la carne.']] },
  'casa-caoba': { Comedor: [['Comedor de madera', '', 'hero'], ['Sillas de madera y metal', '', 'sillas']], Sala: [['Sofá azul', '', 'sala'], ['Mesas de centro', '', 'mesas'], ['Plantas y repisas', '', 'planta']], 'Estudio y dormitorio': [['Silla moderna', '', 'silla'], ['Mesa auxiliar y lámpara', '', 'lampara']] },
  colorearte: { Materiales: [['Pinceles y brochas', '', 'pinceles'], ['Óleos y acrílicos', '', 'paleta'], ['Lápices de colores', '', 'lapices'], ['Acuarelas y cuadernos', '', 'acuarela'], ['Para los más pequeños', '', 'ninos']] },
  'costa-norte': { 'Del mar': [['Arroz marinero', 'Arroz con todo lo que trajo el mar.', 'arroz'], ['Camarones', 'Al ajillo, apanados o como te gusten.', 'camarones'], ['Conchas y almejas', 'Directo de la olla.', 'conchas']] },
  'cumanda-coffee': { Métodos: [['V60', 'Taza limpia, molienda media fina.', 'hero'], ['Prensa', 'Con cuerpo, molienda gruesa.', 'mesa'], ['Chemex', 'Para dos, en tres tandas.']], 'De la barra': [['Capuchino', '', 'taza']], 'Para llevar': [['Café en grano', '', 'granos']] },
  'donuts-factory': { Donas: [['Chocolate', '', 'hero'], ['Fresa'], ['Vainilla'], ['Glaseada'], ['Maracuyá'], ['Menta'], ['Coco'], ['Café'], ['Mora']] },
  'el-hortelano': { 'Del horno': [['Masa madre', 'Harina, agua, sal y paciencia. Corteza que cruje.', 'centeno'], ['Croissant', 'Capas de mantequilla. Mejor por la mañana.', 'croissant'], ['Pan de molde', 'Para las tostadas de toda la semana.', 'molde']], 'Para esperar el pan': [['Capuchino', 'Con café de Loja.', 'cafe']] },
  'horno-odonnell': { Tortas: [['Torta de cumpleaños', 'Elige sabor, crema y decoración.', 'colores'], ['Torta con frutas', '', 'hero'], ['Torta con velas', '', 'vela']], 'Para una persona': [['Cupcake', '', 'cupcake'], ['Postre con chocolate y frutas', '', 'postre']] },
  'la-buona-pasta': { Pastas: [['Fetuccini', '', 'hero'], ['Canelones', '', 'salsa'], ['Carbonara', '', 'manos'], ['Pesto']], 'También en la mesa': [['Risotto', 'Cremoso, servido al momento.'], ['Ensaladas', 'Para abrir la mesa.', 'tomates'], ['Horchata', 'El toque lojano de la casa italiana.']] },
  'la-herencia': { 'La mañana': [['Huevos a la cacerola', 'De los que se comen con pan.', 'desayuno'], ['Tigrillo', 'Verde majado con queso y huevo.'], ['Café pasado', 'De Loja, como debe ser.', 'hero']], 'El almuerzo': [['Cecina lojana', 'Carne asada, yuca y encurtido.'], ['Hamburguesa', 'Para el antojo del centro.'], ['Limonada', 'Bien fría.']] },
  'la-huerta': { 'Para la noche': [['Cerveza artesanal', '', 'cerveza'], ['Café'], ['Noches de arte', 'Pregunta por lo que hay esta semana.', 'hero'], ['Mesa en el patio', '', 'pared']] },
  'la-rueca': { Mercería: [['Lanas', 'Para tejer chalinas, gorros y cobijas.', 'ovillo'], ['Hilos', 'De bordar, de coser y de tejer.', 'hero'], ['Agujas y palillos', 'De todos los números.', 'agujas'], ['Botones y mercería', 'Lo pequeño que siempre hace falta.', 'estante']] },
  'lagunas-del-compadre': { Montaña: [['Botas de caminata', '', 'botas'], ['Mochilas', '', 'grupo'], ['Impermeables', '', 'niebla']], Campamento: [['Carpas', '', 'carpa'], ['Bolsas de dormir'], ['Cocinetas', '', 'fogata']], Pesca: [['Cañas y carretes', '', 'hero'], ['Anzuelos y señuelos']] },
  'optica-martinez': { Armazones: [['Carey', '', 'carey'], ['Negro clásico', '', 'negro'], ['Metal redondo', '', 'metal'], ['Lentes de sol', '', 'mujer']], Servicios: [['Examen de la vista'], ['Reparación de lentes']] },
  'orange-boutique': { Perfumes: [['Cítricos y frescos', '', 'naranjas'], ['Dulces', '', 'dorado'], ['Florales', '', 'manos'], ['Amaderados', '', 'hero']] },
  'papas-del-hueco': { Menú: [['Papas del Hueco', 'Con mayonesa de la casa y ají.', 'papas'], ['Hamburguesa', 'Sola o con papas.', 'burger'], ['Hamburguesa doble', 'Para cuando el hambre va en serio.', 'doble'], ['Combo para compartir', 'Papas y hamburguesas al centro de la mesa.', 'combo']] },
  'papas-del-soda': { Menú: [['Papas con salsa', 'Papas fritas bañadas en la salsa de la casa.', 'salsa'], ['Salchipapa', 'Papas, salchicha y bastante salsa.', 'mesa'], ['Porción extra de salsa', 'Para los que siempre se quedan cortos.'], ['Refresco', 'Bien frío, para acompañar.']] },
  'sanducheria-criolla': { Sánduches: [['Sánduche de pernil', 'Pernil, cebolla encurtida, lechuga y ají, si te atreves.', 'uno'], ['Sánduche sin cebolla', 'El mismo pernil, más suave.', 'dos']] },
  'taller-monaco': { 'Hecho a tu medida': [['Anillo de compromiso', '', 'esmeralda'], ['Aros de matrimonio', '', 'monograma'], ['Joya con tu diseño', 'Una foto, un dibujo o solo la idea.', 'orfebre'], ['Arreglos', '', 'mesa']] },
  'titu-cocktail': { Cócteles: [['Mojito de frutos rojos', 'Hierbabuena, limón y frutos rojos.', 'frutos'], ['Mojito', 'El clásico, con mucho hielo.'], ['Azul', 'Con el borde de sal. Para la foto.', 'azul'], ['Cítrico', 'Naranja, amargo y fresco.', 'naranja']], 'Para picar': [['Platos para compartir', '', 'comida']] },
  'tu-musika': { Cuerdas: [['Guitarras', '', 'guitarra'], ['Guitarras clásicas', '', 'clasica'], ['Violines', '', 'violin']], 'Teclas y percusión': [['Teclados', '', 'teclado'], ['Baterías', '', 'bateria']], Sonido: [['Micrófonos', '', 'microfono']] },
  'vega-studio': { Mirada: [['Diseño de cejas', '', 'hero'], ['Laminado de cejas'], ['Pestañas']], Maquillaje: [['Maquillaje', '', 'maquillaje'], ['Maquillaje para eventos', '', 'retrato']] },
  verarte: { Flores: [['Rosas', '', 'rosa'], ['Tulipanes', '', 'tulipanes'], ['Peonías', '', 'peonias'], ['Ramo de novia', '', 'novia'], ['Ramo de temporada', '', 'ranunculos'], ['Girasoles'], ['Margaritas']] },
  'zait-spa': { Masajes: [['Masaje de espalda', '', 'hero'], ['Masaje facial', '', 'facial'], ['Masaje de manos', '', 'manos'], ['Piedras calientes', '', 'piedras']], Terapia: [['Fisioterapia']] },
  'zamorano-real': { Hotel: [['Habitaciones', '', 'cama'], ['Desayuno', '', 'desayuno'], ['Salón', '', 'salon']] },
};

const mostrador = (slug) => `https://${slug}.${LUJO.some((l) => l.slug === slug) ? '' : 'centro.'}${dominio}/`;
const mesas = leer(join(app, 'herramientas/demo/cafe-neblina.json')).spaces;
const terraza = leer(join(app, 'herramientas/demo/mirador-luna-alta.json')).spaces;
const redes = (urls = []) => {
  const out = {};
  for (const { url } of urls) {
    const red = ['instagram', 'facebook', 'tiktok'].find((r) => new URL(url).hostname.endsWith(`${r}.com`));
    if (red) out[red] = url;
  }
  return out;
};

/** Covers fill a phone screen, so a few businesses need another of their photos: the usual one loses its subject when cropped. */
const PORTADA = { 'aure-joyeria': 'granate', 'tu-musika': 'microfono', bicimania: 'salto', 'repe-y-bolon': 'tigrillo' };
function portada(slug, t) {
  const otra = PORTADA[slug];
  if (!t) return foto(slug, otra ?? 'hero');
  const fotos = t.catalog.categories.flatMap((c) => c.items.map((i) => i.photo)).filter(Boolean);
  return fotoLujo(otra ? fotos.find((f) => f.src.endsWith(`/${otra}.webp`)) : t.photos.hero);
}

function negocio(slug) {
  const lujo = LUJO.find((l) => l.slug === slug),
    n = lujo ?? NEGOCIOS.find((x) => x.slug === slug);
  const t = lujo && leer(join(plataforma, `src/data/tenants/${slug}.json`));
  const tipo = TIPO[tipoDe[slug] ?? 'servicio'],
    comida = tipo.comida !== false;
  const principal = n.sedes[0],
    semana = horario(principal.abre);
  const catalog = t
    ? t.catalog.categories.map((c) => ({
        name: c.name,
        products: c.items.map((i) => ({
          name: i.name,
          description: i.description ?? '',
          price: i.price ?? null,
          ingredients: comida ? (i.details?.includes ?? []) : [],
          photo: fotoLujo(i.photo),
        })),
      }))
    : Object.entries(CARTA[slug]).map(([name, items]) => ({
        name,
        products: items.map(([nombre, description = '', f]) => ({ name: nombre, description, price: null, photo: f && foto(slug, f) })),
      }));
  const estrella = catalog.flatMap((c) => c.products).find((p) => p.photo) ?? catalog[0].products[0];
  const primary = legible(n.color, 5);
  const tinta = n.tinta ?? '#ffffff';
  const espacio = comida && (slug === 'carbonero-balcon' || slug === 'carbonero-mirador' ? terraza : mesas);
  return {
    tenant_id: slug,
    template_id: tipo.template,
    modules: ['catalog', 'promos', 'reservations', 'loyalty', ...(comida ? ['orders'] : [])],
    profile: {
      display_name: n.nombre,
      contact_name: 'Por confirmar',
      contact_email: `contacto@${slug}.invalid`,
      contact_phone: principal.wa ?? principal.tel ?? null,
      address: principal.direccion,
      latitude: principal.lat,
      longitude: principal.lng,
      category: n.rubro,
      // Without the real domain there is no page to link to.
      website_url: dominio ? mostrador(slug) : null,
    },
    theme: {
      ...(!comida && { scene: '' }),
      radius: '1.25rem',
      colors: {
        primary,
        onPrimary: '#ffffff',
        // The second colour of the business when it reads on white; a warm bronze if it is too pale.
        accent: luz(rgb(tinta)) > 0.75 ? '#a86a1c' : legible(tinta, 3.4),
        background: mezcla(primary, 0.035),
        surface: '#ffffff',
        text: '#1b1f1e',
        muted: '#5d6664',
        border: mezcla(primary, 0.16),
      },
      fonts: { heading: tipo.heading, body: 'Figtree' },
    },
    hours: semana,
    locations: n.sedes.slice(1).map((s, i) => ({
      name: s.nombre ?? `Local ${i + 2}`,
      address: s.direccion,
      phone: s.tel ?? null,
      latitude: s.lat,
      longitude: s.lng,
      opening_hours: horario(s.abre),
    })),
    hero: {
      title: (t?.tagline ?? n.desc.split(/(?<=\.) /)[0]).slice(0, 118),
      subtitle: (t?.tagline ?? n.rubro).slice(0, 200),
      photo: portada(slug, t),
    },
    about: t?.intro ?? n.desc,
    notice: `Demo preparada para ${n.nombre}. Todavía no es su página oficial: los premios, los niveles y las mesas son un ejemplo.`,
    social: redes(n.redes),
    catalog,
    reservations: {
      capacity_per_slot: 20,
      max_party_size: 8,
      slot_minutes: 60,
      min_notice_minutes: 60,
      max_days_ahead: 14,
      opening_hours: Object.keys(semana).length ? semana : Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, [['09:00', '18:00']]])),
    },
    ...(comida && {
      spaces: espacio.map((e) => ({
        ...e,
        name: `${e.name} (ejemplo)`,
        panorama: copiar(join(app, 'herramientas/demo', e.panorama), e.panorama, leer(join(app, 'herramientas/demo/creditos.json'))[e.panorama]?.credit),
      })),
    }),
    loyalty: {
      earn_rule: 'visit',
      amount_per_stamp: null,
      icon: tipo.icon,
      daily_limit: 1,
      levels: [
        { name: 'Amigo', from: 0, benefit: 'Ejemplo: te avisamos primero de las novedades.' },
        { name: 'Plata', from: 20, benefit: 'Ejemplo: un detalle de la casa en tu cumpleaños.' },
        { name: 'Oro', from: 40, benefit: 'Ejemplo: un detalle en tu cumpleaños y atención preferente.' },
      ],
      rewards: [
        { name: estrella.name.slice(0, 78), description: 'Premio de ejemplo.', cost: 8, photo: estrella.photo },
        { name: 'Sorpresa de la casa', description: 'Premio de ejemplo.', cost: 15 },
      ],
    },
  };
}

for (const slug of ruta.orden) writeFileSync(join(salida, `${slug}.json`), JSON.stringify(negocio(slug), null, 1));
writeFileSync(join(salida, 'creditos.json'), JSON.stringify(creditos, null, 1));

const RAD = Math.PI / 180;
const largo = (l) => l.slice(1).reduce((s, b, i) => s + Math.hypot((b[0] - l[i][0]) * Math.cos(b[1] * RAD), b[1] - l[i][1]) * 111_320, 0);
// The themed ones repeat businesses of the outings: the server allows it since migration 020.
const routes = [...ruta.salidas, ...(ruta.antojos ?? [])].map((s) => ({
  route_id: s.id ?? s.nombre.toLowerCase(),
  name: s.nombre,
  stops: s.paradas.map((tenant_id, i) => ({
    tenant_id,
    path: i ? s.tramos[i - 1] : [],
    meters: i ? Math.round(ruta.metros[ruta.orden.indexOf(s.paradas[i - 1])]?.[ruta.orden.indexOf(tenant_id)] ?? largo(s.tramos[i - 1])) : 0,
  })),
}));
writeFileSync(join(salida, 'rutas.json'), JSON.stringify({ routes }));
console.log(`${ruta.orden.length} businesses, ${Object.keys(creditos).length} credited photos, ${routes.length} routes`);
