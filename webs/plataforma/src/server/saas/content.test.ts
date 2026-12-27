import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { TenantSchema, type Tenant } from '../../lib/schema.ts';
import { applyContent, checkContent, complete, contentOf, describeChange, panoView, type Content, type Files, type Media } from './content.ts';

const dir = new URL('../../data/tenants/', import.meta.url);
const all = readdirSync(dir).map((f) => TenantSchema.parse(JSON.parse(readFileSync(new URL(f, dir), 'utf8'))));
const tamal = all.find((t) => t.slug === 'tamal-lojano')!;
const none: Media = new Map();
const copy = <T>(v: T): T => structuredClone(v);
const valid = (c: unknown, t: Tenant = tamal, m = none): Content => { const r = checkContent(c, t, m); assert.ok(r.ok, r.ok ? '' : r.error); return r.value; };
const problem = (c: unknown, m = none) => { const r = checkContent(c, tamal, m); assert.ok(!r.ok); return r; };
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

test('an untouched business renders exactly as its file, and its content is valid', () => {
  for (const t of all) {
    const c = valid(plain(contentOf(t)), t);
    assert.deepEqual(plain(applyContent(t, c)), plain(t), t.slug);
    TenantSchema.parse(plain(applyContent(t, c)));
  }
});

test('an edit reaches the page and keeps the story of a renamed item', () => {
  const c = copy(contentOf(tamal));
  const item = c.categories[0].items[0];
  Object.assign(item, { name: 'Tamal grande', price: 2.5, available: false });
  c.locations[0].phone = '099 123 4567';
  c.locations[0].week = Array.from({ length: 7 }, () => [{ from: '07:00', to: '21:00' }]);
  const t = applyContent(tamal, valid(c));
  const shown = t.catalog.categories[0].items[0];
  assert.equal(shown.name, 'Tamal grande');
  assert.equal(shown.price, 2.5);
  assert.equal(shown.available, false);
  assert.deepEqual(shown.details, tamal.catalog.categories[0].items[0].details);
  assert.equal(t.locations[0].phoneDisplay, '099 123 4567');
  assert.deepEqual(t.locations[0].hours, [{ days: 'Todos los días', time: '7:00 – 21:00' }]);
  assert.deepEqual(t.locations[1], { ...tamal.locations[1], whatsapp: undefined });
});

test('only editable fields get through', () => {
  const c = plain(contentOf(tamal));
  Object.assign(c, { theme: 'arsenia', slug: 'otro' });
  Object.assign(c.categories[0].items[0], { model3d: 'https://malo.example/x.glb', tags: ['x'], options: [] });
  const v = plain(valid(c));
  assert.deepEqual(Object.keys(v).sort(), ['categories', 'cover', 'gallery', 'locations', 'showPrices', 'tour']);
  assert.deepEqual(Object.keys(v.categories[0].items[0]).sort(), ['available', 'description', 'details', 'featured', 'id', 'model', 'name', 'photo', 'price']);
});

test('mistakes are explained and point at their place', () => {
  const change = (f: (c: any) => void) => { const c = plain(contentOf(tamal)); f(c); return problem(c); };
  const id = contentOf(tamal).categories[0].items[0].id;
  for (const price of [0, -1, '5', 1e9]) assert.match(change((c) => (c.categories[0].items[0].price = price)).error, /precio .* no es válido/);
  assert.equal(change((c) => (c.categories[0].items[0].name = '  ')).at, `item:${id}`);
  assert.match(change((c) => (c.categories[0].items[1].name = c.categories[0].items[0].name.toUpperCase())).error, /Ya hay otro/);
  assert.match(change((c) => (c.categories[0].items = [])).error, /está vacía/);
  assert.match(change((c) => c.categories.flatMap((x: any) => x.items).slice(0, 4).forEach((i: any) => (i.featured = true))).error, /destacar hasta 3/);
  assert.equal(change((c) => (c.locations[1].phone = '123')).at, 'loc:1');
  assert.match(change((c) => (c.locations[0].week[2] = [{ from: '08:00', to: '13:00' }, { from: '12:00', to: '18:00' }])).error, /miércoles se cruzan/);
  assert.match(change((c) => c.locations.pop()).error, /No se pudieron leer/);
  for (const junk of [null, 5, [], { categories: 'x' }]) problem(junk);
});

test('a photo must belong to the business and stay sharp', () => {
  const m: Media = new Map([['a'.repeat(24), { width: 1000, height: 800 }]]);
  const withPhoto = (photo: unknown) => { const c = plain(contentOf(tamal)); c.categories[0].items[0].photo = photo; return c; };
  const crop = { x: 0.1, y: 0, w: 0.8, h: 0.75 };
  const t = applyContent(tamal, valid(withPhoto({ media: 'a'.repeat(24), crop }), tamal, m));
  assert.equal(t.catalog.categories[0].items[0].photo?.src, `/media/tamal-lojano/${'a'.repeat(24)}-1000-0-8000-7500.webp`);
  assert.match(problem(withPhoto({ media: 'b'.repeat(24), crop }), m).error, /No encontramos la foto/);
  assert.match(problem(withPhoto({ media: 'a'.repeat(24), crop: { ...crop, w: 0.2 } }), m).error, /borrosa/);
  assert.match(problem(withPhoto({ media: 'a'.repeat(24), crop: { x: 0, y: 0, w: 1, h: 0.0001 } }), m).error, /recorte/);
  assert.match(problem(withPhoto({ media: 'a'.repeat(24), crop: { ...crop, x: 0.5 } }), m).error, /recorte/);
});

