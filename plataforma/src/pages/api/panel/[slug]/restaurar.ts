/** Goes back to an older version by saving it again, so going back can be undone too. */
import { forBusiness } from '../../../../server/saas/http.ts';
import { publish } from '../../../../server/saas/publish.ts';
import { findRevision } from '../../../../server/saas/revisions.ts';
import { error, json, readBody } from '../../../../server/orders/http.ts';

export const prerender = false;

const when = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export const POST = forBusiness(async ({ request, user, seed }) => {
  const body = await readBody(request);
  const old = typeof body?.revision === 'number' ? findRevision(seed.slug, body.revision) : undefined;
  if (!body || !old) return error('No encontramos esa versión.', 404);
  const { status, ...reply } = await publish(seed, user, body.base, old.content, `Se volvió a la versión del ${when.format(old.at)}`);
  return json(reply, status);
});
