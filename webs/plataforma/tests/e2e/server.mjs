/** The built server over an empty scratch database with one test account per business the tests touch. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'webs-e2e-'));
Object.assign(process.env, { HOST: 'localhost', PANEL_URL: `http://localhost:${process.env.PORT}`, SMTP_URL: '', MAIL_FROM: '', AGENCY_WHATSAPP: '' });
const { choosePassword, createAccessLink, createUser } = await import('../../src/server/saas/accounts.ts');
const { closeDb } = await import('../../src/server/saas/db.ts');
const people = ['tamal-lojano', 'ricuras-sal-dulce', 'arsenia', 'fogon-grill', 'repe-y-bolon', 'pirata-cordovez', 'vivet-veterinaria', 'levelx-gym', 'carbonero-balcon', 'cecinas-la-y', 'carbonero-mirador', 'total-flex-gym'].map((t) => [`${t}@prueba.test`, 'dueno', t]);
for (const [email, role, tenant] of [...people, ['agencia-celular@prueba.test', 'agencia', null], ['agencia-escritorio@prueba.test', 'agencia', null]]) {
  const u = createUser({ email, name: role === 'agencia' ? 'Agencia' : 'Dueño', role, tenant }).value;
  await choosePassword(createAccessLink(u.id, 60_000), 'clave de prueba');
}
closeDb();
await import('../../dist/server/entry.mjs');
