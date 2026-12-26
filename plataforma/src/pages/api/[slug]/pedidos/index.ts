/** POST: creates an order sheet from the visitor's list and returns its link. */
import type { APIRoute } from 'astro';
import { orderWays } from '../../../../lib/ordering';
import { createOrder, parseCustomer, parseDelivery, parseLines } from '../../../../server/orders/rules.ts';
import { insertOrder, newOrderCode, newOrderId } from '../../../../server/orders/store.ts';
import { allow, caller, error, json, menuOf, orderingTenant, readBody } from '../../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  const tenant = orderingTenant(params.slug);
  if (!tenant) return error('Este negocio no recibe pedidos por la web.', 404);
  if (!allow(`create:${caller(request, clientAddress)}`, 10, 10 * 60_000)) return error('Demasiados pedidos seguidos. Espera unos minutos.', 429);
  const body = await readBody(request);
  if (!body) return error('No se pudo leer el pedido.');
  const who = parseCustomer(body.customer, body.note);
  if (!who.ok) return error(who.error);
  const delivery = parseDelivery(orderWays(tenant), body.delivery);
  if (!delivery.ok) return error(delivery.error);
  const lines = parseLines(menuOf(tenant), body.lines);
  if (!lines.ok) return error(lines.error);
  const order = createOrder({ id: newOrderId(), code: newOrderCode(tenant.slug), tenant: tenant.slug, ...who.value, delivery: delivery.value, lines: lines.value, now: Date.now() });
  insertOrder(order);
  return json({ id: order.id, code: order.code, path: `/${tenant.slug}/pedido/${order.id}/` }, 201);
};
