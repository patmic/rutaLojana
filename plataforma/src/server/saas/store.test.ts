import { deflateRawSync } from 'node:zlib';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

// The database opens lazily, so DATA_DIR must point at a scratch folder before the first query.
const dir = mkdtempSync(join(tmpdir(), 'saas-'));
process.env.DATA_DIR = dir;
const A = await import('./accounts.ts');
const B = await import('./business.ts');
const R = await import('./revisions.ts');
const P = await import('./photos.ts');
const { closeDb } = await import('./db.ts');
after(() => { closeDb(); rmSync(dir, { recursive: true, force: true }); });

const owner = (email: string, tenant: string) => { const r = A.createUser({ email, name: 'Ana', role: 'dueno', tenant }); assert.ok(r.ok); return r.value; };

test('an owner reaches only their own business; the agency reaches all', () => {
  const ana = owner('ana@a.test', 'negocio-a');
  assert.ok(A.canAccess(ana, 'negocio-a'));
  assert.ok(!A.canAccess(ana, 'negocio-b'));
  const boss = A.createUser({ email: 'yo@agencia.test', name: 'Yo', role: 'agencia', tenant: null });
  assert.ok(boss.ok && A.canAccess(boss.value, 'negocio-b'));
  assert.throws(() => A.createUser({ email: 'x@a.test', name: 'X', role: 'dueno', tenant: null }));
});

test('an access link works once, expires, and a new password closes open sessions', async () => {
  const u = owner('luis@a.test', 'negocio-a');
  assert.equal(await A.checkPassword('luis@a.test', ''), undefined);
  const first = A.createAccessLink(u.id, 1000);
  const second = A.createAccessLink(u.id, 60_000);
  assert.equal(A.linkUser(first), undefined, 'a new link cancels the previous one');
  assert.equal(A.linkUser(second, Date.now() + 61_000), undefined);
  A.createAccessLink(u.id, 60_000, { keepOthers: true });
  assert.equal(A.linkUser(second)?.id, u.id, 'asking for a reset does not cancel an invitation');
  assert.equal((await A.choosePassword(second, 'corta')).ok, false);
  const session = A.openSession(u);
  assert.equal(A.sessionUser(session)?.id, u.id);
  assert.ok((await A.choosePassword(second, 'una clave larga')).ok);
  assert.equal((await A.choosePassword(second, 'otra clave larga')).ok, false);
  assert.equal(A.sessionUser(session), undefined);
  assert.equal((await A.checkPassword(' LUIS@a.test ', 'una clave larga'))?.id, u.id);
  assert.equal(await A.checkPassword('luis@a.test', 'otra clave larga'), undefined);
  assert.equal(await A.checkPassword('nadie@a.test', 'una clave larga'), undefined);
});

test('sessions end by date, by signing out and by turning the account off', async () => {
  const u = owner('eva@a.test', 'negocio-a');
  await A.choosePassword(A.createAccessLink(u.id, 1000), 'una clave larga');
  assert.equal(A.sessionUser(A.openSession(u), Date.now() + A.SESSION_MS.dueno + 1), undefined);
  const s = A.openSession(u);
  A.closeSession(s);
  assert.equal(A.sessionUser(s), undefined);
  const again = A.openSession(u);
  A.setDisabled(u.id, true);
  assert.equal(A.sessionUser(again), undefined);
  assert.equal(await A.checkPassword('eva@a.test', 'una clave larga'), undefined);
});

