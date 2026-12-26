/**
 * The built server from outside: who can reach what, and that a saved change is on the web.
 * Needs a build first: npm run build && npm run test:http
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = mkdtempSync(join(tmpdir(), 'saas-http-'));
process.env.DATA_DIR = dir;
const { createAccessLink, createUser } = await import('../src/server/saas/accounts.ts');
const { closeDb } = await import('../src/server/saas/db.ts');

const PORT = 4397;
const base = `http://localhost:${PORT}`;
const PASSWORD = 'clave de prueba';
let server;
const as = {}; // cookies

/** A request from the panel's own pages, unless `origin` says otherwise. */
const call = (path, { who, method = 'POST', body, origin = base, type = 'application/json', ip = '10.0.0.1' } = {}) =>
  fetch(base + path, {
    method, redirect: 'manual',
    headers: { ...(body !== undefined && { 'content-type': type }), ...(origin && { origin }), ...(who && { cookie: as[who] }), 'x-real-ip': ip },
    body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body,
  });
const get = (path, who) => call(path, { who, method: 'GET' });
const panelData = async (slug, who) => JSON.parse(/<script type="application\/json" id="data">(.*?)<\/script>/s.exec(await (await get(`/panel/${slug}/`, who)).text())[1]);
const save = (slug, who, base, content) => call(`/api/panel/${slug}/contenido/`, { who, method: 'PUT', body: { base, content } });

