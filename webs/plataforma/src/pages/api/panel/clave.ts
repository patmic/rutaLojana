/** Chooses the password behind an access link and signs in. */
import type { APIRoute } from 'astro';
import { choosePassword } from '../../../server/saas/accounts.ts';
import { homeOf, sameOrigin, signIn } from '../../../server/saas/http.ts';
import { allow, caller, error, json, readBody } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  if (!sameOrigin(request)) return error('Solicitud no permitida.', 403);
  if (!allow(`choose:${caller(request, clientAddress)}`, 10, 10 * 60_000)) return error('Demasiados intentos. Espera unos minutos.', 429);
  const body = await readBody(request);
  if (typeof body?.token !== 'string' || typeof body.password !== 'string') return error('Abre otra vez el enlace que te mandamos.');
  const r = await choosePassword(body.token, body.password);
  if (!r.ok) return error(r.error);
  signIn(cookies, r.value);
  return json({ path: homeOf(r.value) });
};
