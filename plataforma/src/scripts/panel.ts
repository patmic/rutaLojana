/**
 * The owner's panel. The page holds the live version; each action makes a changed copy, sends it whole and
 * keeps what the server answers. Nothing is a draft: what is saved is on the web, and can be undone.
 */
import { cropFile, modelFile, panoFile, panoView, type ContentScene, type ModelRef, type Content, type ContentItem, type ContentLocation, type Crop, type PhotoRef } from '../server/saas/content';
import type { Revision } from '../server/saas/revisions';
import { itemSlug } from '../lib/slug';
import { showPhone } from '../lib/phone';
import { DAY_NAMES, isAllDay, type Week } from '../lib/week';
import { framePhoto, type Target } from './crop';
import { h, icon, sheet } from './dom';
import { guide3d, guide360, guideButton } from './guides';
import { send, upload } from './send';
import { loadModelViewer, loadPannellum, panorama, type Viewer } from './viewers';

interface Data {
  slug: string; base: number; content: Content; history: Revision[]; seeds: Record<string, string>;
  places: { name: string; address: string }[]; pages: boolean; preview: boolean; noun: string;
  food: boolean; models: 'si' | 'plan' | 'no'; tour: 'si' | 'plan' | 'no'; scenes: string[]; live: boolean;
  limits: Record<'featured' | 'gallery' | 'name' | 'description' | 'minCrop' | 'paragraphs' | 'steps' | 'includes' | 'scenes' | 'scene', number>;
}
const data = JSON.parse(document.getElementById('data')!.textContent!) as Data;
const pane = document.getElementById('pane')!;
const api = `/api/panel/${data.slug}`;
let tab = 'productos';
let search = '';

/* ---------- Saving ---------- */

const toast = document.getElementById('toast')!;
const [toastText, toastUndo] = [toast.querySelector('span')!, toast.querySelector('button')!];
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function say(text: string, kind: 'ok' | 'bad' = 'ok', undo?: number) {
  clearTimeout(toastTimer);
  toastText.textContent = text;
  toast.classList.toggle('is-bad', kind === 'bad');
  toastUndo.hidden = undo === undefined;
  toastUndo.onclick = () => void restore(undo!);
  // Shown again each time so it sits above a sheet that opened after it.
  if (toast.matches(':popover-open')) toast.hidePopover();
  toast.showPopover();
  toastTimer = setTimeout(() => toast.hidePopover(), 9000);
}

/** One request at a time: quick taps wait their turn instead of colliding. */
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
};

function accept(reply: Record<string, any>, message: string) {
  const changed = reply.base !== data.base;
  if (!dirty()) draft = undefined; // hours being edited stay; otherwise they follow the new version
  Object.assign(data, { base: reply.base, content: reply.content, history: reply.history });
  render();
  say(changed ? message : 'No había nada que cambiar', 'ok', changed ? data.history[1]?.id : undefined);
}

/** undefined when saved; otherwise what to fix. */
const change = (edit: (c: Content) => void, message = 'Guardado. Ya está en tu web'): Promise<string | undefined> => inTurn(async () => {
  const content = structuredClone(data.content);
  edit(content);
  const r = await send(`${api}/contenido/`, { base: data.base, content }, 'PUT');
  if (!r.ok) return r.data.error as string;
  accept(r.data, message);
  return undefined;
});

const restore = (revision: number) => inTurn(async () => {
  const r = await send(`${api}/restaurar/`, { base: data.base, revision });
  if (r.ok) accept(r.data, 'Listo, volvió a como estaba');
  else say(r.data.error, 'bad');
});

/* ---------- Photos ---------- */

const srcOf = (p: PhotoRef | null) => (!p ? undefined : 'seed' in p ? data.seeds[p.seed] : `/media/${data.slug}/${cropFile(p.media, p.crop)}.webp`);
const originalUrl = (id: string) => `${api}/fotos/?id=${id}`;

/** Phone photos are huge: they are reduced here first, so uploading with mobile data is quick. */
async function lighten(file: File, side = 2400): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file);
    const k = Math.min(1, side / Math.max(picture.width, picture.height));
    if (k === 1 && file.size < 1_500_000) return file;
    const canvas = h('canvas', { width: Math.round(picture.width * k), height: Math.round(picture.height * k) });
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))) ?? file;
  } catch {
    return file; // the server explains what is wrong with it
  }
}

const pick = (accept = 'image/jpeg,image/png,image/webp') => new Promise<File | undefined>((done) => {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', () => done(input.files?.[0]));
  input.addEventListener('cancel', () => done(undefined));
  input.click();
});