test('payments extend the subscription and the last one can be taken back', () => {
  assert.equal(B.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(B.addMonths('2026-12-15', 2), '2027-02-15');
  assert.equal(B.isDate('2027-02-30'), false);
  const pay = (paidOn: string, months: number) => { const r = B.recordPayment('negocio-a', 'demo', { amount: '30', months, paidOn }, 'Yo'); assert.ok(r.ok); return r.value.paidUntil; };
  assert.equal(pay('2026-01-10', 0), null);
  assert.equal(pay('2026-01-10', 1), '2026-02-10');
  assert.equal(pay('2026-02-05', 1), '2026-03-10', 'early: adds to what is left');
  assert.equal(pay('2026-05-01', 1), '2026-06-01', 'late: counts from the payment');
  const [last, previous] = B.listPayments('negocio-a');
  assert.equal(B.voidLastPayment('negocio-a', 'demo', previous.id).ok, false);
  assert.equal(B.voidLastPayment('negocio-b', 'demo', last.id).ok, false);
  const r = B.voidLastPayment('negocio-a', 'demo', last.id);
  assert.ok(r.ok && r.value.paidUntil === '2026-03-10');
  assert.equal(B.recordPayment('negocio-a', 'demo', { amount: '30', months: 1, paidOn: '2999-01-01' }, 'Yo').ok, false);
});

test('status and plan decide what visitors see', () => {
  const b = B.getBusiness('negocio-c');
  assert.equal(B.visibility({ ...b, demoUntil: '2026-01-10' }, '2026-01-10'), 'visible');
  assert.equal(B.visibility({ ...b, demoUntil: '2026-01-10' }, '2026-01-11'), 'vencida');
  assert.equal(B.visibility({ ...b, status: 'activo', demoUntil: '2026-01-10' }, '2026-01-11'), 'visible');
  assert.equal(B.visibility({ ...b, status: 'suspendido' }), 'pausa');
  const page = (model3d: string | undefined, src: string) => ({ slug: 'negocio-c', model3d: { title: 'Ejemplo', text: '' }, tour: { scenes: [{ src }] }, catalog: { categories: [{ items: [{ name: 'Cuy', model3d }] }] } }) as never;
  const own = page('/media/negocio-c/m-1.glb', '/media/negocio-c/p-1.webp');
  const shows = (t: never, status: 'demo' | 'activo', plan: 'basico' | 'visual' | 'premium') => { const r = B.applyPlan(t, { ...b, status, plan }); return [r.model3d?.title, !!r.tour]; };
  assert.deepEqual([shows(own, 'demo', 'basico'), shows(own, 'activo', 'basico'), shows(own, 'activo', 'visual'), shows(own, 'activo', 'premium')], [['Cuy', true], [undefined, false], ['Cuy', false], ['Cuy', true]]);
  // Samples sell the demo; the customers of an active business never see them.
  const sample = page(undefined, '/tours/cafeteria/salon.webp');
  assert.deepEqual([shows(sample, 'demo', 'basico'), shows(sample, 'activo', 'premium')], [['Ejemplo', true], [undefined, false]]);
  assert.equal(B.standing({ ...b, paidUntil: '2026-01-10' }, '2026-01-11'), 'vencido');
  assert.equal(B.standing({ ...b, paidUntil: '2026-01-10' }, '2026-01-04'), 'por-vencer');
  assert.equal(B.standing({ ...b, paidUntil: '2026-01-10' }, '2026-01-02'), 'al-dia');
});

test('versions stay inside their business and never overwrite a newer one', () => {
  const content = (n: number) => ({ showPrices: true, categories: [], locations: [], cover: null, gallery: [], n }) as never;
  const by = { author: 'Ana', summary: 'Precio' };
  const first = R.saveRevision('negocio-a', 0, content(1), by, content(0))!;
  assert.equal(R.saveRevision('negocio-a', 0, content(2), by, content(0)), undefined);
  assert.ok(R.saveRevision('negocio-a', first, content(2), by, content(0)));
  assert.deepEqual(R.history('negocio-a').map((r) => r.summary), ['Precio', 'Precio', 'Versión original']);
  assert.equal(R.findRevision('negocio-b', first), undefined);
  assert.equal(R.latest('negocio-b'), undefined);
});

test('photos are cleaned, framed and kept inside their business', async () => {
  const jpg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#a33' } }).withExif({ IFD0: { Artist: 'secreto' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const up = await P.storePhoto('negocio-a', await jpg(1200, 900));
  assert.ok(up.ok);
  assert.deepEqual([up.value.width, up.value.height], [900, 1200], 'turned upright');
  const original = (await P.originalPhoto('negocio-a', up.value.id))!;
  assert.equal((await sharp(original).metadata()).exif, undefined);
  assert.equal(await P.originalPhoto('negocio-b', up.value.id), undefined);
  assert.equal(P.mediaOf('negocio-b').size, 0);
  assert.equal(await P.publicPhoto('negocio-a', up.value.id), undefined, 'the original is not public');
  const crop = { x: 0, y: 0.25, w: 1, h: 0.5 };
  await P.framePhotos('negocio-a', { cover: { media: up.value.id, crop }, gallery: [], categories: [] } as never);
  const file = (await P.publicPhoto('negocio-a', `${up.value.id}-0-2500-10000-5000`))!;
  const meta = await sharp(file).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [900, 600, 'webp']);
  for (const bad of ['../saas', '..%2f', `${up.value.id}-0-0-0`]) assert.equal(await P.publicPhoto('negocio-a', bad), undefined);
  assert.equal(await P.publicPhoto('../..', `${up.value.id}-0-2500-10000-5000`), undefined);
  assert.match(((await P.storePhoto('negocio-a', await jpg(300, 300))) as { error: string }).error, /muy pequeña/);
  assert.match(((await P.storePhoto('negocio-a', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))) as { error: string }).error, /No pudimos abrir/);
});

