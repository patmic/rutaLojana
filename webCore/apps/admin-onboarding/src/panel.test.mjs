// La lógica del salón, la cuenta y los avisos, sin navegador. Se corre con `pnpm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "./csv.ts";
import { applyMoves, emptyBoard, nextStep, toMake, turnedLate, watchBoard } from "./board.ts";
import { billsFor, floorOf, promoDiscount, settle, splitBill, sum, withoutTable } from "./floor.ts";
import { readTable } from "../../../packages/site-kit/src/qr.ts";
import { addMonths, periodText, unpaidMonths } from "./months.ts";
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

test("pagar no desocupa la mesa: se pregunta cuando ya dio tiempo de comer e irse", () => {
  const ate = (delivered, paid, extra = {}) =>
    order({
      status: "paid",
      kitchen_status: "delivered",
      still_seated: true,
      delivered_at: at(delivered),
      paid_at: at(paid),
      ...extra,
    });
  const table = (...list) => floorOf(areas, list, [], NOW)[0].tables[0];
  assert.equal(table(ate(-5, -40)).state, "busy", "pagó antes de comer");
  assert.equal(table(ate(-5, -40)).gone, false);
  assert.equal(table(ate(-40, -2)).gone, false, "recién paga");
  assert.equal(table(ate(-40, -12)).gone, true);
  assert.equal(table(ate(-40, -12), order()).gone, false, "pidieron algo más");
  const unpaid = { kitchen_status: "delivered", delivered_at: at(-35) };
  assert.equal(table(order(unpaid)).eating, at(-35));
  assert.equal(table(order(unpaid), order()).eating, undefined, "falta servirles");
  assert.equal(table(ate(-40, -12)).eating, undefined);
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
  const all = { product_ids: [], one_unit: false };
  const bill = [{ total: 11.75, discount: 0, items: [] }];
  assert.equal(promoDiscount({ ...all, kind: "percentage", discount_value: 15 }, bill), 1.76);
  assert.equal(promoDiscount({ ...all, kind: "fixed_amount", discount_value: 20 }, bill), 11.75);
  assert.equal(promoDiscount({ ...all, kind: "two_for_one", discount_value: null }, bill), null);
  // Por plato, los mismos casos que en deal.go.
  const item = (product_id, unit_price, quantity) => ({ product_id, unit_price, quantity });
  const dishes = [
    { total: 8, discount: 0, items: [item("tamal", 2.5, 2), item("tamal", 3, 1)] },
    { total: 1.25, discount: 0, items: [item("cafe", 1.25, 1)] },
  ];
  const of = (kind, discount_value, product, one_unit) =>
    promoDiscount({ kind, discount_value, product_ids: [product], one_unit }, dishes);
  assert.equal(of("percentage", 20, "tamal", true), 0.6);
  assert.equal(of("percentage", 20, "tamal", false), 1.6);
  assert.equal(of("percentage", 100, "cafe", true), 1.25);
  assert.equal(of("fixed_amount", 2.75, "tamal", false), 7.75);
  assert.equal(of("two_for_one", null, "tamal", true), 2.5);
  assert.equal(of("two_for_one", null, "cafe", true), 0);
  assert.equal(of("percentage", 20, "cuy", true), 0);
});

test("una cuenta pagada de varias formas", () => {
  const pay = (total, cash, transfer) =>
    settle(total, [
      { method: "cash", amount: cash },
      { method: "transfer", amount: transfer },
    ]);
  assert.equal(pay(25.5, 15, 0).missing, 10.5);
  assert.deepEqual(
    pay(25.5, 15, 10.5).parts.map((p) => p.amount),
    [15, 10.5],
  );
  // Da un billete de 20 cuando le tocaban 15: el vuelto sale del efectivo.
  const extra = pay(25.5, 20, 10.5);
  assert.equal(extra.change, 5);
  assert.deepEqual(
    extra.parts.map((p) => p.amount),
    [15, 10.5],
  );
  assert.equal(pay(10, 2, 11).over, 3, "de una transferencia no se da vuelto");
});

const dish = (name, quantity = 1, extra = {}) => ({
  item_id: name,
  product_id: name,
  name,
  quantity,
  options: [],
  note: "",
  ...extra,
});

test("la cocina se entera de lo que cambia o se cancela después de empezar", () => {
  const o = order({ kitchen_status: "preparing", items: [dish("Cecina", 2)], notes: "" });
  let board = watchBoard(emptyBoard, [o], NOW);
  assert.deepEqual(board.alerts, []);
  const less = { ...o, items: [dish("Cecina", 1)] };
  board = watchBoard(board, [less], NOW);
  assert.deepEqual(board.alerts[0].lines, ["Ya no: 2 × Cecina", "Ahora: 1 × Cecina"]);
  // Guardado y vuelto a abrir, sigue ahí hasta que alguien lo lea.
  board = watchBoard(JSON.parse(JSON.stringify(board)), [less], NOW);
  assert.equal(board.alerts.length, 1);
  board = watchBoard(board, [{ ...less, status: "cancelled", cancel_reason: "Demora" }], NOW);
  assert.deepEqual(
    board.alerts.map((a) => [a.kind, a.reason]),
    [["cancelled", "Demora"]],
  );
  // Lo que todavía no empieza se lee al prepararlo, sin interrumpir.
  const queued = order({ items: [dish("Humita")], notes: "" });
  board = watchBoard(watchBoard(emptyBoard, [queued], NOW), [{ ...queued, notes: "Sin sal" }], NOW);
  assert.deepEqual(board.alerts, []);
});

