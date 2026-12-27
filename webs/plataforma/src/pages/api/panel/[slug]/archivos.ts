/** POST ?tipo=modelo|recorrido: a 3D model or a 360° photo as the raw body. */
import { forBusiness, readUpload } from '../../../../server/saas/http.ts';
import { MAX_BYTES, storeFile, type Kind } from '../../../../server/saas/files.ts';
import { getBusiness, includes } from '../../../../server/saas/business.ts';
import { pausedFor } from '../../../../server/saas/publish.ts';
import { allow, error, json } from '../../../../server/orders/http.ts';

export const prerender = false;

export const POST = forBusiness(async ({ request, url, user, seed }) => {
  const kind = url.searchParams.get('tipo') as Kind;
  if (!Object.hasOwn(MAX_BYTES, kind)) return error('Elige un archivo.');
  const paused = pausedFor(seed, user);
  if (paused) return error(paused, 403);
  if (!includes(getBusiness(seed.slug, seed.status), kind)) return error('Tu plan no incluye esta parte. Escríbenos para activarla.', 403);
  if (!allow(`file:${user.id}`, 30, 10 * 60_000)) return error('Subiste muchos archivos seguidos. Espera unos minutos.', 429);
  const bytes = await readUpload(request, MAX_BYTES[kind]);
  if (!bytes) return error(`Ese archivo pesa demasiado. El límite es ${MAX_BYTES[kind] / 1024 / 1024} MB.`, 413);
  const r = await storeFile(seed.slug, kind, bytes);
  return r.ok ? json(r.value, 201) : error(r.error);
});
