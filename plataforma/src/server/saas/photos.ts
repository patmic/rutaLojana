/**
 * Photos owners upload. The original is kept (upright, without its location data) so it can be framed
 * again; each framing is its own WebP file. Files live under DATA_DIR/media/<business>.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';
import { dataDir, db } from './db.ts';
import { cropFile, LIMITS, type Content, type Crop, type Media, framed } from './content.ts';
import type { Result } from './accounts.ts';

export const MAX_UPLOAD = 15 * 1024 * 1024;
const MAX_PHOTOS = 400;
const KEEP_SIDE = 2400;
const PAGE_WIDTH = 1400;
const SLUG = /^[a-z0-9-]+$/;

export const folder = (tenant: string) => {
  if (!SLUG.test(tenant)) throw new Error(`Bad tenant slug: ${tenant}`);
  return join(dataDir(), 'media', tenant);
};

export const mediaOf = (tenant: string): Media =>
  new Map((db().prepare('SELECT id, width, height FROM media WHERE tenant = ?').all(tenant) as { id: string; width: number; height: number }[]).map((m) => [m.id, { width: m.width, height: m.height }]));

export async function storePhoto(tenant: string, bytes: Uint8Array): Promise<Result<{ id: string; width: number; height: number }>> {
  if (mediaOf(tenant).size >= MAX_PHOTOS) return { ok: false, error: 'Llegaste al límite de fotos. Escríbenos para hacer espacio.' };
  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    const picture = sharp(bytes, { limitInputPixels: 60_000_000, failOn: 'error' });
    if (!['jpeg', 'png', 'webp'].includes((await picture.metadata()).format ?? '')) throw new Error('format');
    out = await picture.rotate().resize(KEEP_SIDE, KEEP_SIDE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
  } catch {
    return { ok: false, error: 'No pudimos abrir esa foto. Usa una imagen JPG, PNG o WebP.' };
  }
  const { width, height } = out.info;
  if (Math.min(width, height) < LIMITS.minCrop) return { ok: false, error: `Esa foto es muy pequeña (${width} × ${height}). Usa una de al menos ${LIMITS.minCrop} × ${LIMITS.minCrop}.` };
  const id = randomBytes(12).toString('hex');
  await mkdir(folder(tenant), { recursive: true });
  await writeFile(join(folder(tenant), `${id}.webp`), out.data);
  db().prepare('INSERT INTO media (id, tenant, width, height, created_at) VALUES (?, ?, ?, ?, ?)').run(id, tenant, width, height, Date.now());
  return { ok: true, value: { id, width, height } };
}

/** The original, only for whoever edits that business. */
export async function originalPhoto(tenant: string, id: string): Promise<Buffer | undefined> {
  return mediaOf(tenant).has(id) ? readFile(join(folder(tenant), `${id}.webp`)) : undefined;
}

async function frame(tenant: string, id: string, crop: Crop): Promise<void> {
  const file = join(folder(tenant), `${cropFile(id, crop)}.webp`);
  if (await stat(file).catch(() => undefined)) return;
  const { width, height } = mediaOf(tenant).get(id)!;
  const left = Math.min(Math.round(crop.x * width), width - 1);
  const top = Math.min(Math.round(crop.y * height), height - 1);
  const data = await sharp(await readFile(join(folder(tenant), `${id}.webp`)))
    .extract({ left, top, width: Math.max(1, Math.min(Math.round(crop.w * width), width - left)), height: Math.max(1, Math.min(Math.round(crop.h * height), height - top)) })
    .resize({ width: PAGE_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  // Written aside and then moved, so a visitor never gets half a file.
  const draft = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(draft, data);
  await rename(draft, file);
}

/** Makes the files a page needs, before that page goes live. */
export async function framePhotos(tenant: string, content: Content): Promise<void> {
  for (const p of framed(content)) await frame(tenant, p.media, p.crop);
}

/** A framed photo for the public page. Originals have no crop in their name and are never served here. */
export async function publicPhoto(tenant: string | undefined, name: string | undefined): Promise<Buffer | undefined> {
  if (!SLUG.test(tenant ?? '') || !/^[0-9a-f]{24}(-\d{1,5}){4}$/.test(name ?? '')) return undefined;
  return readFile(join(folder(tenant!), `${name}.webp`)).catch(() => undefined);
}