test('secrets are never stored as they are', () => {
  const u = owner('sol@a.test', 'negocio-a');
  const token = A.createAccessLink(u.id, 60_000);
  const session = A.openSession(u);
  closeDb();
  const file = readFileSync(join(dir, 'saas.sqlite'), 'latin1');
  assert.ok(!file.includes(token) && !file.includes(session) && !file.includes('una clave larga'));
});

/** The smallest valid GLB: one triangle, or whatever `json` says. */
const glb = (json: object = {}) => {
  const text = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, meshes: [{ primitives: [] }], ...json }));
  const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + body.length, 8); head.writeUInt32LE(body.length, 12); head.write('JSON', 16, 'latin1');
  return Buffer.concat([head, body]);
};

/** A ZIP with one deflated file. */
const zip = (name: string, data: Buffer) => {
  const body = deflateRawSync(data);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(body.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + body.length, 16);
  return Buffer.concat([local, Buffer.from(name), body, entry, Buffer.from(name), end]);
};

test('models and 360° photos are checked and stay inside their business', async () => {
  const F = await import('./files.ts');
  const saved = await F.storeFile('negocio-a', 'modelo', glb());
  assert.ok(saved.ok);
  assert.ok((await F.publicFile('negocio-a', `m-${saved.value.id}.glb`))?.equals(glb()));
  assert.equal(await F.publicFile('negocio-b', `m-${saved.value.id}.glb`), undefined);
  assert.equal(F.filesOf('negocio-b').size, 0);
  const why = async (kind: 'modelo' | 'recorrido', bytes: Buffer) => { const r = await F.storeFile('negocio-a', kind, bytes); return r.ok ? 'accepted' : r.error; };
  assert.match(await why('modelo', Buffer.from('PK\u0003\u0004 usdz')), /no trae un modelo GLB/);
  const zipped = await F.storeFile('negocio-a', 'modelo', zip('escaneo/plato.glb', glb()));
  assert.ok(zipped.ok && (await F.publicFile('negocio-a', `m-${zipped.value.id}.glb`))?.equals(glb()));
  assert.match(await why('modelo', zip('plato.obj', glb())), /no trae un modelo GLB/);
  assert.match(await why('modelo', zip('plato.glb', Buffer.alloc(F.MAX_BYTES.modelo + 1))), /pesa demasiado/, 'a ZIP that grows past the limit');
  assert.match(await why('modelo', Buffer.from('<html>')), /no es un modelo GLB/);
  assert.match(await why('modelo', glb().subarray(0, 40)), /incompleto/);
  assert.match(await why('modelo', glb({ meshes: [] })), /vacío/);
  assert.match(await why('modelo', glb({ images: [{ uri: 'https://malo.example/x.png' }] })), /texturas/);
  assert.match(await why('modelo', glb({ images: { 0: { uri: 'https://malo.example/x.png' } } })), /texturas/, 'not a list, still an address');
  assert.match(await why('modelo', glb({ extensions: { x: [{ uri: '//malo.example/x' }] } })), /texturas/);
  const long = glb(); long.writeUInt32LE(9999, 12);
  assert.match(await why('modelo', long), /incompleto/);
  const jpg = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#486' } }).jpeg().toBuffer();
  const pano = await F.storeFile('negocio-a', 'recorrido', await jpg(6000, 3000));
  assert.ok(pano.ok);
  assert.deepEqual([pano.value.width, pano.value.height], [5600, 2800]);
  assert.equal((await sharp((await F.publicFile('negocio-a', `p-${pano.value.id}-poster.webp`))!).metadata()).width, 1200);
  assert.match(await why('recorrido', await jpg(3000, 2000)), /no es panorámica/);
  assert.match(await why('recorrido', await jpg(1000, 500)), /muy pequeña/);
  assert.match(await why('recorrido', glb()), /No pudimos abrir/);
  for (const bad of ['../saas.sqlite', `x-${pano.value.id}.webp`, `m-${saved.value.id}.webp`]) assert.equal(await F.publicFile('negocio-a', bad), undefined);
});