test('the history says what changed', () => {
  const a = contentOf(tamal);
  const b = copy(a);
  assert.equal(describeChange(a, b), '');
  b.categories[0].items[0].price = 2;
  b.categories[0].items[1].available = false;
  assert.equal(describeChange(a, b), 'Precio de Tamal de pollo: Consultar → $2.00 · Tamal de cerdo: agotado');
});

const files: Files = new Map([
  ['a'.repeat(24), { kind: 'modelo', width: 0, height: 0 }],
  ['b'.repeat(24), { kind: 'recorrido', width: 5600, height: 2800 }],
  ['c'.repeat(24), { kind: 'recorrido', width: 5600, height: 1400 }],
]);
const check = (c: unknown) => checkContent(c, tamal, none, files);
const fails = (c: unknown, why: RegExp) => { const r = check(c); assert.ok(!r.ok && why.test(r.error), r.ok ? 'accepted' : r.error); };

test('the owner writes the page of an item and gives it a 3D model', () => {
  const c = copy(contentOf(tamal));
  const item = c.categories[0].items[0];
  item.details = { story: ['  Receta de la abuela. ', ''], steps: ['Se muele el maíz'], includes: ['Maíz', 'Pollo'], excludes: [] };
  item.model = { model: 'a'.repeat(24) };
  const r = check(c);
  assert.ok(r.ok);
  const shown = applyContent(tamal, r.value).catalog.categories[0].items[0];
  assert.deepEqual(shown.details, { story: ['Receta de la abuela.'], steps: ['Se muele el maíz'], includes: ['Maíz', 'Pollo'], excludes: [] });
  assert.equal(shown.model3d, `/media/tamal-lojano/m-${'a'.repeat(24)}.glb`);
  assert.equal(describeChange(contentOf(tamal), r.value), `Historia de ${item.name} · Preparación de ${item.name} · Lo que lleva ${item.name} · Modelo 3D de ${item.name}`);
  item.details = { story: [], steps: [], includes: [], excludes: [] };
  const empty = check(c);
  assert.ok(empty.ok && applyContent(tamal, empty.value).catalog.categories[0].items[0].details === undefined);
  item.details.steps = ['x'.repeat(221)];
  fails(c, /muy largo/);
  item.details.steps = Array(13).fill('x');
  fails(c, /hasta 12 líneas/);
  item.details.steps = [];
  for (const model of ['b', 'z']) { item.model = { model: model.repeat(24) }; fails(c, /No encontramos el modelo 3D/); }
});

test('a panel left open since before these fields existed does not erase them', () => {
  const c = plain(contentOf(tamal));
  delete c.tour;
  for (const i of c.categories.flatMap((x: any) => x.items)) { delete i.details; delete i.model; }
  assert.deepEqual(plain(valid(c)), plain(contentOf(tamal)));
  assert.deepEqual(plain(complete(c, tamal)), plain(contentOf(tamal)), 'nor does a version saved back then');
});

test('the owner builds the tour: name, part of the place, photo and first view', () => {
  const c = copy(contentOf(tamal));
  c.tour = [
    { id: 'r1', name: 'Terraza', section: 'Segundo piso', photo: { pano: 'b'.repeat(24), aspect: 99 }, yaw: 30.4 },
    { id: 'r2', name: 'Barra', section: '', photo: { pano: 'c'.repeat(24), aspect: 1 }, yaw: 500 },
  ];
  const r = check(c);
  assert.ok(r.ok);
  const scenes = plain(applyContent(tamal, r.value).tour!.scenes);
  assert.deepEqual(scenes[0], { name: 'Terraza', section: 'Segundo piso', yaw: 30, src: `/media/tamal-lojano/p-${'b'.repeat(24)}.webp` }, 'a full turn; its shape comes from the file, not the browser');
  assert.deepEqual([scenes[1].haov, scenes[1].vaov, scenes[1].yaw], [264, 60, 180]);
  c.tour[1].name = 'Terraza'; c.tour[1].section = 'Segundo piso';
  fails(c, /Ya hay otro lugar/);
  c.tour[1].name = ' ';
  fails(c, /Ponle nombre/);
  c.tour[1] = { ...c.tour[1], name: 'Barra', photo: { pano: 'a'.repeat(24), aspect: 2 } };
  fails(c, /No encontramos la foto 360/);
  c.tour = [];
  const none = check(c);
  assert.ok(none.ok && applyContent(tamal, none.value).tour === undefined, 'without places there is no tour');
  assert.deepEqual([panoView(2), panoView(1.5), panoView(2.2), panoView(4)], [{}, undefined, undefined, { haov: 264, vaov: 60 }]);
});
