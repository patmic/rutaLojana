/**
 * What an owner can change, and nothing else: catalog with the page of each item and its 3D, hours, phones,
 * photos and the 360° tour. The tenant file keeps the design and every other text; this is laid over it. Everything here is pure, with no database.
 */
import type { Item, Location, Photo, Tenant } from '../../lib/schema';
import { itemSlug } from '../../lib/slug.ts';
import { isMobile, parsePhone, showPhone } from '../../lib/phone.ts';
import { DAY_NAMES, weekFrom, weekOpeningHours, weekRows, type Week } from '../../lib/week.ts';

/** Fractions (0 to 1) of the original photo. */
export interface Crop { x: number; y: number; w: number; h: number }
/** A photo the page came with, or one the owner uploaded and how they framed it. */
export type PhotoRef = { seed: string } | { media: string; crop: Crop };
/** The page of an item: what it is, how it is made, what it has. */
export interface Details { story: string[]; steps: string[]; includes: string[]; excludes: string[] }
/** The 3D model an item came with, or one the owner uploaded. */
export type ModelRef = { seed: string } | { model: string };
/** The 360° photo a place came with, or an uploaded one with its shape (width / height). */
export type PanoRef = { seed: string } | { pano: string; aspect: number };
export interface ContentScene { id: string; name: string; section: string; photo: PanoRef; yaw: number }
export interface ContentItem { id: string; name: string; description: string; price: number | null; available: boolean; featured: boolean; photo: PhotoRef | null; details: Details; model: ModelRef | null }
export interface ContentCategory { id: string; name: string; items: ContentItem[] }
export interface ContentLocation { phone: string; whatsapp: string | null; week: Week | null }
export interface Content { showPrices: boolean; categories: ContentCategory[]; locations: ContentLocation[]; cover: PhotoRef | null; gallery: PhotoRef[]; tour: ContentScene[] }

/** Size of each uploaded photo of the business, by id. */
export type Media = Map<string, { width: number; height: number }>;
/** The 3D models and 360° photos of the business, by id. */
export type Files = Map<string, { kind: 'modelo' | 'recorrido'; width: number; height: number }>;
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string; at?: string };

export const LIMITS = { categories: 20, items: 150, featured: 3, gallery: 5, name: 80, description: 300, minCrop: 400, paragraphs: 6, paragraph: 700, steps: 12, step: 220, includes: 30, include: 90, scenes: 12, scene: 40 };

/**
 * How much of the turn a 360° photo covers. 2:1 is the whole sphere. Anything longer is the panorama mode of
 * a phone, about 60° high; its width follows from its shape. undefined when it is neither.
 */
export function panoView(aspect: number): { haov?: number; vaov?: number } | undefined {
  if (aspect >= 1.95 && aspect <= 2.05) return {};
  if (aspect >= 2.5 && aspect <= 12) return { haov: Math.min(360, Math.round(aspect * 66)), vaov: 60 };
  return undefined;
}
export const modelFile = (id: string) => `m-${id}.glb`;
export const panoFile = (id: string) => `p-${id}.webp`;

const seedItems = (t: Tenant) => new Map(t.catalog.categories.flatMap((c) => c.items.map((i) => [itemSlug(i.name), i] as const)));

/** Photos that came with the page, by the name a PhotoRef uses for them. */
export function seedPhotos(t: Tenant): Map<string, Photo> {
  const out = new Map<string, Photo>();
  for (const [id, i] of seedItems(t)) if (i.photo) out.set(`item:${id}`, i.photo);
  if (t.photos.hero) out.set('cover', t.photos.hero);
  t.photos.gallery.forEach((p, n) => out.set(`gallery:${n}`, p));
  return out;
}

const detailsOf = (i: Item | undefined): Details => ({ story: i?.details?.story ?? [], steps: i?.details?.steps ?? [], includes: i?.details?.includes ?? [], excludes: i?.details?.excludes ?? [] });
const modelOf = (i: Item | undefined): ModelRef | null => (i?.model3d ? { seed: itemSlug(i.name) } : null);
const tourOf = (t: Tenant): ContentScene[] => (t.tour?.scenes ?? []).map((s, n) => ({ id: `s${n}`, name: s.name, section: s.section ?? '', photo: { seed: `s${n}` }, yaw: s.yaw }));

