import { forAgency } from '../../../server/saas/http.ts';
import { updateBusiness } from '../../../server/saas/business.ts';
import { seedTenant } from '../../../server/saas/live';
import { error, json } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST = forAgency(({ body }) => {
  const seed = seedTenant(String(body.tenant));
  if (!seed) return error('No encontramos ese negocio.', 404);
  const r = updateBusiness(seed.slug, seed.status, body);
  return r.ok ? json({ ok: true }) : error(r.error);
});