interface Framing { aspect?: number; target?: Target }
/** Chooses, uploads and frames a photo. */
async function newPhoto(f: Framing): Promise<PhotoRef | undefined> {
  const file = await pick();
  if (!file) return undefined;
  say('Subiendo la foto…');
  const r = await send(`${api}/fotos/`, await lighten(file));
  toast.hidePopover();
  if (!r.ok) { say(r.data.error, 'bad'); return undefined; }
  const { id, width, height } = r.data as { id: string; width: number; height: number };
  return frame(id, width, height, f);
}
async function frame(id: string, width: number, height: number, f: Framing, crop?: Crop): Promise<PhotoRef | undefined> {
  const chosen = await framePhoto({ url: originalUrl(id), width, height, crop, minWidth: data.limits.minCrop, ...f });
  return chosen && { media: id, crop: chosen };
}
async function reframe(p: PhotoRef, f: Framing): Promise<PhotoRef | undefined> {
  if ('seed' in p) return undefined;
  const img = new Image();
  img.src = originalUrl(p.media);
  try { await img.decode(); } catch { say('No se pudo abrir la foto. Revisa tu internet.', 'bad'); return undefined; }
  return frame(p.media, img.naturalWidth, img.naturalHeight, f, p.crop);
}

/** The page where the photo of an item shows; a new item borrows the page of another one. */
function itemTarget(item: ContentItem, name: string): Target | undefined {
  if (!data.preview || !data.pages) return undefined;
  const saved = data.content.categories.flatMap((c) => c.items);
  const own = saved.find((i) => i.id === item.id && i.photo) ?? saved.find((i) => i.photo);
  return own && { page: `/${data.slug}/${itemSlug(own.name)}/`, find: (d) => d.querySelector<HTMLImageElement>('.item__photo img'), title: name || undefined };
}
const homeTarget = (selector: string): Target | undefined => (data.preview ? { page: `/${data.slug}/`, find: (d) => d.querySelector<HTMLImageElement>(selector) } : undefined);

const thumb = (p: PhotoRef | null) => {
  const src = srcOf(p);
  return src ? h('img', { className: 'thumb', src, alt: '', loading: 'lazy' }) : h('span', { className: 'thumb' }, icon('photo'));
};

/** Uploads a model or a 360° photo, saying how it goes. undefined when it failed, already explained. */
async function newFile(kind: 'modelo' | 'recorrido', file: Blob): Promise<{ id: string; width: number; height: number } | undefined> {
  say('Subiendo…');
  const r = await upload(`${api}/archivos/?tipo=${kind}`, file, (n) => say(n < 100 ? `Subiendo… ${n}%` : 'Revisando el archivo…'));
  toast.hidePopover();
  if (!r.ok) { say(r.data.error, 'bad'); return undefined; }
  return r.data as { id: string; width: number; height: number };
}

const PLAN_NOTE = { modelo: 'Ver tus platos en 3D viene con el plan Visual.', recorrido: 'El recorrido 360° viene con el plan Premium.' };
const planNote = (kind: 'modelo' | 'recorrido') => h('p', { className: 'note' }, `${PLAN_NOTE[kind]} Escríbenos para activarlo.`);

/* ---------- 3D of an item ---------- */

/** The model turning, as visitors will see it. `ready` hears whether it could be shown. */
function modelStage(src: string, name: string, ready?: (ok: boolean) => void) {
  const word = h('p', {}, 'Cargando el modelo…');
  const box = h('div', { className: 'stage' }, word);
  const failed = () => { word.textContent = 'No se pudo mostrar el modelo.'; ready?.(false); };
  void loadModelViewer().then(() => {
    const mv = document.createElement('model-viewer');
    for (const [k, v] of Object.entries({ src, alt: `${name} en 3D`, 'camera-controls': '', 'auto-rotate': '', 'auto-rotate-delay': '0', 'rotation-per-second': '45deg', 'interaction-prompt': 'none', 'shadow-intensity': '1', 'touch-action': 'pan-y', loading: 'eager' })) mv.setAttribute(k, v);
    mv.addEventListener('load', () => { word.remove(); ready?.(true); }, { once: true });
    mv.addEventListener('error', () => { mv.remove(); failed(); }, { once: true });
    box.append(mv);
  }, failed);
  return box;
}

async function newModel(name: string): Promise<ModelRef | undefined> {
  // No filter: phones do not know the GLB type and would leave the file greyed out.
  const file = await pick('');
  if (!file) return undefined;
  // The usual mistakes are told apart here, before sending 20 MB with mobile data.
  const start = new TextDecoder('latin1').decode(await file.slice(0, 4).arrayBuffer());
  if (/\.usdz$/i.test(file.name)) { say('Ese archivo es USDZ. En la app elige exportar como GLB.', 'bad'); return undefined; }
  if (start !== 'glTF' && !start.startsWith('PK')) { say('Ese archivo no es un modelo GLB. Mira la guía para exportarlo.', 'bad'); return undefined; }
  const saved = await newFile('modelo', new Blob([file], { type: 'model/gltf-binary' }));
  if (!saved) return undefined;
  return new Promise((done) => {
    let chosen: ModelRef | undefined;
    const use = h('button', { type: 'button', className: 'btn', disabled: true, onclick: () => { chosen = { model: saved.id }; dialog.close(); } }, 'Usar este modelo');
    const dialog = sheet('Así se verá en 3D', [
      modelStage(`/media/${data.slug}/${modelFile(saved.id)}`, name || 'Tu plato', (ok) => (use.disabled = !ok)),
      h('p', { className: 'soft' }, 'Gíralo con el dedo y míralo por todos lados. Si salió con huecos, repite el escaneo con más fotos y mejor luz.'),
    ], [h('button', { type: 'button', className: 'btn btn--line', onclick: () => dialog.close() }, 'Cancelar'), use]);
    dialog.addEventListener('close', () => done(chosen));
  });
}

