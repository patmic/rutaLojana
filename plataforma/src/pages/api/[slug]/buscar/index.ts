/** POST { code }: the sheet of an open order. Few tries per visitor, since the sheet shows a name and address. */
import type { APIRoute } from 'astro';
import { parseCode } from '../../../../server/orders/board.ts';
import { findByCode } from '../../../../server/orders/store.ts';
import { allow, caller, error, json, orderingTenant, readBody } from '../../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  const tenant = orderingTenant(params.slug);
  if (!tenant) return error('Este negocio no recibe pedidos por la web.', 404);
  if (!allow(`find:${caller(request, clientAddress)}`, 10, 10 * 60_000)) return error('Demasiados intentos. Espera unos minutos.', 429);
  // And a ceiling per business, so changing address does not buy endless guesses.
  if (!allow(`find-all:${tenant.slug}`, 100, 10 * 60_000)) return error('Demasiadas búsquedas a la vez. Usa el enlace de tu WhatsApp.', 429);
  const code = parseCode((await readBody(request))?.code);
  if (!code) return error('El código tiene 4 letras y números, por ejemplo K7P4.');
  const order = findByCode(tenant.slug, code);
  return order ? json({ path: `/${tenant.slug}/pedido/${order.id}/` }) : error('No hay un pedido abierto con ese código.', 404);
};
