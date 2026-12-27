/**
 * Prepares photos for the pages: downloads the original once, writes two WebP sizes and records credit and size.
 * Usage: node scripts/fotos.mjs list.json   ->  [{ "id": "slug/name", "url", "pagina", "credito", "alt", "corte": [x, y, w, h] }]
 * "corte" is optional, in fractions of the original (0 to 1). Sources used so far: Wikimedia Commons (CC0, CC BY, CC BY-SA).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const raiz = join(import.meta.dirname, '..');
const registro = join(raiz, 'src/data/fotos.json');
const fotos = JSON.parse(readFileSync(registro, 'utf8'));
const cola = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function bajar(url) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'generic-client/1.0' }, signal: AbortSignal.timeout(60_000) });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    await espera(1000 * Number(r.headers.get('retry-after') ?? 3));
  }
  throw new Error(`Could not download ${url}`);
}

async function preparar({ id, url, pagina, credito, alt, corte }) {
  const destino = join(raiz, 'public/fotos', id);
  mkdirSync(dirname(destino), { recursive: true });
  let img = sharp(
    await sharp(await bajar(url))
      .rotate()
      .toBuffer(),
  );
  if (corte) {
    const { width, height } = await img.metadata();
    const [x, y, w, h] = corte;
    img = img.extract({
      left: Math.round(x * width),
      top: Math.round(y * height),
      width: Math.floor(w * width),
      height: Math.floor(h * height),
    });
  }
  const base = await img.toBuffer();
  const grande = await sharp(base)
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 74 })
    .toFile(`${destino}.webp`);
  const chica = await sharp(base)
    .resize({ width: 720, height: 900, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 72 })
    .toFile(`${destino}-s.webp`);
  fotos[id] = { w: grande.width, h: grande.height, chica: chica.width, alt, credito, pagina };
}

const guarda = () =>
  writeFileSync(registro, `${JSON.stringify(Object.fromEntries(Object.entries(fotos).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);

// One at a time and with a pause: the source asks heavy clients to slow down. Progress is saved after each photo.
const fallos = [];
for (const f of cola) {
  try {
    await preparar(f);
    guarda();
  } catch (e) {
    fallos.push(`${f.id}: ${e.message}`);
  }
  await espera(1500);
}
console.log(`${Object.keys(fotos).length} photos in the registry`, fallos);