/** A version saved before item pages, 3D and tour could be edited says nothing about them: they stay as delivered. */
export function complete(c: Content, seed: Tenant): Content {
  const originals = seedItems(seed);
  return {
    ...c,
    categories: c.categories.map((k) => ({ ...k, items: k.items.map((i) => ({ ...i, details: i.details ?? detailsOf(originals.get(i.id)), model: i.model === undefined ? modelOf(originals.get(i.id)) : i.model })) })),
    tour: c.tour ?? tourOf(seed),
  };
}

/** The page as it was delivered, in the shape the panel edits. */
export function contentOf(t: Tenant): Content {
  return {
    showPrices: t.catalog.showPrices,
    categories: t.catalog.categories.map((c, n) => ({
      id: `c${n}`,
      name: c.name,
      items: c.items.map((i) => ({
        id: itemSlug(i.name), name: i.name, description: i.description ?? '', price: i.price ?? null,
        available: i.available, featured: i.featured, photo: i.photo ? { seed: `item:${itemSlug(i.name)}` } : null,
        details: detailsOf(i), model: modelOf(i),
      })),
    })),
    locations: t.locations.map((l) => ({ phone: l.phone, whatsapp: l.whatsapp ?? null, week: weekFrom(l.openingHours) ?? null })),
    cover: t.photos.hero ? { seed: 'cover' } : null,
    gallery: t.photos.gallery.map((_, n) => ({ seed: `gallery:${n}` })),
    tour: tourOf(t),
  };
}

/** File name of a framed photo: the framing is in the name, so each framing is its own file for ever. */
export const cropFile = (id: string, c: Crop) => `${id}-${[c.x, c.y, c.w, c.h].map((n) => Math.round(n * 10_000)).join('-')}`;

function resolve(ref: PhotoRef | null, alt: string, slug: string, seeds: Map<string, Photo>): Photo | undefined {
  if (!ref) return undefined;
  if ('seed' in ref) return seeds.get(ref.seed);
  return { src: `/media/${slug}/${cropFile(ref.media, ref.crop)}.webp`, alt, focus: '50% 50%' };
}

function applyLocation(seed: Location, c: ContentLocation | undefined): Location {
  if (!c) return seed;
  const out = { ...seed };
  if (c.phone !== seed.phone) Object.assign(out, { phone: c.phone, phoneDisplay: showPhone(c.phone) });
  out.whatsapp = c.whatsapp ?? undefined;
  if (c.phone !== seed.phone || c.whatsapp !== (seed.whatsapp ?? null)) out.whatsappConfirmed = !!c.whatsapp || isMobile(c.phone);
  // Untouched hours keep the wording of the file; only an edited week is written again.
  if (c.week && JSON.stringify(c.week) !== JSON.stringify(weekFrom(seed.openingHours))) {
    out.hours = weekRows(c.week);
    out.openingHours = weekOpeningHours(c.week);
  }
  return out;
}

/** Places without a photo of the file or of the owner are left out; with none left there is no tour. */
function applyTour(t: Tenant, scenes: ContentScene[]): Tenant['tour'] {
  if (!t.tour) return undefined;
  const out = scenes.flatMap((s) => {
    const p = s.photo;
    const said = { name: s.name, section: s.section || undefined, yaw: s.yaw };
    if ('pano' in p) return [{ ...said, src: `/media/${t.slug}/${panoFile(p.pano)}`, ...panoView(p.aspect) }];
    const seed = t.tour!.scenes[Number(p.seed.slice(1))];
    return seed ? [{ ...seed, ...said }] : [];
  });
  return out.length ? { ...t.tour, scenes: out } : undefined;
}

