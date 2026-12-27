import { expect, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

export const tenants = readdirSync('src/data/tenants').map((f) => JSON.parse(readFileSync(`src/data/tenants/${f}`, 'utf8')));

/** Everything that goes wrong in the page while a test uses it. Other sites (maps, viewers) are not ours to judge. */
export function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on('pageerror', (e) => seen.push(`script: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith('http://localhost')) seen.push(`${r.status()} ${r.url()}`); });
  return seen;
}

export async function sound(page: Page, where: string) {
  const r = await page.evaluate(() => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    broken: [...document.images].filter((i) => i.complete && i.src && !i.naturalWidth).map((i) => i.src),
  }));
  expect.soft(r.over, `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect.soft(r.broken, `${where}: broken photos`).toEqual([]);
}

/** Scrolls to the end as a person does, so everything lazy loads. */
export async function walk(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 60)); }
  });
}

export async function enter(page: Page, email: string) {
  // Ten sign-ins from one address are the limit, as it should be: each test comes from its own.
  const ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  await page.route('**/api/panel/entrar/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-real-ip': ip } }));
  await page.goto('/panel/');
  await page.getByLabel('Correo').fill(`${email}@prueba.test`);
  await page.getByLabel('Contraseña').fill('clave de prueba');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/(panel\/[a-z-]+|agencia)\//);
}

/** Taps something that asks for a file and hands it one. */
export async function give(page: Page, tap: () => Promise<void>, name: string, mimeType: string, buffer: Buffer) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap()]);
  await chooser.setFiles({ name, mimeType, buffer });
}

/** A coloured cube, as a real GLB. */
export function cube(): Buffer {
  const p = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z]))).flat();
  const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const bin = Buffer.concat([Buffer.from(new Float32Array(p).buffer), Buffer.from(new Uint16Array(idx).buffer)]);
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.7, 0.3, 0.1, 1], metallicFactor: 0 } }],
    buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
  });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const u = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  return Buffer.concat([Buffer.from('glTF'), u(2, 28 + text.length + bin.length, text.length), Buffer.from('JSON'), text, u(bin.length), Buffer.from('BIN\0'), bin]);
}

const place = 'public/tours/carbonero-mirador/entrada.webp';
export const fullTurn = () => sharp(place).jpeg().toBuffer();
export const phonePanorama = () => sharp(place).extract({ left: 0, top: 600, width: 4096, height: 1000 }).jpeg().toBuffer();
export const dish = () => sharp('public/photos/tamal-lojano/humitas.webp').jpeg().toBuffer();
