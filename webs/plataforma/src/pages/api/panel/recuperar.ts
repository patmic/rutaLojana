/** Asks for a link to choose a new password. The answer is always the same: it never says who has an account. */
import type { APIRoute } from 'astro';
import { createAccessLink, findUserByEmail, RESET_MS } from '../../../server/saas/accounts.ts';
import { panelUrl, sameOrigin } from '../../../server/saas/http.ts';
import { canMail, mailLink } from '../../../server/saas/mail.ts';
import { allow, caller, error, json, readBody } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  if (!sameOrigin(request)) return error('Solicitud no permitida.', 403);
  if (!canMail()) return error('Escríbenos y te mandamos un enlace para elegir otra contraseña.', 503);
  const body = await readBody(request);
  if (typeof body?.email !== 'string') return error('Escribe tu correo.');
  if (!allow(`reset:${caller(request, clientAddress)}`, 5, 30 * 60_000)) return error('Demasiados intentos. Espera unos minutos.', 429);
  const user = findUserByEmail(body.email);
  // Not awaited: waiting for the mail server would reveal that the account exists.
  if (user && !user.disabled && allow(`reset-to:${user.id}`, 3, 60 * 60_000)) void mailLink(user, panelUrl(`/panel/clave/#${createAccessLink(user.id, RESET_MS, { keepOthers: true })}`, url), 'clave');
  return json({ ok: true });
};
