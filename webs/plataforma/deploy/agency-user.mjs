/**
 * Creates an agency account and prints its one-use link to choose the password. For an account that
 * already exists, prints a new link. Run where the data lives:
 *   sudo docker exec webs-app-1 node deploy/agency-user.mjs <email> "<name>"
 */
import { createAccessLink, createUser, findUserByEmail, INVITE_MS } from '../src/server/saas/accounts.ts';
import { closeDb } from '../src/server/saas/db.ts';

const [email, name] = process.argv.slice(2);
if (!email) {
  console.error('Usage: node deploy/agency-user.mjs <email> "<name>"');
  process.exit(1);
}
let user = findUserByEmail(email);
if (!user) {
  const r = createUser({ email, name: name ?? '', role: 'agencia', tenant: null });
  if (!r.ok) { console.error(r.error); process.exit(1); }
  user = r.value;
}
if (user.role !== 'agencia') { console.error('That email belongs to a business owner.'); process.exit(1); }
const base = process.env.PANEL_URL ?? `https://panel.${process.env.PUBLIC_BASE_DOMAIN ?? 'example.com'}`;
console.log(new URL(`/panel/clave/#${createAccessLink(user.id, INVITE_MS)}`, base).href);
closeDb();