/** The tenant file with the owner's changes laid over it. */
export function applyContent(t: Tenant, c: Content): Tenant {
  const seeds = seedPhotos(t);
  const originals = seedItems(t);
  const place = `Foto de ${t.name}`;
  return {
    ...t,
    locations: t.locations.map((l, n) => applyLocation(l, c.locations[n])),
    catalog: {
      ...t.catalog,
      showPrices: c.showPrices,
      categories: c.categories.map((cat) => ({
        name: cat.name,
        note: /^c\d+$/.test(cat.id) ? t.catalog.categories[Number(cat.id.slice(1))]?.note : undefined, // ids of the file: c0, c1...
        items: cat.items.map((i) => ({
          tags: [], options: [],
          ...originals.get(i.id), // options and tags stay with the item, whatever it is called now
          name: i.name,
          description: i.description || undefined,
          price: i.price ?? undefined,
          available: i.available,
          featured: i.featured,
          photo: resolve(i.photo, i.name, t.slug, seeds),
          details: Object.values(i.details).some((x) => x.length) ? i.details : undefined,
          model3d: !i.model ? undefined : 'model' in i.model ? `/media/${t.slug}/${modelFile(i.model.model)}` : originals.get(i.model.seed)?.model3d,
        })),
      })),
    },
    photos: {
      hero: resolve(c.cover, place, t.slug, seeds),
      gallery: c.gallery.map((p) => resolve(p, place, t.slug, seeds)).filter((p): p is Photo => !!p),
    },
    tour: applyTour(t, c.tour),
  };
}

/** Every uploaded photo a page uses, with its framing. */
export const framed = (c: Content) =>
  [c.cover, ...c.gallery, ...c.categories.flatMap((x) => x.items.map((i) => i.photo))].filter((p): p is { media: string; crop: Crop } => !!p && 'media' in p);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// Control characters and line breaks have no place in a dish name.
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : '');

class Problem extends Error {
  at?: string;
  constructor(message: string, at?: string) { super(message); this.at = at; }
}

function checkPhoto(v: unknown, what: string, seeds: Map<string, Photo>, media: Media, at: string): PhotoRef {
  if (isRecord(v) && typeof v.seed === 'string' && seeds.has(v.seed)) return { seed: v.seed };
  const size = isRecord(v) && typeof v.media === 'string' ? media.get(v.media) : undefined;
  const c = isRecord(v) && isRecord(v.crop) ? v.crop : undefined;
  if (!size || !c) throw new Problem(`No encontramos la foto de ${what}. Súbela otra vez.`, at);
  const n = [c.x, c.y, c.w, c.h].map((x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10_000) / 10_000 : NaN));
  const [x, y, w, h] = n;
  if (n.some(Number.isNaN) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.0002 || y + h > 1.0002 || (w * size.width) / (h * size.height) > 8) throw new Problem(`El recorte de la foto de ${what} no es válido. Vuelve a encuadrarla.`, at);
  // One pixel of tolerance for rounding.
  if (w * size.width < LIMITS.minCrop - 1) throw new Problem(`La foto de ${what} queda borrosa con tanto acercamiento. Aléjala un poco.`, at);
  return { media: (v as { media: string }).media, crop: { x, y, w, h } };
}

/** Paragraphs, steps or ingredients: one text per line of the form. */
function checkLines(v: unknown, what: string, max: number, long: number, at: string): string[] {
  const lines = Array.isArray(v) ? v.map(text).filter(Boolean) : [];
  if (lines.length > max) throw new Problem(`${what}: puedes poner hasta ${max} líneas.`, at);
  const over = lines.find((l) => l.length > long);
  if (over) throw new Problem(`${what}: «${over.slice(0, 30)}…» es muy largo. Puede tener hasta ${long} letras.`, at);
  return lines;
}

