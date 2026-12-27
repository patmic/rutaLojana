/**
 * GET: the order sheet. POST { action: "add", lines } adds a part; POST { action: "status", status }
 * marks the whole order. Whoever has the link may do both (no login, by design).
 */
import type { APIRoute } from 'astro';
import { ORDER_STATES, addRound, parseLines, setStatus, type OrderState } from '../../../../../server/orders/rules.ts';
import { findOrder, saveOrder } from '../../../../../server/orders/store.ts';
import { allow, caller, error, json, menuOf, orderingTenant, readBody } from '../../../../../server/orders/http.ts';

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const tenant = orderingTenant(params.slug);
  const order = tenant && params.id ? findOrder(tenant.slug, params.id) : undefined;
  return order ? json(order) : error('No encontramos este pedido.', 404);
};

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  const tenant = orderingTenant(params.slug);
  if (!tenant || !params.id || !findOrder(tenant.slug, params.id)) return error('No encontramos este pedido.', 404);
  if (!allow(`edit:${caller(request, clientAddress)}`, 60, 60_000)) return error('Demasiados cambios seguidos. Espera un momento.', 429);
  const body = await readBody(request);
  if (!body) return error('No se pudo leer el cambio.');
  // Read, change and save with no await in between, so two waiters marking at once never lose a change.
  const order = findOrder(tenant.slug, params.id)!;
  const now = Date.now();
  let next;
  if (body.action === 'add') {
    const lines = parseLines(menuOf(tenant), body.lines);
    if (!lines.ok) return error(lines.error);
    next = addRound(order, lines.value, now);
  } else if (body.action === 'status') {
    if (!ORDER_STATES.includes(body.status as OrderState)) return error('Ese estado no existe.');
    next = setStatus(order, body.status as OrderState, now);
  } else {
    return error('Acción desconocida.');
  }
  if (!next.ok) return error(next.error, 409);
  saveOrder(next.value);
  return json(next.value);
};
