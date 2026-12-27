// Las plantillas viven aquí y en las migraciones, que las cargan en PostgreSQL:
// la 003 creó las primeras y la 009 las completó y agregó tres. Esta prueba falla
// si las dos copias dejan de coincidir.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const here = new URL("./templates/", import.meta.url);
const migrations = new URL("../../backend/database/migrations/", import.meta.url);
const read = (name) => readFileSync(new URL(name, migrations), "utf8");
const inserted = (sql) =>
  [...sql.matchAll(/\('(template-\w+)', '[^']+', '[^']+', \$json\$([\s\S]*?)\$json\$/g)].map(
    (m) => [m[1], JSON.parse(m[2])],
  );

const first = new Map(inserted(read("003_templates.sql")));
const update = read("009_red_de_negocios.sql");
for (const config of first.values()) {
  config.modules.loyalty = { enabled: true, settings: {} };
  config.modules.reservations.enabled = true;
  config.modules.orders.enabled = true;
}
for (const [, scene, id] of update.matchAll(
  /'\{theme,scene\}', '"(\w+)"'\)\s+WHERE template_id = '(template-\w+)'/g,
)) {
  first.get(id).theme.scene = scene;
}
const inSql = new Map([...first, ...inserted(update)]);

const files = readdirSync(here);
assert.equal(files.length, inSql.size, "hay la misma cantidad de plantillas");
for (const file of files) {
  const t = JSON.parse(readFileSync(new URL(file, here), "utf8"));
  assert.deepEqual(t.config, inSql.get(t.template_id), `${t.template_id} difiere de la migración`);
}
console.log(`${files.length} plantillas coinciden con la base de datos`);
