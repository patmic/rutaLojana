#!/usr/bin/env node
/**
 * Stock photos from Wikimedia Commons for demos (licensed CC0, CC BY, CC BY-SA or public domain).
 *
 *   node scripts/photos.mjs search "<words>" --out <dir> [--count 24] [--min 1000]
 *       Writes <dir>/<slug-of-words>.json (candidates) and .jpg (numbered contact sheet to look at).
 *   node scripts/photos.mjs fetch <candidates.json> <index> <tenant-slug> <name> [--raw <dir>]
 *       Downloads one candidate, converts it to WebP (max 1600 px, under 150 KB) into
 *       public/photos/<tenant-slug>/<name>.webp and prints the photo JSON with its credit.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const UA = 'LojaDemoSites/0.1 (static demo builder)';
const API = 'https://commons.wikimedia.org/w/api.php';
const LICENSE_OK = /^(cc0|cc[- ]by(-sa)?[- ][0-9.]+|cc[- ]by(-sa)?|public domain|pd)/i;
const MAX_BYTES = 150 * 1024;

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const strip = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function search(words, out, count, min) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6',
    gsrsearch: `${words} filetype:bitmap`, gsrlimit: '50',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1600',
  });
  const data = await getJson(`${API}?${params}`);
  // Commons answers 200 with an error body when search is overloaded: fail loudly, never an empty list.
  if (data.error) throw new Error(`Commons API error (${data.error.code}): ${data.error.info}. Retry in a moment.`);
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  const found = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || ii.mime !== 'image/jpeg' || ii.width < min) continue;
    const meta = ii.extmetadata ?? {};
    const license = strip(meta.LicenseShortName?.value);
    if (!LICENSE_OK.test(license)) continue;
    found.push({
      title: p.title,
      page: ii.descriptionurl,
      url: ii.thumburl ?? ii.url,
      width: ii.width,
      height: ii.height,
      license,
      artist: strip(meta.Artist?.value) || 'Autor desconocido',
    });
    if (found.length >= count) break;
  }
  await fs.mkdir(out, { recursive: true });
  const base = path.join(out, slugify(words));
  await fs.writeFile(`${base}.json`, JSON.stringify(found, null, 2));

  // Contact sheet: 4 columns of 300x225 numbered thumbnails.
  const W = 300, H = 225, cols = 4;
  const tiles = [];
  for (const [i, f] of found.entries()) {
    try {
      const thumb = f.url.replace(/\/\d+px-/, '/330px-');
      const buf = Buffer.from(await (await fetch(thumb, { headers: { 'User-Agent': UA } })).arrayBuffer());
      const img = await sharp(buf).resize(W, H, { fit: 'cover' }).toBuffer();
      const label = Buffer.from(`<svg width="44" height="30"><rect width="44" height="30" fill="black"/><text x="22" y="21" font-size="18" font-family="Arial" fill="white" text-anchor="middle">${i}</text></svg>`);
      tiles.push({ input: await sharp(img).composite([{ input: label, left: 0, top: 0 }]).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H });
    } catch { /* skip broken thumbnail */ }
  }
  if (tiles.length) {
    const rows = Math.ceil(found.length / cols);
    await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: '#222' } })
      .composite(tiles).jpeg({ quality: 70 }).toFile(`${base}.jpg`);
  }
  console.log(`${found.length} candidates -> ${base}.json / .jpg`);
}

async function fetchOne(file, index, tenant, name, raw) {
  const list = JSON.parse(await fs.readFile(file, 'utf8'));
  const c = list[Number(index)];
  if (!c) throw new Error(`No candidate ${index} in ${file}`);
  await fs.mkdir(raw, { recursive: true });
  const res = await fetch(c.url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${c.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(path.join(raw, `${tenant}-${name}.jpg`), buf);

  const dir = path.join('public', 'photos', tenant);
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, `${name}.webp`);
  let width = 1600, quality = 74, outBuf;
  do {
    outBuf = await sharp(buf).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer();
    if (quality > 58) quality -= 6; else width -= 200;
  } while (outBuf.length > MAX_BYTES && width >= 800);
  await fs.writeFile(dest, outBuf);
  const photo = {
    src: `/photos/${tenant}/${name}.webp`,
    alt: '',
    credit: `${c.artist}, ${c.license}, Wikimedia Commons`,
    source: c.page,
  };
  console.log(JSON.stringify(photo), `(${Math.round(outBuf.length / 1024)} KB)`);
}

const [cmd, ...rest] = args;
if (cmd === 'search') await search(rest[0], flag('out', '.'), Number(flag('count', 24)), Number(flag('min', 1000)));
else if (cmd === 'fetch') await fetchOne(rest[0], rest[1], rest[2], rest[3], flag('raw', '.photo-raw'));
else console.log('usage: search "<words>" --out <dir> | fetch <candidates.json> <index> <tenant> <name> --raw <dir>');
