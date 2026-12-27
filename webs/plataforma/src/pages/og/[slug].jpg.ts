/** Preview picture for WhatsApp and social links: the current cover photo as a 1200×630 JPEG. */
import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { openTenant } from '../../server/saas/live';
import { publicPhoto } from '../../server/saas/photos.ts';

export const prerender = false;

const site = join(process.cwd(), import.meta.env.DEV ? 'public' : 'dist/client');
/** The last picture made for each business; it is made again only when the cover changes. */
const made = new Map<string, { src: string; jpg: Uint8Array<ArrayBuffer> }>();

export const GET: APIRoute = async ({ params }) => {
  const t = openTenant(params.slug);
  const src = t?.photos.hero?.src;
  if (!t || !src) return new Response(null, { status: 404 });
  let picture = made.get(t.slug);
  if (picture?.src !== src) {
    const uploaded = /^\/media\/([^/]+)\/([^/]+)\.webp$/.exec(src);
    const file = uploaded ? await publicPhoto(uploaded[1], uploaded[2]) : await readFile(join(site, src));
    if (!file) return new Response(null, { status: 404 });
    picture = { src, jpg: new Uint8Array(await sharp(file).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 78 }).toBuffer()) };
    made.set(t.slug, picture);
  }
  return new Response(picture.jpg, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' } });
};
