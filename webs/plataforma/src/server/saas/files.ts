/**
 * The 3D models and 360° photos owners upload, beside their photos. Unlike a photo, there is nothing to
 * frame: the file is checked, saved under a random name and served as it is.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { join } from 'node:path';
import sharp from 'sharp';
import { db } from './db.ts';
import { folder } from './photos.ts';
import { modelFile, panoFile, panoView, type Files } from './content.ts';
import type { Result } from './accounts.ts';

export const MAX_BYTES = { modelo: 25 * 1024 * 1024, recorrido: 40 * 1024 * 1024 };
export type Kind = keyof typeof MAX_BYTES;
export interface Stored { id: string; width: number; height: number }
const MAX_FILES = 60;
const PANO_WIDTH = 5600; // half of it still fits the 4096 px textures of older phones
const POSTER_WIDTH = 1200;

export const filesOf = (tenant: string): Files =>
  new Map((db().prepare('SELECT id, kind, width, height FROM files WHERE tenant = ?').all(tenant) as unknown as (Stored & { kind: Kind })[]).map(({ id, ...f }) => [id, f]));

/**
 * The first .glb inside a ZIP: some apps hand the model over zipped, and unzipping on a phone is a chore.
 * undefined when there is none. Never inflates past the limit, whatever the ZIP says about its size.
 */
export function unzipModel(b: Buffer): Buffer | undefined {
  try {
    const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0) return undefined;
    let at = b.readUInt32LE(end + 16);
    for (let n = b.readUInt16LE(end + 10); n > 0 && b.readUInt32LE(at) === 0x02014b50; n--) {
      const nameLength = b.readUInt16LE(at + 28);
      const name = b.toString('utf8', at + 46, at + 46 + nameLength);
      if (/\.glb$/i.test(name) && !name.startsWith('__MACOSX')) {
        const local = b.readUInt32LE(at + 42);
        const from = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
        const data = b.subarray(from, from + b.readUInt32LE(at + 20));
        const method = b.readUInt16LE(at + 10);
        return method === 0 ? data : method === 8 ? inflateRawSync(data, { maxOutputLength: MAX_BYTES.modelo }) : undefined;
      }
      at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    }
  } catch { /* broken or too big: the caller explains it as a file without a model */ }
  return undefined;
}

/** undefined when it is a model the page can show by itself; otherwise what to do about it. */
export function modelProblem(bytes: Uint8Array): string | undefined {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = b.toString('latin1', 0, 4);
  if (start.startsWith('PK')) return 'Ese archivo no trae un modelo GLB, o pesa demasiado. En la app elige exportar como GLB y súbelo otra vez.';
  if (start !== 'glTF') return 'Ese archivo no es un modelo GLB. En la app elige exportar como GLB.';
  const broken = 'El modelo llegó incompleto. Expórtalo de nuevo y vuelve a subirlo.';
  if (b.length < 20 || b.readUInt32LE(8) !== b.length || b.toString('latin1', 16, 20) !== 'JSON') return broken;
  if (b.readUInt32LE(4) !== 2) return 'Ese GLB es de una versión antigua. Expórtalo de nuevo desde la app.';
  const end = 20 + b.readUInt32LE(12);
  if (end > b.length) return broken;
  // A file that points outside would make visitors download from who knows where, whatever part of it does.
  let outside = false;
  let scene: { meshes?: unknown };
  try { scene = JSON.parse(b.toString('utf8', 20, end), (key, v) => { if (key === 'uri' && !String(v).startsWith('data:')) outside = true; return v; }); } catch { return broken; }
  if (outside) return 'A ese modelo le faltan sus texturas. Expórtalo como GLB, en un solo archivo.';
  if (!Array.isArray(scene?.meshes) || !scene.meshes.length) return 'Ese modelo está vacío. Vuelve a escanear el plato.';
  return undefined;
}

export async function storeFile(tenant: string, kind: Kind, bytes: Uint8Array): Promise<Result<Stored>> {
  if ([...filesOf(tenant).values()].filter((f) => f.kind === kind).length >= MAX_FILES) return { ok: false, error: 'Llegaste al límite de archivos. Escríbenos para hacer espacio.' };
  const id = randomBytes(12).toString('hex');
  let [width, height] = [0, 0];
  const files: [string, Uint8Array][] = [];
  if (kind === 'modelo') {
    const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const model = raw.toString('latin1', 0, 2) === 'PK' ? unzipModel(raw) ?? raw : raw;
    const problem = modelProblem(model);
    if (problem) return { ok: false, error: problem };
    files.push([modelFile(id), model]);
  } else {
    try {
      const picture = sharp(bytes, { limitInputPixels: 110_000_000, failOn: 'error' });
      if (!['jpeg', 'png', 'webp'].includes((await picture.metadata()).format ?? '')) throw new Error('format');
      const out = await picture.rotate().resize({ width: PANO_WIDTH, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
      ({ width, height } = out.info);
      files.push([panoFile(id), out.data], [panoFile(id).replace('.webp', '-poster.webp'), await sharp(out.data).resize({ width: POSTER_WIDTH }).webp({ quality: 74 }).toBuffer()]);
    } catch {
      return { ok: false, error: 'No pudimos abrir esa foto. Usa una imagen JPG, PNG o WebP.' };
    }
    if (!panoView(width / height)) return { ok: false, error: 'Esa foto no es panorámica. Usa el modo Panorama de tu celular y gira despacio, o una foto de cámara 360°.' };
    if (width < 2000) return { ok: false, error: `Esa foto es muy pequeña (${width} × ${height}) y se vería borrosa. Sube la original, sin pasarla por WhatsApp.` };
  }
  await mkdir(folder(tenant), { recursive: true });
  for (const [name, data] of files) await writeFile(join(folder(tenant), name), data);
  db().prepare('INSERT INTO files (id, tenant, kind, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, tenant, kind, width, height, Date.now());
  return { ok: true, value: { id, width, height } };
}

export async function publicFile(tenant: string | undefined, name: string): Promise<Buffer | undefined> {
  if (!/^[a-z0-9-]+$/.test(tenant ?? '') || !/^(m-[0-9a-f]{24}\.glb|p-[0-9a-f]{24}(-poster)?\.webp)$/.test(name)) return undefined;
  return readFile(join(folder(tenant!), name)).catch(() => undefined);
}
