/**
 * The whole platform on this computer, to look at the panel before anything is published:
 *   npm run build && npm run panel
 * Data stays in plataforma/data. Prints one-use links to come in as the agency and as a test owner.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createAccessLink, createUser, findUserByEmail, INVITE_MS } from '../src/server/saas/accounts.ts';
import { closeDb } from '../src/server/saas/db.ts';

if (!existsSync('dist/server/entry.mjs')) { console.error('Primero: npm run build'); process.exit(1); }
const port = process.env.PORT ?? '4400';
const base = `http://localhost:${port}`;
const people = [
  ['Agencia (consola y todos los negocios)', { email: 'agencia@webs.test', name: 'Agencia', role: 'agencia', tenant: null }],
  ['Dueño de prueba de El Tamal Lojano', { email: 'dueno@webs.test', name: 'Dueño de prueba', role: 'dueno', tenant: 'tamal-lojano' }],
];
for (const [label, account] of people) {
  let user = findUserByEmail(account.email);
  if (!user) {
    const r = createUser(account);
    if (!r.ok) { console.error(r.error); process.exit(1); }
    user = r.value;
  }
  console.log(user.active ? `${label}: ${base}/panel/ con ${account.email}` : `${label}, elige tu contraseña: ${base}/panel/clave/#${createAccessLink(user.id, INVITE_MS)}`);
}
closeDb();
spawn(process.execPath, ['dist/server/entry.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: port, HOST: 'localhost', PANEL_URL: base } }).on('exit', (code) => process.exit(code ?? 0));