before(async () => {
  server = spawn(process.execPath, ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: 'localhost', PANEL_URL: base, SMTP_URL: '', MAIL_FROM: '' }, stdio: 'inherit' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/panel/`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const people = { ana: ['dueno', 'arsenia'], beto: ['dueno', 'fogon-grill'], yo: ['agencia', null] };
  for (const [name, [role, tenant]] of Object.entries(people)) {
    const u = createUser({ email: `${name}@prueba.test`, name, role, tenant }).value;
    const r = await call('/api/panel/clave/', { body: { token: createAccessLink(u.id, 60_000), password: PASSWORD } });
    assert.equal(r.status, 200);
    const cookie = r.headers.get('set-cookie');
    assert.match(cookie, /^__Host-webs=[^;]+;.*HttpOnly;.*Secure;.*SameSite=Lax/);
    as[name] = cookie.split(';')[0];
  }
});
after(async () => {
  closeDb();
  const closed = new Promise((r) => server.once('exit', r));
  server.kill();
  await closed;
  rmSync(dir, { recursive: true, force: true });
});

test('every business page answers, and so does its preview picture', async () => {
  const { readdirSync } = await import('node:fs');
  for (const f of readdirSync('src/data/tenants')) {
    const slug = f.replace('.json', '');
    const page = await get(`/${slug}/`);
    assert.equal(page.status, 200, slug);
    assert.match(await page.text(), /Demo preparada para/);
    assert.equal((await get(`/og/${slug}.jpg`)).headers.get('content-type'), 'image/jpeg', slug);
  }
  assert.equal((await get('/no-existe/')).status, 404);
});

test('without a session nothing private answers', async () => {
  for (const path of ['/panel/arsenia/', '/agencia/', '/agencia/arsenia/']) assert.equal((await get(path)).headers.get('location'), '/panel/', path);
  for (const [path, method] of [['/api/panel/arsenia/contenido/', 'PUT'], ['/api/panel/arsenia/restaurar/', 'POST'], ['/api/panel/arsenia/fotos/', 'POST'], ['/api/agencia/negocio/', 'POST'], ['/api/agencia/cobro/', 'POST'], ['/api/agencia/acceso/', 'POST']]) {
    assert.equal((await call(path, { method, body: {} })).status, 401, path);
  }
  assert.equal((await get('/api/panel/arsenia/fotos/?id=x')).status, 401);
});

test('an owner cannot see or touch another business, nor the console', async () => {
  assert.equal((await get('/panel/arsenia/', 'beto')).headers.get('location'), '/panel/fogon-grill/');
  assert.equal((await get('/agencia/', 'beto')).headers.get('location'), '/panel/fogon-grill/');
  assert.equal((await get('/agencia/fogon-grill/', 'beto')).headers.get('location'), '/panel/fogon-grill/');
  const { base: b, content } = await panelData('arsenia', 'ana');
  content.categories[0].items[0].name = 'Tomado';
  assert.equal((await save('arsenia', 'beto', b, content)).status, 403);
  assert.equal((await call('/api/panel/arsenia/restaurar/', { who: 'beto', body: { base: 0, revision: 1 } })).status, 403);
  const jpg = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#357' } }).jpeg().toBuffer();
  const send = (slug, who) => call(`/api/panel/${slug}/fotos/`, { who, body: jpg, type: 'image/jpeg' });
  assert.equal((await send('arsenia', 'beto')).status, 403);
  const mine = await (await send('arsenia', 'ana')).json();
  assert.equal((await get(`/api/panel/arsenia/fotos/?id=${mine.id}`, 'ana')).status, 200);
  assert.equal((await get(`/api/panel/arsenia/fotos/?id=${mine.id}`, 'beto')).status, 403);
  assert.equal((await get(`/api/panel/fogon-grill/fotos/?id=${mine.id}`, 'beto')).status, 404);
  // Nor by naming the other one's photo in their own page.
  const own = await panelData('fogon-grill', 'beto');
  own.content.cover = { media: mine.id, crop: { x: 0, y: 0, w: 1, h: 1 } };
  assert.equal((await save('fogon-grill', 'beto', own.base, own.content)).status, 400);
  for (const path of ['negocio', 'cobro', 'acceso']) assert.equal((await call(`/api/agencia/${path}/`, { who: 'beto', body: { tenant: 'fogon-grill' } })).status, 403);
  assert.doesNotMatch(await (await get('/arsenia/')).text(), /Tomado/);
});

test('3D and tour uploads belong to one business and follow its plan', async () => {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, meshes: [{ primitives: [] }] }).padEnd(80));
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(100, 8); head.writeUInt32LE(80, 12); head.write('JSON', 16, 'latin1');
  const glb = Buffer.concat([head, json]);
  const send = (slug, who, tipo, body, type) => call(`/api/panel/${slug}/archivos/?tipo=${tipo}`, { who, body, type });
  assert.equal((await send('arsenia', undefined, 'modelo', glb, 'model/gltf-binary')).status, 401);
  assert.equal((await send('arsenia', 'beto', 'modelo', glb, 'model/gltf-binary')).status, 403);
  assert.equal((await send('arsenia', 'ana', 'otro', glb, 'model/gltf-binary')).status, 400);
  const model = await (await send('arsenia', 'ana', 'modelo', glb, 'model/gltf-binary')).json();
  const jpg = await sharp({ create: { width: 4000, height: 1000, channels: 3, background: '#486' } }).jpeg().toBuffer();
  const pano = await (await send('arsenia', 'ana', 'recorrido', jpg, 'image/jpeg')).json();
  // Someone else's file cannot be named from another business.
  const beto = await panelData('fogon-grill', 'beto');
  beto.content.categories[0].items[0].model = { model: model.id };
  assert.equal((await save('fogon-grill', 'beto', beto.base, beto.content)).status, 400);

  const d = await panelData('arsenia', 'ana');
  const item = d.content.categories[0].items[0];
  Object.assign(item, { model: { model: model.id }, details: { story: ['Historia <b>nueva</b>'], steps: ['Primero'], includes: ['Ají'], excludes: [] } });
  d.content.tour = [{ id: 'r1', name: 'Barra', section: 'Planta baja', photo: { pano: pano.id, aspect: 4 }, yaw: 10 }];
  const saved = await save('arsenia', 'ana', d.base, d.content);
  assert.equal(saved.status, 200);
  const page = async () => (await get(`/arsenia/${item.id}/`)).text();
  let web = await page();
  assert.match(web, /Historia &lt;b&gt;nueva&lt;\/b&gt;/);
  assert.match(web, /Planta baja/);
  assert.doesNotMatch(web, /de ejemplo/);
  assert.equal((await get(`/media/arsenia/m-${model.id}.glb`)).headers.get('content-type'), 'model/gltf-binary');
  assert.equal((await get(`/media/arsenia/p-${pano.id}-poster.webp`)).status, 200);
  const plan = (status, name) => call('/api/agencia/negocio/', { who: 'yo', body: { tenant: 'arsenia', status, plan: name, monthly: '30', demoUntil: '', notes: '' } });
  await plan('activo', 'visual');
  web = await page();
  assert.ok(web.includes('id="ver-3d"') && !web.includes('id="recorrido"'));
  assert.equal((await send('arsenia', 'ana', 'recorrido', jpg, 'image/jpeg')).status, 403);
  await plan('activo', 'basico');
  assert.doesNotMatch(await page(), /id="ver-3d"|id="recorrido"/);
  assert.equal((await send('arsenia', 'ana', 'modelo', glb, 'model/gltf-binary')).status, 403);
  await plan('demo', 'basico');
  const { base: now, history } = await saved.json();
  assert.equal((await call('/api/panel/arsenia/restaurar/', { who: 'ana', body: { base: now, revision: history.at(-1).id } })).status, 200);
});

test('requests from other sites are refused even with the cookie', async () => {
  for (const origin of ['https://malo.example', null]) {
    assert.equal((await call('/api/panel/arsenia/contenido/', { who: 'ana', method: 'PUT', origin, body: {} })).status, 403);
    assert.equal((await call('/api/agencia/negocio/', { who: 'yo', origin, body: {} })).status, 403);
    assert.equal((await call('/api/panel/salir/', { who: 'ana', origin, body: {} })).status, 403);
  }
});

test('a change is on the web at once, reaches orders, and can be undone', async () => {
  const first = await panelData('arsenia', 'ana');
  const item = first.content.categories[0].items[0];
  const before = item.name;
  Object.assign(item, { name: 'Plato </script> de prueba', price: 12.5, available: false });
  const r = await save('arsenia', 'ana', first.base, first.content);
  assert.equal(r.status, 200);
  const saved = await r.json();
  const web = await (await get('/arsenia/')).text();
  assert.match(web, /Plato &lt;\/script&gt; de prueba/);
  assert.equal((await get(`/arsenia/${item.id}/`)).headers.get('location'), '/arsenia/plato-script-de-prueba/', 'the old address still arrives');
  assert.equal((await get('/arsenia/plato-script-de-prueba/')).status, 200);
  assert.equal((await panelData('arsenia', 'ana')).content.categories[0].items[0].name, 'Plato </script> de prueba');
  // Orders follow the panel: what is sold out cannot be ordered, the rest can.
  const other = saved.content.categories.flatMap((c) => c.items).find((i) => i.available);
  const order = (name) => call('/api/arsenia/pedidos/', { body: { customer: 'Luis', note: '', delivery: { mode: 'retirar', time: '', address: '', place: '' }, lines: [{ name, choices: [], qty: 1 }] } });
  assert.equal((await order('Plato </script> de prueba')).status, 400);
  assert.equal((await order(other.name)).status, 201);
  // Saving from an old copy must not erase what was saved after it.
  assert.equal((await save('arsenia', 'ana', first.base, { ...first.content, showPrices: !first.content.showPrices })).status, 409);
  const original = saved.history.at(-1);
  assert.equal(original.summary, 'Versión original');
  assert.equal((await call('/api/panel/arsenia/restaurar/', { who: 'ana', body: { base: saved.base, revision: original.id } })).status, 200);
  const back = await (await get('/arsenia/')).text();
  assert.ok(back.includes(before) && !back.includes('de prueba'));
});

test('a framed photo is public; its original is not', async () => {
  const jpg = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#753' } }).jpeg().toBuffer();
  const up = await (await call('/api/panel/fogon-grill/fotos/', { who: 'beto', body: jpg, type: 'image/jpeg' })).json();
  const d = await panelData('fogon-grill', 'beto');
  d.content.cover = { media: up.id, crop: { x: 0, y: 0, w: 0.5, h: 0.5 } };
  assert.equal((await save('fogon-grill', 'beto', d.base, d.content)).status, 200);
  const src = /\/media\/fogon-grill\/[^"]+\.webp/.exec(await (await get('/fogon-grill/')).text())[0];
  const photo = await get(src);
  assert.equal(photo.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await photo.arrayBuffer())).metadata()).width, 600);
  assert.equal((await get(`/media/fogon-grill/${up.id}.webp`)).status, 404);
  assert.equal((await get('/og/fogon-grill.jpg')).status, 200);
  assert.equal((await call('/api/panel/fogon-grill/fotos/', { who: 'beto', body: Buffer.alloc(16 * 1024 * 1024), type: 'image/jpeg' }).catch(() => ({ status: 413 }))).status, 413);
});

test('the agency moves a business through its life', async () => {
  const set = (more) => call('/api/agencia/negocio/', { who: 'yo', body: { tenant: 'fogon-grill', status: 'demo', plan: 'basico', monthly: '30', demoUntil: '', notes: '', ...more } });
  assert.match(await (await get('/fogon-grill/')).text(), /id="ver-3d"/);
  assert.equal((await set({ status: 'activo' })).status, 200);
  const active = await (await get('/fogon-grill/')).text();
  assert.doesNotMatch(active, /Demo preparada para|id="ver-3d"|id="recorrido"/);
  assert.match(active, /content="index,follow"/);
  const dish = (await panelData('fogon-grill', 'beto')).content.categories[0].items[0].id;
  assert.doesNotMatch(await (await get(`/fogon-grill/${dish}/`)).text(), /Demo preparada para/);
  assert.equal((await set({ demoUntil: '2020-01-01' })).status, 200);
  assert.equal((await get('/fogon-grill/')).status, 410);
  assert.equal((await set({ status: 'suspendido' })).status, 200);
  assert.equal((await get('/fogon-grill/')).status, 503);
  assert.equal((await call('/api/fogon-grill/pedidos/', { body: {} })).status, 404);
  const d = await panelData('fogon-grill', 'beto');
  d.content.showPrices = !d.content.showPrices;
  assert.equal((await save('fogon-grill', 'beto', d.base, d.content)).status, 403);
  const jpg = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#357' } }).jpeg().toBuffer();
  assert.equal((await call('/api/panel/fogon-grill/fotos/', { who: 'beto', body: jpg, type: 'image/jpeg' })).status, 403);
  assert.equal((await set({ plan: 'oro' })).status, 400);
  const page = await get('/agencia/fogon-grill/', 'yo');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
});

test('the agency gives and takes access', async () => {
  const act = (body) => call('/api/agencia/acceso/', { who: 'yo', body });
  const made = await act({ action: 'crear', tenant: 'arsenia', email: 'caro@prueba.test', name: 'Caro' });
  const { link, mailed } = await made.json();
  assert.equal(mailed, false);
  assert.ok(link.startsWith(`${base}/panel/clave/#`));
  assert.equal((await act({ action: 'crear', tenant: 'arsenia', email: 'CARO@prueba.test', name: 'Otra' })).status, 400);
  const r = await call('/api/panel/clave/', { body: { token: link.split('#')[1], password: PASSWORD } });
  as.caro = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await get('/panel/arsenia/', 'caro')).status, 200);
  const id = /name="user" value="(\d+)"/.exec((await (await get('/agencia/arsenia/', 'yo')).text()).split('caro@prueba.test')[1])[1];
  assert.equal((await act({ action: 'apagar', user: id })).status, 200);
  assert.equal((await get('/panel/arsenia/', 'caro')).headers.get('location'), '/panel/');
});

test('signing in works, signing out ends the session and guessing is slowed down', async () => {
  const login = (email, password, ip) => call('/api/panel/entrar/', { body: { email, password }, ip });
  const good = await login('ANA@prueba.test', PASSWORD, '10.0.0.2');
  assert.deepEqual(await good.json(), { path: '/panel/arsenia/' });
  as.temp = good.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/api/panel/salir/', { who: 'temp', body: {} })).status, 200);
  assert.equal((await get('/panel/arsenia/', 'temp')).headers.get('location'), '/panel/');
  const [wrong, nobody] = [await login('ana@prueba.test', 'x', '10.0.0.3'), await login('nadie@prueba.test', 'x', '10.0.0.3')];
  assert.deepEqual([wrong.status, await wrong.json()], [nobody.status, await nobody.json()]);
  let last;
  for (let i = 0; i < 11; i++) last = await login('ana@prueba.test', 'x', '10.0.0.4');
  assert.equal(last.status, 429);
  assert.equal((await call('/api/panel/recuperar/', { body: { email: 'ana@prueba.test' } })).status, 503, 'no mail server set');
});