/* ---------- Products ---------- */

const money = (n: number | null) => (n === null ? 'Consultar' : `$${n.toFixed(2)}`);
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const newId = (prefix: string) => prefix + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(36).padStart(2, '0')).join('');

function productRow(item: ContentItem) {
  const input = h('input', { type: 'checkbox', checked: item.available, 'aria-label': `${item.name} disponible` });
  const word = h('span', {}, item.available ? 'Disponible' : 'Agotado');
  input.addEventListener('change', async () => {
    const on = input.checked;
    word.textContent = on ? 'Disponible' : 'Agotado';
    const error = await change((c) => { for (const i of c.categories.flatMap((x) => x.items)) if (i.id === item.id) i.available = on; }, `${item.name}: ${on ? 'disponible' : 'agotado'}`);
    if (error) { say(error, 'bad'); render(); }
  });
  return h('li', { className: `item${item.available ? '' : ' is-out'}` },
    h('button', { type: 'button', className: 'item__open', 'data-item': item.id, onclick: () => editItem(item) },
      thumb(item.photo),
      h('span', {}, h('span', { className: 'item__name' }, item.name), h('span', { className: 'soft small num' }, `${money(item.price)}${item.featured ? ' · Destacado' : ''}`))),
    h('label', { className: 'switch' }, input, word));
}

function products() {
  const list = h('div', { className: 'stack' });
  const fill = () => {
    const q = plain(search.trim());
    const groups = data.content.categories.map((c) => ({ c, items: c.items.filter((i) => plain(i.name).includes(q)) })).filter((g) => g.items.length);
    list.replaceChildren(...groups.map(({ c, items }) =>
      h('section', { className: 'group' },
        h('header', { className: 'group__head' }, h('h3', {}, c.name), h('button', { type: 'button', className: 'icon', 'aria-label': `Cambiar el nombre de ${c.name}`, onclick: () => renameCategory(c.id, c.name) }, icon('pencil'))),
        h('ul', {}, ...items.map(productRow)))));
    if (!groups.length) list.append(h('p', { className: 'empty' }, `No hay nada con «${search}».`));
  };
  fill();
  const prices = h('input', { type: 'checkbox', checked: data.content.showPrices });
  prices.addEventListener('change', async () => {
    const on = prices.checked;
    const error = await change((c) => void (c.showPrices = on), on ? 'Tu web ya muestra los precios' : 'Tu web ya no muestra los precios');
    if (error) { say(error, 'bad'); render(); }
  });
  return [
    h('div', { className: 'pane__head' }, h('h2', {}, document.querySelector(`#tab-productos`)!.textContent!), h('button', { type: 'button', className: 'btn btn--slim', onclick: () => editItem() }, icon('plus'), 'Agregar')),
    h('label', { className: 'search' }, h('span', { className: 'sr' }, 'Buscar'), icon('search'), h('input', { className: 'in', type: 'search', placeholder: 'Buscar', value: search, oninput: (e: Event) => { search = (e.target as HTMLInputElement).value; fill(); } })),
    list,
    h('label', { className: 'switch' }, prices, h('span', {}, 'Mostrar los precios en la web')),
  ];
}

const errorBox = () => h('p', { className: 'err', role: 'alert', hidden: true });
const showError = (box: HTMLElement, text: string) => { box.textContent = text; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); };

/** Runs an action with its button busy, so it cannot be pressed twice. */
const busy = (button: HTMLButtonElement, work: () => Promise<unknown>) => async () => {
  if (button.getAttribute('aria-busy')) return;
  button.setAttribute('aria-busy', 'true');
  try { await work(); } finally { button.removeAttribute('aria-busy'); }
};

function renameCategory(id: string, current: string) {
  const err = errorBox();
  const input = h('input', { className: 'in', value: current, maxLength: data.limits.name });
  const save = h('button', { type: 'button', className: 'btn' }, 'Guardar');
  save.onclick = busy(save, async () => {
    const error = await change((c) => { const cat = c.categories.find((x) => x.id === id); if (cat) cat.name = input.value; });
    if (error) showError(err, error); else dialog.close();
  });
  const dialog = sheet('Nombre de la categoría', [h('label', { className: 'field' }, h('span', {}, 'Nombre'), input), err], [save]);
}

