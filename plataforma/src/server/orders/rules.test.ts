import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_TTL_MS,
  addRound,
  createOrder,
  isLocked,
  describeDelivery,
  parseCustomer,
  parseDelivery,
  parseLines,
  setStatus,
  type MenuItem,
} from './rules.ts';

const MENU: MenuItem[] = [
  { name: 'Corte grueso a la brasa', available: true, options: [{ label: 'Término', choices: ['A punto', 'Medio'] }] },
  { name: 'Mojito', available: true, options: [] },
  { name: 'Frappé', available: false, options: [] },
];
const T0 = Date.UTC(2026, 11, 21, 18, 0);

const order = () => {
  const lines = parseLines(MENU, [{ name: 'Mojito', choices: [], qty: 2 }]);
  assert.ok(lines.ok);
  return createOrder({ id: 'abc', tenant: 'carbonero-mirador', customer: 'Ana', note: '', lines: lines.value, now: T0 });
};

test('parseLines builds the option text from the menu and keeps quantities', () => {
  const r = parseLines(MENU, [{ name: 'Corte grueso a la brasa', choices: ['Medio'], qty: 1 }]);
  assert.deepEqual(r, { ok: true, value: [{ name: 'Corte grueso a la brasa', choice: 'Término: Medio', qty: 1 }] });
});

test('parseLines rejects items, options and quantities the menu does not allow', () => {
  const cases: unknown[] = [
    [],
    [{ name: 'Langosta', choices: [], qty: 1 }],
    [{ name: 'Frappé', choices: [], qty: 1 }],
    [{ name: 'Corte grueso a la brasa', choices: ['Crudo'], qty: 1 }],
    [{ name: 'Corte grueso a la brasa', choices: [], qty: 1 }],
    [{ name: 'Mojito', choices: [], qty: 0 }],
    [{ name: 'Mojito', choices: [], qty: 21 }],
    [{ name: 'Mojito', choices: [], qty: 1.5 }],
    Array.from({ length: 31 }, () => ({ name: 'Mojito', choices: [], qty: 1 })),
    'not a list',
  ];
  for (const input of cases) assert.equal(parseLines(MENU, input).ok, false, JSON.stringify(input).slice(0, 60));
});

test('parseCustomer trims the name and requires it, note is optional and short', () => {
  assert.deepEqual(parseCustomer('  Ana ', ' sin ají '), { ok: true, value: { customer: 'Ana', note: 'sin ají' } });
  assert.equal(parseCustomer('   ', '').ok, false);
  assert.equal(parseCustomer('x'.repeat(41), '').ok, false);
  assert.equal(parseCustomer('Ana', 'x'.repeat(201)).ok, false);
});

test('createOrder starts with part 1, no state, a creation event and a 12 h lock time', () => {
  const o = order();
  assert.equal(o.status, null);
  assert.equal(o.rounds.length, 1);
  assert.deepEqual(o.rounds[0], { n: 1, at: T0, lines: [{ name: 'Mojito', choice: '', qty: 2 }] });
  assert.deepEqual(o.events, [{ at: T0, kind: 'creado' }]);
  assert.equal(o.expiresAt, T0 + ORDER_TTL_MS);
  assert.equal(ORDER_TTL_MS, 12 * 60 * 60 * 1000);
});

test('addRound appends part 2 with its time while the order has no state', () => {
  const lines = parseLines(MENU, [{ name: 'Corte grueso a la brasa', choices: ['A punto'], qty: 1 }]);
  assert.ok(lines.ok);
  const r = addRound(order(), lines.value, T0 + 60_000);
  assert.ok(r.ok);
  assert.deepEqual(r.value.rounds[1], { n: 2, at: T0 + 60_000, lines: [{ name: 'Corte grueso a la brasa', choice: 'Término: A punto', qty: 1 }] });
  assert.deepEqual(r.value.events.at(-1), { at: T0 + 60_000, kind: 'agregado', detail: 'Parte 2' });
});

