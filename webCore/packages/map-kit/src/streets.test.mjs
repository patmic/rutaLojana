// El cálculo de caminos, sin navegador: una ciudad inventada y las calles de Loja que usa la app.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context),
});
const { Streets, cut, nearest } = await import("./streets.ts");
const { lengthOf, metersBetween } = await import("./line.ts");

// Dos calles cruzadas por otras dos: una manzana de 100 m por lado.
//   0 ─ A ─ 1
//   D       B
//   3 ─ C ─ 2
const S = 90;
const FOOT = 1;
const AHEAD = 2;
const BACK = 4;
const both = FOOT | AHEAD | BACK;
const city = (flags, bans = []) =>
  new Streets({
    origin: [-79.2, -4],
    names: ["A", "B", "C", "D"],
    points: [0, S, S, S, S, 0, 0, 0, 2 * S, S, S, 2 * S],
    edges: [
      [0, 1, flags[0], 3, 0],
      [1, 2, flags[1], 3, 1],
      [2, 3, flags[2], 3, 2],
      [3, 0, flags[3], 3, 3],
      // Salidas en la esquina 1, para que girar ahí sea una decisión.
      [1, 4, both, 3, 0],
      [1, 5, both, 3, 1],
    ],
    bans,
  });
const at = (x, y) => [-79.2 + x / 1e5, -4 + y / 1e5];
const corner = [at(0, S), at(S, S), at(S, 0), at(0, 0)];
const moves = (way) => way.steps.map((s) => [s.move, s.street].join(" ").trim());

test("a pie va por lo más corto y dice dónde girar", () => {
  const way = city([both, both, both, both]).find(at(10, S), at(S, 10), "foot");
  assert.ok(Math.abs(way.meters - 178) < 6, `${way.meters}`);
  assert.deepEqual(moves(way), ["start A", "right B", "arrive"]);
  assert.ok(Math.abs(way.steps[1].at - 89) < 4);
});

test("en vehículo respeta el sentido, y a pie no hace falta", () => {
  // Una manzana de un solo sentido: 0 → 1 → 2 → 3 → 0.
  const one = FOOT | AHEAD;
  const streets = city([one, one, one, one]);
  const [from, to] = [at(S, S - 20), at(S - 20, S)];
  assert.ok(streets.find(from, to, "foot").meters < 60);
  assert.ok(streets.find(from, to, "car").meters > 300);
});

test("no toma un giro prohibido", () => {
  const all = [both, both, both, both];
  const [from, to] = [at(20, S), at(S, S - 20)];
  const free = city(all).find(from, to, "car");
  const banned = city(all, [[0, 1]]).find(from, to, "car");
  assert.ok(free.meters < 110);
  assert.ok(banned.meters > free.meters + 100);
  assert.ok(city(all, [[0, 1]]).find(from, to, "foot").meters < 110);
});

test("si ya se mueve, no le pide dar la vuelta", () => {
  const streets = city([both, both, both, both]);
  const [from, to] = [at(S / 2, S), at(0, S / 2)];
  const back = streets.find(from, to, "car", 270);
  const ahead = streets.find(from, to, "car", 90);
  assert.ok(back.meters < 110);
  assert.ok(ahead.meters > back.meters + 100);
});

test("lejos de las calles no hay camino", () => {
  assert.equal(city([both, both, both, both]).find([-78.5, -0.2], corner[0], "foot"), null);
});

test("el camino empieza y termina donde se le pide", () => {
  const [from, to] = [at(30, S + 8), at(S + 6, 30)];
  const { line, meters } = city([both, both, both, both]).find(from, to, "foot");
  assert.deepEqual([line[0], line.at(-1)], [from, to]);
  assert.ok(Math.abs(lengthOf(line) - meters) < 0.01);
});

test("se sabe cuánto falta y si se salió del camino", () => {
  const line = [corner[0], corner[1], corner[2]];
  const on = nearest(line, at(S, S / 2));
  assert.ok(on.away < 1 && Math.abs(on.along - 150) < 2);
  assert.ok(nearest(line, at(0, 0)).away > 90);
  assert.ok(Math.abs(lengthOf(cut(line, on.along, lengthOf(line))) - 50) < 2);
});

// ---- Loja de verdad ---------------------------------------------------------------------
const { STREETS } = await import("./tiles.ts");
const loja = new Streets(
  JSON.parse(
    readFileSync(new URL(`../../../apps/portal/public/calles/${STREETS}.json`, import.meta.url)),
  ),
);
const pirata = [-79.2048166, -3.9944048];
const tamal = [-79.204208, -3.9945731];

test("en Loja, del 9 al 10 de la ruta Norte", () => {
  const foot = loja.find(pirata, tamal, "foot");
  assert.ok(foot.meters > 70 && foot.meters < 130, `${foot.meters}`);
  // 18 de Noviembre va en un solo sentido: en vehículo hay que rodear.
  const car = loja.find(pirata, tamal, "car");
  assert.ok(car.meters > 350 && car.meters < 600, `${car.meters}`);
  for (const { line } of [foot, car])
    for (let i = 1; i < line.length; i++)
      assert.ok(metersBetween(line[i - 1], line[i]) < 400, "no salta de una calle a otra");
});