function checkTour(v: unknown, seed: Tenant, files: Files): ContentScene[] {
  if (v === undefined) return tourOf(seed); // a panel left open since before the tour could be edited
  if (!Array.isArray(v)) throw new Problem('No se pudieron leer los cambios.');
  if (v.length > LIMITS.scenes) throw new Problem(`El recorrido puede tener hasta ${LIMITS.scenes} lugares.`, 'recorrido');
  const ids = new Set<string>();
  const names = new Set<string>();
  return v.map((s): ContentScene => {
    if (!isRecord(s) || typeof s.id !== 'string' || !/^[a-z0-9]{1,24}$/.test(s.id) || ids.has(s.id)) throw new Problem('No se pudieron leer los cambios.');
    ids.add(s.id);
    const name = text(s.name);
    const section = text(s.section);
    if (!name) throw new Problem('Ponle nombre al lugar, por ejemplo «Terraza».', 'recorrido');
    if (name.length > LIMITS.scene || section.length > LIMITS.scene) throw new Problem(`El nombre y la sección pueden tener hasta ${LIMITS.scene} letras.`, 'recorrido');
    const key = `${itemSlug(section)}/${itemSlug(name)}`;
    if (names.has(key)) throw new Problem(`Ya hay otro lugar llamado «${name}». Cambia uno de los nombres.`, 'recorrido');
    names.add(key);
    const yaw = typeof s.yaw === 'number' && Number.isFinite(s.yaw) ? Math.round(Math.max(-180, Math.min(180, s.yaw))) : 0;
    const p = isRecord(s.photo) ? s.photo : {};
    if (typeof p.seed === 'string' && /^s\d+$/.test(p.seed) && seed.tour?.scenes[Number(p.seed.slice(1))]) return { id: s.id, name, section, photo: { seed: p.seed }, yaw };
    const file = typeof p.pano === 'string' ? files.get(p.pano) : undefined;
    if (file?.kind !== 'recorrido') throw new Problem(`No encontramos la foto 360° de «${name}». Súbela otra vez.`, 'recorrido');
    return { id: s.id, name, section, photo: { pano: p.pano as string, aspect: Math.round((file.width / file.height) * 1000) / 1000 }, yaw };
  });
}

function checkWeek(v: unknown, at: string): Week | null {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v) || v.length !== 7) throw new Problem('El horario no está completo.', at);
  return v.map((ranges, d) => {
    if (!Array.isArray(ranges) || ranges.length > 3) throw new Problem(`Revisa el horario del ${DAY_NAMES[d]}.`, at);
    const day = ranges.map((r) => {
      const time = (x: unknown) => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
      if (!isRecord(r) || !time(r.from) || !time(r.to)) throw new Problem(`Falta una hora el ${DAY_NAMES[d]}.`, at);
      if (r.from === r.to && r.from !== '00:00') throw new Problem(`El ${DAY_NAMES[d]} abre y cierra a la misma hora.`, at);
      return { from: r.from as string, to: r.to as string };
    }).sort((a, b) => a.from.localeCompare(b.from));
    // Only the last stretch of a day may go past midnight; the others end before the next one starts.
    if (day.some((r, i) => i + 1 < day.length && (r.to <= r.from || r.to > day[i + 1].from))) throw new Problem(`El ${DAY_NAMES[d]} se cruzan los horarios.`, at);
    return day;
  });
}

/**
 * Turns whatever the browser sent into valid content, or says in plain words what to fix. `at` names the
 * part to open. Anything that is not on the list of editable fields is dropped.
 */
