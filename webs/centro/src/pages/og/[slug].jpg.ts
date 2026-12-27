/** Preview picture for WhatsApp: the hero photo as a 1200×630 JPEG, built once. */
import type { APIRoute } from 'astro';
import { join } from 'node:path';
import sharp from 'sharp';
import { NEGOCIOS } from '../../data/negocios';

export const getStaticPaths = () => NEGOCIOS.map((n) => ({ params: { slug: n.slug }, props: { src: n.hero } }));
export const GET: APIRoute = async ({ props }) => {
  const jpg = await sharp(join(process.cwd(), 'public/fotos', `${props.src}.webp`))
    .resize(1200, 630, { fit: 'cover' })
    .jpeg({ quality: 80 })
    .toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } });
};