test('setStatus marks the whole order with one of exactly three states and logs the time', () => {
  for (const s of ['listo', 'entregado', 'cancelado'] as const) {
    const r = setStatus(order(), s, T0 + 5_000);
    assert.ok(r.ok);
    assert.equal(r.value.status, s);
    assert.deepEqual(r.value.events.at(-1), { at: T0 + 5_000, kind: s });
  }
  assert.equal(setStatus(order(), 'pagado' as never, T0).ok, false);
});

test('a state can be switched (each change logged) but blocks adding items', () => {
  const listo = setStatus(order(), 'listo', T0 + 1);
  assert.ok(listo.ok);
  const entregado = setStatus(listo.value, 'entregado', T0 + 2);
  assert.ok(entregado.ok);
  assert.deepEqual(entregado.value.events.map((e) => e.kind), ['creado', 'listo', 'entregado']);
  const lines = parseLines(MENU, [{ name: 'Mojito', choices: [], qty: 1 }]);
  assert.ok(lines.ok);
  assert.equal(addRound(entregado.value, lines.value, T0 + 3).ok, false);
});

test('after 12 hours the order is locked: no items, no state changes', () => {
  const late = T0 + ORDER_TTL_MS;
  const o = order();
  assert.equal(isLocked(o, late - 1), false);
  assert.equal(isLocked(o, late), true);
  const lines = parseLines(MENU, [{ name: 'Mojito', choices: [], qty: 1 }]);
  assert.ok(lines.ok);
  assert.equal(addRound(o, lines.value, late).ok, false);
  assert.equal(setStatus(o, 'listo', late).ok, false);
});

const WAYS = { modes: ['retirar', 'servirse', 'domicilio'] as const, places: [] as string[] };

test('parseDelivery accepts the modes the business offers, now or at a time', () => {
  assert.deepEqual(parseDelivery(WAYS, { mode: 'retirar', time: '19:30' }), { ok: true, value: { mode: 'retirar', time: '19:30', address: '', place: '' } });
  assert.deepEqual(parseDelivery(WAYS, { mode: 'servirse', time: '' }), { ok: true, value: { mode: 'servirse', time: '', address: '', place: '' } });
  for (const bad of [undefined, 'retirar', {}, { mode: 'dron', time: '' }, { mode: 'retirar', time: '25:00' }, { mode: 'retirar', time: 'luego' }])
    assert.equal(parseDelivery(WAYS, bad).ok, false, JSON.stringify(bad));
  assert.equal(parseDelivery({ modes: ['retirar', 'servirse'], places: [] }, { mode: 'domicilio', time: '', address: 'Bolívar y Rocafuerte' }).ok, false);
});

test('parseDelivery needs an address only for home delivery', () => {
  const ok = parseDelivery(WAYS, { mode: 'domicilio', time: '', address: ' Bolívar y Rocafuerte ' });
  assert.ok(ok.ok);
  assert.equal(ok.value.address, 'Bolívar y Rocafuerte');
  for (const address of [undefined, '   ', 'x'.repeat(161)]) assert.equal(parseDelivery(WAYS, { mode: 'domicilio', time: '', address }).ok, false);
  const pickup = parseDelivery(WAYS, { mode: 'retirar', time: '', address: 'Bolívar y Rocafuerte' });
  assert.ok(pickup.ok);
  assert.equal(pickup.value.address, '');
});

test('parseDelivery asks which branch when the business has several', () => {
  const two = { modes: WAYS.modes, places: ['Local 1', 'Local 2'] };
  assert.equal(parseDelivery(two, { mode: 'retirar', time: '' }).ok, false);
  const r = parseDelivery(two, { mode: 'retirar', time: '', place: 'Local 2' });
  assert.ok(r.ok);
  assert.equal(r.value.place, 'Local 2');
});

test('describeDelivery reads as a sentence', () => {
  assert.equal(describeDelivery({ mode: 'retirar', time: '19:30', address: '', place: 'Local 2' }), 'para retirar en Local 2 a las 19:30');
  assert.equal(describeDelivery({ mode: 'domicilio', time: '', address: 'Bolívar', place: '' }), 'a domicilio, lo antes posible');
});
