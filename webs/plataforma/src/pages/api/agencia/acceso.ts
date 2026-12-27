/** Accounts of the owners: `crear`, `enlace` (a new link to choose the password), `apagar` and `encender`. */
import { forAgency, panelUrl } from '../../../server/saas/http.ts';
import { createAccessLink, createUser, findUser, INVITE_MS, setDisabled, type User } from '../../../server/saas/accounts.ts';
import { mailLink } from '../../../server/saas/mail.ts';
import { seedTenant } from '../../../server/saas/live';
import { error, json } from '../../../server/orders/http.ts';

export const prerender = false;

export const POST = forAgency(async ({ body, url }) => {
  // The part after # never reaches a server log.
  const invite = async (u: User) => {
    const link = panelUrl(`/panel/clave/#${createAccessLink(u.id, INVITE_MS)}`, url);
    return json({ link, mailed: await mailLink(u, link, 'invitacion') });
  };
  if (body.action === 'crear') {
    const seed = seedTenant(String(body.tenant));
    if (!seed) return error('No encontramos ese negocio.', 404);
    const r = createUser({ email: String(body.email ?? ''), name: String(body.name ?? ''), role: 'dueno', tenant: seed.slug });
    return r.ok ? invite(r.value) : error(r.error);
  }
  const user = findUser(Number(body.user));
  if (user?.role !== 'dueno') return error('No encontramos esa cuenta.', 404);
  if (body.action === 'enlace') return user.disabled ? error('Primero vuelve a activar la cuenta.') : invite(user);
  if (body.action !== 'apagar' && body.action !== 'encender') return error('Solicitud no permitida.');
  setDisabled(user.id, body.action === 'apagar');
  return json({ ok: true });
});
