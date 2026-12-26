/** Records a payment received by hand, or takes back the last one (`void` = its id). */
import { forAgency } from '../../../server/saas/http.ts';
import { recordPayment, voidLastPayment } from '../../../server/saas/business.ts';
import { seedTenant } from '../../../server/saas/live';
import { error, json } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST = forAgency(({ body, user }) => {
  const seed = seedTenant(String(body.tenant));
  if (!seed) return error('No encontramos ese negocio.', 404);
  const r = body.void === undefined ? recordPayment(seed.slug, seed.status, body, user.name) : voidLastPayment(seed.slug, seed.status, Number(body.void));
  return r.ok ? json({ ok: true }) : error(r.error);
});
