// Las plantillas viven aquí y en la migración 003, que las carga en PostgreSQL.
// Esta prueba falla si las dos copias dejan de coincidir.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const here = new URL("./templates/", import.meta.url);
const sql = readFileSync(
  new URL("../../backend/database/migrations/003_templates.sql", import.meta.url),
  "utf8",
);
const inSql = new Map(
  [...sql.matchAll(/\('(template-\w+)', '[^']+', '[^']+', \$json\$([\s\S]*?)\$json\$/g)].map(
    (m) => [m[1], JSON.parse(m[2])],
  ),
);
const files = readdirSync(here);
assert.equal(files.length, inSql.size, "hay la misma cantidad de plantillas");
for (const file of files) {
  const t = JSON.parse(readFileSync(new URL(file, here), "utf8"));
  assert.deepEqual(t.config, inSql.get(t.template_id), `${t.template_id} difiere de la migración`);
}
console.log(`${files.length} plantillas coinciden con la base de datos`);
