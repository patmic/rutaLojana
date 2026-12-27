/** POST: a photo as the raw body. GET ?id=: the original, to frame it again. */
import { forBusiness, readUpload } from '../../../../server/saas/http.ts';
import { MAX_UPLOAD, originalPhoto, storePhoto } from '../../../../server/saas/photos.ts';
import { pausedFor } from '../../../../server/saas/publish.ts';
import { allow, error, json } from '../../../../server/orders/http.ts';

export const prerender = false;

export const POST = forBusiness(async ({ request, user, seed }) => {
  const paused = pausedFor(seed, user);
  if (paused) return error(paused, 403);
  if (!request.headers.get('content-type')?.startsWith('image/')) return error('Elige una foto.');
  if (!allow(`photo:${user.id}`, 40, 10 * 60_000)) return error('Subiste muchas fotos seguidas. Espera unos minutos.', 429);
  const bytes = await readUpload(request, MAX_UPLOAD);
  if (!bytes) return error('Esa foto pesa demasiado. El límite es 15 MB.', 413);
  const r = await storePhoto(seed.slug, bytes);
  return r.ok ? json(r.value, 201) : error(r.error);
});

export const GET = forBusiness(async ({ url, seed }) => {
  const file = await originalPhoto(seed.slug, url.searchParams.get('id') ?? '');
  return file
    ? new Response(new Uint8Array(file), { headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } })
    : error('No encontramos esa foto.', 404);
});
