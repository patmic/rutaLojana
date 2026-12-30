// La lógica del salón, la cuenta y los avisos, sin navegador. Se corre con `pnpm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "./csv.ts";
import { billsFor, floorOf, promoDiscount, splitBill, sum, withoutTable } from "./floor.ts";
import { orderNews } from "./news.ts";

const NOW = Date.parse("2026-12-30T18:00:00-05:00");
const at = (minutes) => new Date(NOW + minutes * 60_000).toISOString();
const table = (label) => ({ table_id: `id-${label}`, label, seats: 4, is_active: true });
const areas = [
  { area_id: "a", name: "Salón", location_id: null, tables: ["Mesa 1", "Mesa 2"].map(table) },
];
let n = 0;
const order = (extra = {}) => ({
  order_id: `o${++n}`,
  order_number: n,
  status: "confirmed",
  kitchen_status: "queued",
  mode: "dine_in",
  table_label: "Mesa 1",
  location_id: null,
  location_name: "",
  scheduled_for: null,
  created_at: at(-20),
  total: 5,
  call: null,
  ...extra,
});
const booking = (extra = {}) => ({
  reservation_id: "r",
  table_id: "id-Mesa 1",
  status: "confirmed",
  reserved_for: at(60),
  ends_at: at(120),
  location_name: "",
  ...extra,
});
const state = (orders, reservations = [], taken) =>
  floorOf(areas, orders, reservations, NOW, taken)[0].tables[0].state;

test("una mesa dice lo más urgente", () => {
  assert.equal(state([]), "free");
  assert.equal(state([], [booking()]), "reserved");
  assert.equal(state([], [], ["id-Mesa 1"]), "reserved");
  assert.equal(state([], [booking({ status: "seated", reserved_for: at(-10) })]), "seated");
  assert.equal(state([order()]), "busy");
  assert.equal(state([order(), order({ call: "waiter" })]), "waiter");
  assert.equal(state([order({ call: "waiter" }), order({ call: "bill" })]), "bill");
});

test("lo que ya terminó o es para otro día no ocupa la mesa", () => {
  assert.equal(state([order({ status: "cancelled" })]), "free");
  assert.equal(state([order({ status: "paid", kitchen_status: "delivered" })]), "free");
  assert.equal(state([order({ status: "paid" })]), "busy", "pagó, pero falta servirle");
  assert.equal(state([order({ scheduled_for: at(300) })]), "free");
  assert.equal(state([], [booking({ reserved_for: at(400), ends_at: at(460) })]), "free");
  assert.equal(state([], [booking({ status: "seated", reserved_for: at(-900) })]), "free");
});

test("la cuenta suma solo lo que falta cobrar", () => {
  const list = [order({ total: 0.1 }), order({ total: 0.2 }), order({ total: 9, status: "paid" })];
  assert.equal(floorOf(areas, list, [], NOW)[0].tables[0].due, 0.3);
});

test("la misma mesa en otro local, o borrada del panel, no se mezcla ni se pierde", () => {
  const rooms = floorOf(
    areas,
    [order({ location_id: "norte" }), order({ table_label: "Barra" })],
    [],
    NOW,
  );
  assert.equal(rooms[0].tables[0].state, "free");
  assert.deepEqual(
    rooms
      .at(-1)
      .tables.map((t) => t.label)
      .sort(),
    ["Barra", "Mesa 1"],
  );
});

test("para llevar y sin mesa van aparte", () => {
  const list = [
    order(),
    order({ mode: "pickup", table_label: null }),
    order({ table_label: null }),
    order({ table_label: null, scheduled_for: at(600) }),
  ];
  assert.deepEqual(withoutTable(list, NOW), [list[1], list[2]]);
});

test("billetes, división y promociones", () => {
  assert.deepEqual(billsFor(17.5), [17.5, 20, 50, 100]);
  assert.deepEqual(billsFor(3.25), [3.25, 4, 5, 10, 20]);
  assert.deepEqual(billsFor(0), []);
  const { first, each } = splitBill(10, 3);
  assert.deepEqual([first, each], [3.34, 3.33]);
  assert.equal(sum([first, each, each]), 10);
  assert.equal(promoDiscount({ kind: "percentage", discount_value: 15 }, 11.75), 1.76);
  assert.equal(promoDiscount({ kind: "fixed_amount", discount_value: 20 }, 11.75), 11.75);
  assert.equal(promoDiscount({ kind: "two_for_one", discount_value: null }, 11.75), null);
});

test("cada puesto se entera solo de lo suyo", () => {
  const tunes = (was, now, who) => orderNews(was, now, who).map(([tune]) => tune);
  const waiting = order({ status: "pending" });
  const cooking = { ...waiting, status: "confirmed" };
  assert.deepEqual(tunes([], [waiting], "salon"), ["new"]);
  assert.deepEqual(tunes([], [waiting], "cocina"), [], "la cocina espera a que se confirme");
  assert.deepEqual(tunes([waiting], [cooking], "cocina"), ["new"]);
  assert.deepEqual(
    tunes([], [cooking], "cocina"),
    ["new"],
    "lo que anota el mesero ya va confirmado",
  );
  assert.deepEqual(tunes([cooking], [{ ...cooking, status: "cancelled" }], "cocina"), [
    "cancelled",
  ]);
  const ready = { ...cooking, kitchen_status: "ready" };
  assert.deepEqual(tunes([cooking], [ready], "salon"), ["ready"]);
  assert.deepEqual(tunes([cooking], [ready], "cocina"), []);
  assert.deepEqual(tunes([ready], [{ ...ready, call: "bill" }], "manager"), ["call"]);
  assert.deepEqual(tunes([ready], [{ ...ready, call: "bill" }], "recepcion"), []);
  assert.deepEqual(tunes([ready], [ready], "salon"), []);
});

test("el archivo para Excel no ejecuta fórmulas y respeta comas y comillas", () => {
  assert.equal(
    toCsv([["a;b", 'di "hola"', 2.5, "=1+1", "-3"]]),
    `"a;b";"di ""hola""";2,5;'=1+1;'-3`,
  );
});