test("avisa una vez que un pedido va tarde", () => {
  const o = order({ items: [dish("Repe")], notes: "", ready_by: at(-1) });
  const board = watchBoard(emptyBoard, [o], NOW);
  assert.equal(turnedLate(board, [o], NOW).length, 1);
  board.seen[o.order_id].late = true;
  assert.equal(turnedLate(watchBoard(board, [o], NOW), [o], NOW).length, 0);
});

test("suma los tamales sin importar con qué van, y respeta lo tocado sin internet", () => {
  const list = [
    order({ items: [dish("Tamal", 2), dish("Café")] }),
    order({ items: [dish("Tamal", 3, { options: [{ group: "Con", choice: "ají", price: 0 }] })] }),
    order({ items: [dish("Tamal", 9)], kitchen_status: "ready" }),
  ];
  const [first] = toMake(list, NOW);
  assert.deepEqual([first.name, first.quantity], ["Tamal", 5]);
  assert.deepEqual(first.ways, [{ name: "ají", quantity: 3 }]);
  assert.deepEqual(
    [nextStep("queued", "ready"), nextStep("preparing", "ready"), nextStep("ready", "queued")],
    ["preparing", "ready", "preparing"],
    "de a un paso, como lo pide el servidor",
  );
  const moved = applyMoves(list, { [list[0].order_id]: "ready" });
  assert.equal(moved[0].kitchen_status, "ready");
  assert.equal(
    applyMoves([{ ...list[0], status: "cancelled" }], { [list[0].order_id]: "ready" })[0]
      .kitchen_status,
    "queued",
  );
});

test("cada puesto se entera solo de lo suyo", () => {
  const tunes = (was, now, who) => orderNews(was, now, [who].flat()).map(([tune]) => tune);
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
  const pickup = { ...cooking, mode: "pickup", table_label: null };
  assert.deepEqual(
    tunes([pickup], [{ ...pickup, kitchen_status: "ready" }], "despacho"),
    ["ready"],
    "quien entrega en el mostrador sabe que ya está",
  );
  assert.deepEqual(tunes([cooking], [ready], "despacho"), [], "lo de las mesas lo lleva el mesero");
  assert.deepEqual(
    tunes([waiting], [{ ...waiting, status: "cancelled", cancel_reason: "" }], "despacho"),
    ["cancelled"],
    "el cliente se arrepintió",
  );
  assert.deepEqual(
    tunes([waiting], [cooking], ["recepcion", "cocina"]),
    ["new"],
    "también el otro",
  );
});

test("el archivo para Excel no ejecuta fórmulas y respeta comas y comillas", () => {
  assert.equal(
    toCsv([["a;b", 'di "hola"', 2.5, "=1+1", "-3"]]),
    `"a;b";"di ""hola""";2,5;'=1+1;'-3`,
  );
});

test("meses: un 31 no salta febrero y el texto dice qué paga", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2027-12-01", 1), "2028-01-01");
  assert.equal(addMonths("2027-03-01", -1), "2027-02-01");
  assert.equal(periodText("2027-01-01", "2027-02-01"), "enero de 2027");
  assert.equal(periodText("2027-01-01", "2027-04-01"), "enero a marzo de 2027");
  assert.equal(periodText("2026-12-01", "2027-02-01"), "diciembre de 2026 a enero de 2027");
  assert.equal(periodText("2027-01-15", "2027-02-15"), "15 ene 2027 al 14 feb 2027");
});

test("meses sin pagar: primero lo atrasado, y lo anulado vuelve a deberse", () => {
  const pay = (covers_from, covers_until, voided_at = null) => ({
    covers_from,
    covers_until,
    voided_at,
  });
  const froms = (payments) =>
    unpaidMonths("2027-01-01", payments, 3).map((m) => m.from.slice(0, 7));
  assert.deepEqual(froms([]), ["2027-01", "2027-02", "2027-03"]);
  assert.deepEqual(froms([pay("2027-01-01", "2027-03-01")]), ["2027-03", "2027-04", "2027-05"]);
  assert.deepEqual(froms([pay("2027-02-01", "2027-03-01")]), ["2027-01", "2027-03", "2027-04"]);
  assert.deepEqual(froms([pay("2027-01-01", "2027-02-01", "2027-01-05")])[0], "2027-01");
  // La apertura no cubre ningún mes.
  assert.deepEqual(froms([pay(null, null)])[0], "2027-01");
});

test("el letrero de la mesa: local, mesa, y solo de este negocio", () => {
  const read = (url) => readTable(url, "tamal-lojano");
  const site = "https://ruta.test/n/tamal-lojano";
  assert.deepEqual(read(`${site}?local=abc&mesa=Mesa%203`), { table: "Mesa 3", place: "abc" });
  // La app pudo mudarse de dirección, o el negocio tener la suya.
  assert.deepEqual(read("http://tamal-lojano.localhost:4000/?mesa=5"), { table: "5", place: null });
  assert.equal(read(site), null, "el de la carta no dice mesa");
  assert.equal(read("https://ruta.test/n/el-fogon?mesa=5"), null, "otro negocio");
  assert.equal(read("RUTALOJANA:123456"), null);
  assert.equal(read("hola"), null);
});