function editItem(existing?: ContentItem) {
  const cats = data.content.categories;
  const item: ContentItem = existing ? structuredClone(existing) : { id: newId('x'), name: '', description: '', price: null, available: true, featured: false, photo: null, details: { story: [], steps: [], includes: [], excludes: [] }, model: null };
  const from = cats.find((c) => c.items.some((i) => i.id === item.id))?.id ?? cats[0].id;
  const err = errorBox();
  const name = h('input', { className: 'in', value: item.name, maxLength: data.limits.name, autocomplete: 'off' });
  const price = h('input', { className: 'in num', value: item.price === null ? '' : item.price.toFixed(2), inputMode: 'decimal', autocomplete: 'off', placeholder: 'Consultar' });
  const description = h('textarea', { className: 'in', maxLength: data.limits.description, value: item.description });
  const NEW = '+';
  const category = h('select', { className: 'in' }, ...cats.map((c) => h('option', { value: c.id }, c.name)), h('option', { value: NEW }, 'Crear otra categoría…'));
  category.value = from;
  const newCategory = h('input', { className: 'in', maxLength: data.limits.name });
  const newField = h('label', { className: 'field', hidden: true }, h('span', {}, 'Nombre de la categoría nueva'), newCategory);
  category.addEventListener('change', () => { newField.hidden = category.value !== NEW; if (!newField.hidden) newCategory.focus(); });
  const featured = h('input', { type: 'checkbox', checked: item.featured });

  const photo = h('div', { className: 'photo' });
  const framing = (): Framing => ({ aspect: 4 / 3, target: itemTarget(item, name.value) });
  const setPhoto = (p: PhotoRef | null | undefined) => { if (p !== undefined) { item.photo = p; drawPhoto(); } };
  const drawPhoto = () => photo.replaceChildren(thumb(item.photo), h('div', { className: 'photo__do' },
    h('button', { type: 'button', className: 'link', onclick: async () => setPhoto(await newPhoto(framing())) }, item.photo ? 'Cambiar foto' : 'Agregar foto'),
    item.photo && 'media' in item.photo && h('button', { type: 'button', className: 'link', onclick: async () => setPhoto(await reframe(item.photo!, framing())) }, 'Encuadrar'),
    item.photo && h('button', { type: 'button', className: 'link', onclick: () => setPhoto(null) }, 'Quitar')));
  drawPhoto();

  // The page of the item: one paragraph, step or ingredient per line.
  const lines = (now: string[]) => h('textarea', { className: 'in', value: now.join('\n'), rows: Math.max(3, now.length + 1) });
  const story = lines(item.details.story);
  const steps = lines(item.details.steps);
  const has = lines(item.details.includes);
  const hasNot = lines(item.details.excludes);
  const read = (el: HTMLTextAreaElement) => el.value.split('\n').map((l) => l.trim()).filter(Boolean);
  const linesField = (label: string, el: HTMLTextAreaElement, hint: string) => h('label', { className: 'field' }, h('span', {}, label), el, h('small', {}, hint));

  const model = h('div', { className: 'stack' });
  const setModel = (m: ModelRef | null | undefined) => { if (m !== undefined) { item.model = m; drawModel(); } };
  const drawModel = () => {
    const own = item.model && 'model' in item.model ? item.model.model : undefined;
    const add = h('button', { type: 'button', className: own ? 'link' : 'btn btn--line' }, own ? 'Cambiar modelo' : 'Subir modelo 3D');
    add.onclick = busy(add, async () => setModel(await newModel(name.value)));
    model.replaceChildren(own
      ? modelStage(`/media/${data.slug}/${modelFile(own)}`, item.name)
      : h('p', { className: 'soft' }, data.live ? 'Este plato todavía no tiene 3D.' : 'Este plato todavía no tiene su 3D. Mientras tanto, la demo muestra uno de ejemplo.'),
      h('div', { className: 'photo__do' }, add, own && h('button', { type: 'button', className: 'link', onclick: () => setModel(null) }, 'Quitar') || ''));
  };
  if (data.models === 'si') drawModel();

  const save = h('button', { type: 'button', className: 'btn' }, existing ? 'Guardar' : 'Agregar a mi web');
  save.onclick = busy(save, async () => {
    err.hidden = true;
    const typed = price.value.trim().replace('$', '').replace(',', '.').trim();
    if (typed && !/^\d+(\.\d{1,2})?$/.test(typed)) { price.setAttribute('aria-invalid', 'true'); price.focus(); return showError(err, 'El precio va solo con números, por ejemplo 4.50. Déjalo vacío para que diga «Consultar».'); }
    price.removeAttribute('aria-invalid');
    Object.assign(item, { name: name.value, description: description.value, price: typed ? Number(typed) : null, featured: featured.checked, details: { story: read(story), steps: read(steps), includes: read(has), excludes: read(hasNot) } });
    const error = await change((c) => {
      let to = c.categories.find((x) => x.id === category.value);
      if (category.value === NEW) c.categories.push((to = { id: newId('x').slice(0, 20), name: newCategory.value, items: [] }));
      const old = c.categories.find((x) => x.items.some((i) => i.id === item.id));
      const at = old?.items.findIndex((i) => i.id === item.id) ?? -1;
      if (old && old === to) {
        // The switch in the list may have changed while this was open.
        old.items[at] = { ...item, available: old.items[at].available };
        return;
      }
      if (old) old.items.splice(at, 1);
      to!.items.push(item);
      c.categories = c.categories.filter((x) => x.items.length);
    });
    if (error) showError(err, error); else dialog.close();
  });
  const remove = existing && h('button', { type: 'button', className: 'btn btn--bad' }, 'Eliminar');
  if (remove) remove.onclick = busy(remove, async () => {
    const error = await change((c) => {
      for (const x of c.categories) x.items = x.items.filter((i) => i.id !== item.id);
      c.categories = c.categories.filter((x) => x.items.length);
    }, `Se eliminó ${existing.name}`);
    if (error) showError(err, error); else dialog.close();
  });
  const dialog = sheet(existing ? existing.name : `Agregar ${data.noun}`, [
    err,
    h('label', { className: 'field' }, h('span', {}, 'Nombre'), name),
    h('label', { className: 'field' }, h('span', {}, 'Precio en dólares'), price, h('small', {}, 'Vacío, la web dice «Consultar» y abre tu WhatsApp.')),
    photo,
    h('label', { className: 'field' }, h('span', {}, 'Descripción'), description),
    h('label', { className: 'field' }, h('span', {}, 'Categoría'), category),
    newField,
    h('label', { className: 'switch' }, featured, h('span', {}, `Destacar al inicio del menú (hasta ${data.limits.featured})`)),
    data.pages && h('section', { className: 'part' },
      h('div', {}, h('h3', {}, data.food ? 'La página del plato' : 'La página del servicio'), h('p', { className: 'soft small' }, 'Es lo que se abre cuando tocan la foto. Lo que dejes vacío no sale.')),
      linesField(data.food ? 'La historia del plato' : 'En qué consiste', story, 'De dónde viene y qué lo hace especial. Cada línea es un párrafo.'),
      linesField(data.food ? 'Cómo se prepara' : 'Paso a paso', steps, 'Un paso por línea.'),
      linesField(data.food ? 'Lo que lleva' : 'Qué incluye', has, data.food ? 'Un ingrediente por línea.' : 'Una cosa por línea.'),
      (!data.food || item.details.excludes.length > 0) && linesField('Qué no incluye', hasNot, 'Una cosa por línea.')),
    data.models !== 'no' && h('section', { className: 'part' },
      h('div', { className: 'part__head' }, h('h3', {}, 'El plato en 3D'), data.models === 'si' && guideButton(guide3d)),
      data.models === 'si' ? model : planNote('modelo')),
  ], [remove, save]);
}

