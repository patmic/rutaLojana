import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueAt, makeCode, parseCode, queues, toPrepare } from './board.ts';
import { createOrder, setStatus, type Delivery, type Order } from './rules.ts';

const loja = (t: string, day = 21) => Date.parse(`2026-12-${day}T${t}:00-05:00`);
let n = 0;
const order = (at: string, time = '', lines = [{ name: 'Cecina', choice: '', qty: 1 }]): Order =>
  createOrder({ id: `o${++n}`, code: 'K7P4', tenant: 't', customer: `C${n}`, note: '', delivery: { mode: 'retirar', time, address: '', place: '' } satisfies Delivery, lines, now: loja(at) });
const mark = (o: Order, s: 'listo' | 'entregado' | 'cancelado', at: string) => {
  const r = setStatus(o, s, loja(at));
  assert.ok(r.ok);
  return r.value;
};

test('codes are 4 characters that cannot be confused when read aloud or typed', () => {
  for (let i = 0; i < 300; i++) assert.match(makeCode(), /^[BCDFGHJKLMNPQRSTVWXZ2-9]{4}$/);
  assert.ok(new Set(Array.from({ length: 200 }, makeCode)).size > 190);
});

test('parseCode forgives how people type it and rejects the rest', () => {
  for (const t of ['k7p4', ' K7P4 ', '#k7-p4', 'k7 p4']) assert.equal(parseCode(t), 'K7P4', t);
  for (const t of ['', 'K7P', 'K7P44', undefined, 5, 'A7P4', 'K1P4']) assert.equal(parseCode(t), undefined, String(t));
});

test('an order is due at the asked time, or as soon as it arrives', () => {
  assert.equal(dueAt(order('18:00')), loja('18:00'));
  assert.equal(dueAt(order('18:00', '19:30')), loja('19:30'));
  assert.equal(dueAt(order('23:40', '00:20')), loja('00:20', 22)); // past midnight is tomorrow
});

test('queues put what is due first on top and separate ready from closed', () => {
  const later = order('18:00', '20:00');
  const now = order('18:20');
  const ready = mark(order('17:00'), 'listo', '18:10');
  const gone = mark(order('16:00'), 'entregado', '17:00');
  const off = mark(order('16:30'), 'cancelado', '17:30');
  const q = queues([later, gone, ready, now, off]);
  assert.deepEqual(q.nuevos.map((o) => o.id), [now.id, later.id]);
  assert.deepEqual(q.listos.map((o) => o.id), [ready.id]);
  assert.deepEqual(q.cerrados.map((o) => o.id), [off.id, gone.id]); // last closed first
});

test('toPrepare adds up equal dishes of orders not ready yet, options apart', () => {
  const a = order('18:00', '', [{ name: 'Cecina', choice: '', qty: 2 }, { name: 'Lomo', choice: 'Medio', qty: 1 }]);
  const b = order('18:05', '', [{ name: 'Cecina', choice: '', qty: 3 }, { name: 'Lomo', choice: 'A punto', qty: 1 }]);
  const done = mark(order('18:06', '', [{ name: 'Cecina', choice: '', qty: 9 }]), 'listo', '18:20');
  assert.deepEqual(toPrepare([a, b, done]), [
    { name: 'Cecina', choice: '', qty: 5 },
    { name: 'Lomo', choice: 'Medio', qty: 1 },
    { name: 'Lomo', choice: 'A punto', qty: 1 },
  ]);
});
