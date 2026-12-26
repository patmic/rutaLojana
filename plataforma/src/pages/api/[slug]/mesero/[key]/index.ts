/** GET: the open orders of the business, arranged for the staff page. Only for whoever has the staff link. */
import type { APIRoute } from 'astro';
import { dueAt, queues, toPrepare } from '../../../../../server/orders/board.ts';
import { describeDelivery } from '../../../../../server/orders/rules.ts';
import { isStaffKey, openOrders } from '../../../../../server/orders/store.ts';
import { error, json, orderingTenant } from '../../../../../server/orders/http.ts';

export const prerender = false;

export const GET: APIRoute = ({ params, url }) => {
  const tenant = orderingTenant(params.slug);
  if (!tenant || !isStaffKey(tenant.slug, params.key)) return error('Este enlace no es válido.', 404);
  const place = url.searchParams.get('local');
  const orders = openOrders(tenant.slug).filter((o) => !place || o.delivery?.place === place);
  const view = (o: (typeof orders)[number]) => ({
    id: o.id, code: o.code ?? '----', customer: o.customer, note: o.note, status: o.status,
    delivery: o.delivery && { ...o.delivery, text: describeDelivery(o.delivery) },
    createdAt: o.createdAt, dueAt: dueAt(o), changedAt: o.events.at(-1)!.at, rounds: o.rounds,
  });
  const q = queues(orders);
  return json({ now: Date.now(), nuevos: q.nuevos.map(view), listos: q.listos.map(view), cerrados: q.cerrados.map(view), prepare: toPrepare(orders) });
};
