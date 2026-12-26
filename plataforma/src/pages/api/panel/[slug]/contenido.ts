import { forBusiness } from '../../../../server/saas/http.ts';
import { publish } from '../../../../server/saas/publish.ts';
import { error, json, readBody } from '../../../../server/orders/http.ts';

export const prerender = false;

export const PUT = forBusiness(async ({ request, user, seed }) => {
  const body = await readBody(request, 900_000);
  if (!body) return error('No se pudieron leer los cambios.');
  const { status, ...reply } = await publish(seed, user, body.base, body.content);
  return json(reply, status);
});