export function checkContent(input: unknown, seed: Tenant, media: Media, files: Files = new Map()): Checked<Content> {
  try {
    if (!isRecord(input) || !Array.isArray(input.categories) || !Array.isArray(input.locations) || !Array.isArray(input.gallery)) throw new Problem('No se pudieron leer los cambios.');
    const seeds = seedPhotos(seed);
    const originals = seedItems(seed);
    const names = new Set<string>();
    const ids = new Set<string>();
    let featured = 0;
    if (!input.categories.length) throw new Problem('Deja al menos una categoría.');
    if (input.categories.length > LIMITS.categories) throw new Problem(`Puedes tener hasta ${LIMITS.categories} categorías.`);

    const categories = input.categories.map((c, n): ContentCategory => {
      const name = text(isRecord(c) ? c.name : '');
      const id = isRecord(c) && typeof c.id === 'string' && /^[a-z0-9]{1,24}$/.test(c.id) ? c.id : `n${n}`;
      const at = `cat:${id}`;
      if (!name) throw new Problem('Ponle nombre a la categoría.', at);
      if (name.length > LIMITS.name) throw new Problem(`El nombre «${name.slice(0, 30)}…» es muy largo.`, at);
      if (ids.has(at)) throw new Problem('Hay una categoría repetida.', at);
      ids.add(at);
      const items = (c as { items?: unknown }).items;
      if (!Array.isArray(items) || !items.length) throw new Problem(`«${name}» está vacía. Agrega algo o elimina la categoría.`, at);
      return {
        id,
        name,
        items: items.map((i): ContentItem => {
          if (!isRecord(i) || typeof i.id !== 'string' || !/^[a-z0-9-]{1,120}$/.test(i.id) || ids.has(i.id)) throw new Problem('No se pudieron leer los cambios.');
          ids.add(i.id);
          if (ids.size > LIMITS.items + LIMITS.categories) throw new Problem(`Puedes tener hasta ${LIMITS.items} productos.`);
          const at = `item:${i.id}`;
          const name = text(i.name);
          const slug = itemSlug(name);
          if (!slug) throw new Problem('Falta el nombre.', at);
          if (name.length > LIMITS.name) throw new Problem(`El nombre puede tener hasta ${LIMITS.name} letras.`, at);
          if (names.has(slug)) throw new Problem(`Ya hay otro «${name}». Cambia uno de los nombres.`, at);
          names.add(slug);
          const description = text(i.description);
          if (description.length > LIMITS.description) throw new Problem(`La descripción de «${name}» puede tener hasta ${LIMITS.description} letras.`, at);
          const price = i.price === null || i.price === undefined ? null : typeof i.price === 'number' ? Math.round(i.price * 100) / 100 : NaN;
          if (price !== null && !(price > 0 && price < 100_000)) throw new Problem(`El precio de «${name}» no es válido. Escribe un número mayor a 0 o déjalo vacío.`, at);
          if (i.featured === true) featured++;
          const d = isRecord(i.details) ? i.details : undefined;
          const details: Details = d ? {
            story: checkLines(d.story, `Historia de «${name}»`, LIMITS.paragraphs, LIMITS.paragraph, at),
            steps: checkLines(d.steps, `Pasos de «${name}»`, LIMITS.steps, LIMITS.step, at),
            includes: checkLines(d.includes, `Lo que lleva «${name}»`, LIMITS.includes, LIMITS.include, at),
            excludes: checkLines(d.excludes, `Lo que no incluye «${name}»`, LIMITS.includes, LIMITS.include, at),
          } : detailsOf(originals.get(i.id));
          const m = i.model === undefined ? modelOf(originals.get(i.id)) : i.model;
          let model: ModelRef | null = null;
          if (isRecord(m) && typeof m.seed === 'string' && originals.get(m.seed)?.model3d) model = { seed: m.seed };
          else if (isRecord(m) && typeof m.model === 'string' && files.get(m.model)?.kind === 'modelo') model = { model: m.model };
          else if (m) throw new Problem(`No encontramos el modelo 3D de «${name}». Súbelo otra vez.`, at);
          return { id: i.id, name, description, price, available: i.available !== false, featured: i.featured === true, photo: i.photo ? checkPhoto(i.photo, `«${name}»`, seeds, media, at) : null, details, model };
        }),
      };
    });
    if (featured > LIMITS.featured) throw new Problem(`Puedes destacar hasta ${LIMITS.featured}. Quita uno para destacar otro.`);

    // Branches belong to the design: they can be changed, not added or removed.
    if (input.locations.length !== seed.locations.length) throw new Problem('No se pudieron leer los cambios.');
    const locations = input.locations.map((l, n): ContentLocation => {
      const at = `loc:${n}`;
      const where = seed.locations.length > 1 ? ` de ${seed.locations[n].name ?? `Local ${n + 1}`}` : '';
      const phone = parsePhone(text(isRecord(l) ? l.phone : ''));
      if (!phone) throw new Problem(`Revisa el teléfono${where}: escribe el número completo, por ejemplo 099 123 4567 o 07 257 1234.`, at);
      const typed = text((l as Record<string, unknown>).whatsapp);
      const whatsapp = typed ? parsePhone(typed) : null;
      if (whatsapp === undefined) throw new Problem(`Revisa el WhatsApp${where}: escribe el número completo, por ejemplo 099 123 4567.`, at);
      return { phone, whatsapp, week: checkWeek((l as Record<string, unknown>).week, at) };
    });

    if (input.gallery.length > LIMITS.gallery) throw new Problem(`La galería muestra hasta ${LIMITS.gallery} fotos.`, 'fotos');
    return {
      ok: true,
      value: {
        showPrices: input.showPrices !== false,
        categories,
        locations,
        cover: input.cover ? checkPhoto(input.cover, 'la portada', seeds, media, 'fotos') : null,
        gallery: input.gallery.map((p) => checkPhoto(p, 'la galería', seeds, media, 'fotos')),
        tour: checkTour(input.tour, seed, files),
      },
    };
  } catch (e) {
    if (e instanceof Problem) return { ok: false, error: e.message, at: e.at };
    throw e;
  }
}

