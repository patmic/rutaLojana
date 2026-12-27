import type { APIRoute } from 'astro';
import { checkPassword } from '../../../server/saas/accounts.ts';
import { homeOf, sameOrigin, signIn } from '../../../server/saas/http.ts';
import { allow, caller, error, json, readBody } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  if (!sameOrigin(request)) return error('Solicitud no permitida.', 403);
  const body = await readBody(request);
  if (typeof body?.email !== 'string' || typeof body.password !== 'string') return error('Escribe tu correo y tu contraseña.');
  const minutes = 60_000;
  // By visitor, and by account for someone guessing from many addresses. The second one is loose on
  // purpose: a tight one would let a stranger lock the owner out.
  if (!allow(`login:${caller(request, clientAddress)}`, 10, 10 * minutes) || !allow(`login-to:${body.email.trim().toLowerCase().slice(0, 200)}`, 200, 60 * minutes)) return error('Demasiados intentos. Espera unos minutos.', 429);
  const user = await checkPassword(body.email, body.password);
  if (!user) return error('El correo o la contraseña no coinciden.', 401);
  signIn(cookies, user);
  return json({ path: homeOf(user) });
};