/* ---------- Hours and contact ---------- */

let draft: ContentLocation[] | undefined; // hours are saved together, so nobody sees half a week
const dirty = () => !!draft && JSON.stringify(draft) !== JSON.stringify(data.content.locations);
addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });

function hours() {
  const places = (draft ??= structuredClone(data.content.locations));
  const bar = h('div', { className: 'savebar', hidden: true });
  const touched = () => { bar.hidden = !dirty(); if (!bar.hidden && toast.matches(':popover-open')) toast.hidePopover(); };
  const save = h('button', { type: 'button', className: 'btn btn--slim' }, 'Guardar');
  const err = errorBox();
  save.onclick = busy(save, async () => {
    err.hidden = true;
    const sent = structuredClone(places);
    const error = await change((c) => void (c.locations = sent));
    if (error) return showError(err, error);
    draft = undefined;
    render();
  });
  bar.append(h('span', {}, 'Tienes cambios sin guardar'), save);
  touched();

  const week = (loc: ContentLocation) => {
    const box = h('div', {});
    const draw = () => {
      touched();
      if (!loc.week) {
        return box.replaceChildren(h('p', { className: 'soft' }, 'Tu web dice «Consulta por WhatsApp».'), h('button', { type: 'button', className: 'btn btn--line', style: 'margin-top:12px', onclick: () => { loc.week = DAY_NAMES.map((_, d) => (d < 6 ? [{ from: '09:00', to: '18:00' }] : [])); draw(); } }, 'Poner mi horario'));
      }
      const w: Week = loc.week;
      box.replaceChildren(...w.map((ranges, d) => {
        const open = h('input', { type: 'checkbox', checked: ranges.length > 0, 'aria-label': `${DAY_NAMES[d]}: abierto` });
        open.addEventListener('change', () => { w[d] = open.checked ? structuredClone(w.find((r, n) => n !== d && r.length) ?? [{ from: '09:00', to: '18:00' }]) : []; draw(); });
        const time = (r: { from: string; to: string }, k: 'from' | 'to', what: string) => {
          const input = h('input', { className: 'in num', type: 'time', value: r[k], 'aria-label': `${DAY_NAMES[d]}, ${what}` });
          input.addEventListener('input', () => { r[k] = input.value; touched(); });
          return input;
        };
        return h('div', { className: 'day' },
          h('span', { className: 'label' }, DAY_NAMES[d]),
          h('label', { className: 'switch' }, open, h('span', { className: 'small' }, ranges.length ? 'Abierto' : 'Cerrado')),
          ranges.length > 0 && h('div', { className: 'day__times' },
            ...(ranges.some(isAllDay) ? [h('p', { className: 'soft' }, 'Las 24 horas')] : ranges.map((r, n) => h('div', { className: 'day__range' }, time(r, 'from', 'abre'), h('span', {}, 'a'), time(r, 'to', 'cierra'),
              ranges.length > 1 ? h('button', { type: 'button', className: 'icon', 'aria-label': `Quitar este horario del ${DAY_NAMES[d]}`, onclick: () => { ranges.splice(n, 1); draw(); } }, icon('close')) : h('span', {})))),
            h('div', { className: 'bar', style: 'gap:0 14px' },
              ranges.length < 3 && !ranges.some(isAllDay) && h('button', { type: 'button', className: 'link', onclick: () => { ranges.push({ from: '', to: '' }); draw(); } }, 'Agregar otro turno'),
              ranges.some(isAllDay)
                ? h('button', { type: 'button', className: 'link', onclick: () => { w[d] = [{ from: '09:00', to: '18:00' }]; draw(); } }, 'Poner horas')
                : h('button', { type: 'button', className: 'link', onclick: () => { w[d] = [{ from: '00:00', to: '00:00' }]; draw(); } }, 'Las 24 horas'),
              d === w.findIndex((r) => r.length) && h('button', { type: 'button', className: 'link', onclick: () => { w.forEach((r, n) => { if (r.length) w[n] = structuredClone(ranges); }); draw(); } }, 'Copiar a los días abiertos'))));
      }));
    };
    draw();
    return box;
  };

  const phone = (loc: ContentLocation, k: 'phone' | 'whatsapp', label: string, hint?: string) => {
    const now = loc[k] ?? '';
    const input = h('input', { className: 'in num', type: 'tel', inputMode: 'tel', autocomplete: 'off', value: now.startsWith('+593') ? showPhone(now) : now, placeholder: k === 'whatsapp' ? 'El mismo del teléfono' : '' });
    input.addEventListener('input', () => {
      // Back to the saved number, however it is spaced, is not a change.
      const saved = data.content.locations[places.indexOf(loc)]?.[k] ?? null;
      const typed = input.value.trim();
      const same = saved && typed.replace(/\D/g, '') === showPhone(saved).replace(/\D/g, '');
      Object.assign(loc, { [k]: same ? saved : typed || (k === 'whatsapp' ? null : '') });
      touched();
    });
    return h('label', { className: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
  };

  return [
    h('h2', {}, 'Horario y contacto'),
    err,
    ...places.map((loc, n) => h('section', { className: 'place' },
      h('div', {}, data.places[n].name && h('h3', {}, data.places[n].name), h('p', { className: 'soft small' }, data.places[n].address)),
      phone(loc, 'phone', 'Teléfono para llamadas'),
      phone(loc, 'whatsapp', 'WhatsApp', 'Aquí llegan los pedidos y consultas.'),
      week(loc))),
    bar,
  ];
}

/* ---------- Photos of the place ---------- */

function photos() {
  const c = data.content;
  const put = async (work: Promise<PhotoRef | undefined>, set: (c: Content, p: PhotoRef) => void) => {
    const p = await work;
    if (!p) return;
    const error = await change((x) => set(x, p));
    if (error) say(error, 'bad');
  };
  const cover: Framing = { target: homeTarget('.hero img') };
  const tile = (n: number): Framing => ({ aspect: 4 / 3, target: homeTarget(`#galeria .gallery .frame:nth-child(${Math.min(n, c.gallery.length - 1) + 1}) img`) });
  const actions = (p: PhotoRef | null, f: Framing, set: (c: Content, p: PhotoRef) => void, remove?: () => void) => h('div', { className: 'shot__do' },
    h('button', { type: 'button', className: 'link', onclick: () => void put(newPhoto(f), set) }, p ? 'Cambiar' : 'Subir foto'),
    p && 'media' in p && h('button', { type: 'button', className: 'link', onclick: () => void put(reframe(p, f), set) }, 'Encuadrar'),
    remove && h('button', { type: 'button', className: 'link', onclick: remove }, 'Quitar'));
  const full = c.gallery.length >= data.limits.gallery;
  return [
    h('h2', {}, 'Portada'),
    h('div', { className: 'shot shot--cover' }, c.cover && h('img', { src: srcOf(c.cover), alt: 'Foto de portada actual' }), actions(c.cover, cover, (x, p) => void (x.cover = p))),
    h('div', {}, h('h2', {}, 'Galería'), h('p', { className: 'soft small' }, `Hasta ${data.limits.gallery} fotos del local, tu gente o tu trabajo.`)),
    h('div', { className: 'shots' },
      ...c.gallery.map((p, n) => h('div', { className: 'shot' }, h('img', { src: srcOf(p), alt: `Foto ${n + 1} de la galería`, loading: 'lazy' }), actions(p, tile(n), (x, q) => void (x.gallery[n] = q), async () => {
        const error = await change((x) => void x.gallery.splice(n, 1), 'Se quitó la foto');
        if (error) say(error, 'bad');
      }))),
      !full && h('button', { type: 'button', className: 'shot__add', onclick: () => void put(newPhoto(tile(c.gallery.length)), (x, p) => void x.gallery.push(p)) }, icon('plus'), 'Agregar foto')),
  ];
}

/* ---------- 360° tour ---------- */

const sceneSrc = (s: ContentScene) => ('pano' in s.photo ? `/media/${data.slug}/${panoFile(s.photo.pano)}` : data.scenes[Number(s.photo.seed.slice(1))]);
const poster = (src: string) => src.replace(/\.webp$/, '-poster.webp');
const PANO_SIDE = 5600; // a phone cannot draw a bigger canvas

async function newPano(): Promise<ContentScene['photo'] | undefined> {
  const file = await pick();
  if (!file) return undefined;
  const size = await createImageBitmap(file).then((b) => b.width / b.height, () => undefined);
  if (size && !panoView(size)) { say('Esa foto no es panorámica. Mira la guía: se hace con el modo Panorama de tu cámara.', 'bad'); return undefined; }
  const saved = await newFile('recorrido', await lighten(file, PANO_SIDE));
  return saved && { pano: saved.id, aspect: saved.width / saved.height };
}

function editScene(existing?: ContentScene, photo?: ContentScene['photo']) {
  const scene: ContentScene = existing ? structuredClone(existing) : { id: newId('r').slice(0, 20), name: '', section: '', photo: photo!, yaw: 0 };
  const err = errorBox();
  const name = h('input', { className: 'in', value: scene.name, maxLength: data.limits.scene, placeholder: data.food ? 'Terraza' : 'Recepción', autocomplete: 'off' });
  const section = h('input', { className: 'in', value: scene.section, maxLength: data.limits.scene, placeholder: 'Segundo piso', autocomplete: 'off' });
  const stage = h('div', { className: 'stage stage--wide' });
  let viewer: Viewer | undefined;
  const draw = () => {
    viewer?.destroy();
    viewer = undefined;
    const word = h('p', {}, 'Cargando la foto…');
    const host = h('div', { className: 'stage__pano' });
    stage.replaceChildren(word);
    void loadPannellum().then(() => {
      if (!stage.isConnected) return;
      stage.replaceChildren(host);
      const shape = 'pano' in scene.photo ? panoView(scene.photo.aspect) : {};
      const v = window.pannellum!.viewer(host, { ...panorama({ src: sceneSrc(scene), yaw: scene.yaw, ...shape }), autoLoad: true, showZoomCtrl: false, showFullscreenCtrl: false, compass: false });
      v.on('load', () => (viewer = v));
    }, () => { word.textContent = 'No se pudo cargar la vista. Revisa tu internet.'; });
  };
  const other = h('button', { type: 'button', className: 'link' }, 'Cambiar foto');
  other.onclick = busy(other, async () => { const p = await newPano(); if (p) { Object.assign(scene, { photo: p, yaw: 0 }); draw(); } });

  const save = h('button', { type: 'button', className: 'btn' }, existing ? 'Guardar' : 'Agregar al recorrido');
  save.onclick = busy(save, async () => {
    err.hidden = true;
    if (!name.value.trim()) { name.focus(); return showError(err, 'Ponle nombre al lugar, por ejemplo «Terraza».'); }
    Object.assign(scene, { name: name.value, section: section.value, yaw: viewer ? Math.round(viewer.getYaw()) : scene.yaw });
    const error = await change((c) => {
      const at = c.tour.findIndex((s) => s.id === scene.id);
      if (at >= 0) c.tour[at] = scene;
      // The first real place takes the example ones away: nobody wants someone else's local in their tour.
      else c.tour = [...c.tour.filter((s) => 'pano' in s.photo), scene];
    });
    if (error) showError(err, error); else dialog.close();
  });
  const remove = existing && h('button', { type: 'button', className: 'btn btn--bad' }, 'Eliminar');
  if (remove) remove.onclick = busy(remove, async () => {
    const error = await change((c) => void (c.tour = c.tour.filter((s) => s.id !== scene.id)), `Se quitó ${existing.name} del recorrido`);
    if (error) showError(err, error); else dialog.close();
  });
  const dialog = sheet(existing ? existing.name : 'Agregar lugar', [
    err,
    h('div', { className: 'stack' }, stage, h('p', { className: 'soft small' }, 'Gira la foto con el dedo. El recorrido empieza en la vista que dejes aquí.'), h('div', {}, other)),
    h('label', { className: 'field' }, h('span', {}, 'Nombre del lugar'), name),
    h('label', { className: 'field' }, h('span', {}, '¿Qué parte del local es?'), section, h('small', {}, 'Opcional. Sale debajo del nombre, por ejemplo «Segundo piso» o «Zona familiar».')),
  ], [remove, save]);
  dialog.addEventListener('close', () => viewer?.destroy());
  draw();
}

function tour() {
  const list = data.content.tour;
  const head = h('div', { className: 'part__head' }, h('div', {}, h('h2', {}, 'Recorrido 360°'), h('p', { className: 'soft small' }, 'Tus clientes caminan por el local desde el celular.')), data.tour === 'si' && guideButton(guide360));
  if (data.tour !== 'si') return [head, planNote('recorrido')];
  const add = h('button', { type: 'button', className: 'btn' }, icon('plus'), 'Agregar lugar');
  add.onclick = busy(add, async () => { const p = await newPano(); if (p) editScene(undefined, p); });
  const move = async (n: number, by: number) => {
    const error = await change((c) => { const [s] = c.tour.splice(n, 1); c.tour.splice(n + by, 0, s); }, 'Se cambió el orden del recorrido');
    if (error) say(error, 'bad');
  };
  const arrow = (n: number, by: number, s: ContentScene) => h('button', { type: 'button', className: 'icon', disabled: n + by < 0 || n + by >= list.length, 'aria-label': `${by < 0 ? 'Subir' : 'Bajar'} ${s.name}`, onclick: () => void move(n, by) }, h('span', { className: by < 0 ? 'up' : 'down' }, icon('back')));
  return [
    head,
    list.some((s) => 'seed' in s.photo) && h('p', { className: 'note' }, data.live ? 'Estos lugares son de ejemplo y tus clientes no los ven. Desaparecen cuando subes el primero tuyo.' : 'Estos lugares son de ejemplo. Desaparecen cuando subes el primero tuyo.'),
    list.length
      ? h('ul', { className: 'group' }, ...list.map((s, n) => h('li', { className: 'scene' },
        h('span', { className: 'scene__open' }, h('button', { type: 'button', 'data-item': s.id, onclick: () => editScene(s) }, h('img', { src: poster(sceneSrc(s)), alt: '', loading: 'lazy' }), h('span', {}, h('span', { className: 'item__name' }, s.name), h('span', { className: 'soft small' }, s.section || 'Sin sección')))),
        list.length > 1 && h('span', { className: 'scene__do' }, arrow(n, -1, s), arrow(n, 1, s)))))
      : h('p', { className: 'empty' }, 'Tu recorrido está vacío y no sale en tu web. Agrega el primer lugar.'),
    list.length < data.limits.scenes && h('div', {}, add),
  ];
}

/* ---------- History ---------- */

const when = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function changes() {
  const list = data.history;
  return [
    h('div', {}, h('h2', {}, 'Historial'), h('p', { className: 'soft small' }, 'Cada cambio queda guardado. Puedes volver a cualquier versión.')),
    list.length
      ? h('ol', { className: 'group log' }, ...list.map((r, n) => {
        const back = h('button', { type: 'button', className: 'link' }, 'Volver a esta versión');
        back.onclick = busy(back, () => restore(r.id));
        return h('li', {}, h('span', { className: 'log__what' }, r.summary), h('span', { className: 'soft small' }, `${when.format(r.at)} · ${r.author}`), n === 0 ? h('span', { className: 'small' }, 'Es la que se ve ahora') : h('div', {}, back));
      }))
      : h('p', { className: 'empty' }, 'Todavía no hay cambios. Cuando edites algo, aquí vas a poder deshacerlo.'),
  ];
}

/* ---------- Frame ---------- */

const panes: Record<string, () => (Node | string | false | null | undefined)[]> = { productos: products, horario: hours, fotos: photos, recorrido: tour, historial: changes };
function render() {
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.item;
  pane.replaceChildren(...panes[tab]().filter((n): n is Node | string => !!n));
  if (focused) pane.querySelector<HTMLElement>(`[data-item="${focused}"]`)?.focus({ preventScroll: true });
}
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-tab]')];
function open(id: string) {
  tab = tabs.some((t) => t.dataset.tab === id) ? id : 'productos';
  tabs.forEach((t) => { const on = t.dataset.tab === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  pane.setAttribute('aria-labelledby', `tab-${tab}`);
  history.replaceState(null, '', `#${tab}`);
  render();
  scrollTo(0, 0);
}
tabs.forEach((t, n) => {
  t.addEventListener('click', () => open(t.dataset.tab!));
  t.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(n + step + tabs.length) % tabs.length];
    next.focus();
    open(next.dataset.tab!);
  });
});
document.querySelector('[data-exit]')!.addEventListener('click', async () => {
  const r = await send('/api/panel/salir/', {});
  if (r.ok) location.href = r.data.path; else say(r.data.error, 'bad');
});
addEventListener('hashchange', () => open(location.hash.slice(1)));
open(location.hash.slice(1));