const money = (n: number | null) => (n === null ? 'Consultar' : `$${n.toFixed(2)}`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What changed, in the owner's words, for the history. '' when nothing did. */
export function describeChange(before: Content, after: Content, places: string[] = []): string {
  const out: string[] = [];
  const flat = (c: Content) => new Map(c.categories.flatMap((cat) => cat.items.map((i) => [i.id, { ...i, cat: cat.id }] as const)));
  const old = flat(before);
  const now = flat(after);
  for (const [id, i] of now) {
    const was = old.get(id);
    if (!was) { out.push(`Se agregó ${i.name}`); continue; }
    if (was.name !== i.name) out.push(`${was.name} ahora se llama ${i.name}`);
    if (was.price !== i.price) out.push(`Precio de ${i.name}: ${money(was.price)} → ${money(i.price)}`);
    if (was.available !== i.available) out.push(`${i.name}: ${i.available ? 'disponible' : 'agotado'}`);
    if (was.featured !== i.featured) out.push(`${i.name}: ${i.featured ? 'destacado' : 'ya no está destacado'}`);
    if (was.description !== i.description) out.push(`Descripción de ${i.name}`);
    if (!same(was.photo, i.photo)) out.push(`Foto de ${i.name}`);
    if (!same(was.details.story, i.details.story)) out.push(`Historia de ${i.name}`);
    if (!same(was.details.steps, i.details.steps)) out.push(`Preparación de ${i.name}`);
    if (!same([was.details.includes, was.details.excludes], [i.details.includes, i.details.excludes])) out.push(`Lo que lleva ${i.name}`);
    if (!same(was.model, i.model)) out.push(i.model ? `Modelo 3D de ${i.name}` : `Se quitó el 3D de ${i.name}`);
    if (was.cat !== i.cat) out.push(`${i.name} cambió de categoría`);
  }
  for (const [id, i] of old) if (!now.has(id)) out.push(`Se eliminó ${i.name}`);
  if (!same(before.categories.map((c) => [c.id, c.name]), after.categories.map((c) => [c.id, c.name]))) out.push('Categorías');
  after.locations.forEach((l, n) => {
    const was = before.locations[n];
    const where = places.length > 1 ? ` de ${places[n]}` : '';
    if (!was || !same(was.week, l.week)) out.push(`Horario${where}`);
    if (was && was.phone !== l.phone) out.push(`Teléfono${where}`);
    if (was && was.whatsapp !== l.whatsapp) out.push(`WhatsApp${where}`);
  });
  if (!same(before.cover, after.cover)) out.push('Foto de portada');
  if (!same(before.gallery, after.gallery)) out.push('Fotos de la galería');
  if (!same(before.tour, after.tour)) out.push('Recorrido 360°');
  if (before.showPrices !== after.showPrices) out.push(after.showPrices ? 'Se muestran los precios' : 'Se ocultaron los precios');
  if (!out.length && !same(before, after)) out.push('Orden de los productos');
  return out.length > 4 ? `${out.slice(0, 3).join(' · ')} y ${out.length - 3} cambios más` : out.join(' · ');
}
