import type { APIRoute } from 'astro';
import { sameOrigin, signOut } from '../../../server/saas/http.ts';
import { error, json } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST: APIRoute = ({ request, cookies }) => {
  if (!sameOrigin(request)) return error('Solicitud no permitida.', 403);
  signOut(cookies);
  return json({ path: '/panel/' });
};
