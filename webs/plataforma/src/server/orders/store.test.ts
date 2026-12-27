import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The store opens its database lazily, so DATA_DIR must point at a scratch folder before the import.
const dir = mkdtempSync(join(tmpdir(), 'orders-'));
process.env.DATA_DIR = dir;
const { closeStore, findByCode, findOrder, insertOrder, isStaffKey, newOrderId, openOrders, saveOrder, staffKey } = await import('./store.ts');
const { createOrder, setStatus } = await import('./rules.ts');

test('a sheet is found only through its own business', () => {
  const order = createOrder({ id: newOrderId(), tenant: 'negocio-a', customer: 'Ana', note: '', lines: [{ name: 'Mojito', choice: '', qty: 1 }], now: Date.now() });
  insertOrder(order);
  assert.equal(findOrder('negocio-a', order.id)?.customer, 'Ana');
  assert.equal(findOrder('negocio-b', order.id), undefined);
});

test('saving keeps every logged change', () => {
  let order = createOrder({ id: newOrderId(), tenant: 'negocio-a', customer: 'Luis', note: '', lines: [{ name: 'Mojito', choice: '', qty: 1 }], now: Date.now() });
  insertOrder(order);
  for (const s of ['listo', 'entregado', 'cancelado'] as const) {
    const r = setStatus(findOrder('negocio-a', order.id)!, s, Date.now());
    assert.ok(r.ok);
    saveOrder(r.value);
    order = r.value;
  }
  assert.deepEqual(findOrder('negocio-a', order.id)!.events.map((e) => e.kind), ['creado', 'listo', 'entregado', 'cancelado']);
});

test('sheets closed more than 30 days ago are deleted when a new order arrives', () => {
  const lines = [{ name: 'Mojito', choice: '', qty: 1 }];
  const old = createOrder({ id: newOrderId(), tenant: 'negocio-a', customer: 'Vieja', note: '', lines, now: Date.now() - 32 * 24 * 3600_000 });
  insertOrder(old);
  assert.ok(findOrder('negocio-a', old.id));
  insertOrder(createOrder({ id: newOrderId(), tenant: 'negocio-a', customer: 'Nueva', note: '', lines, now: Date.now() }));
  assert.equal(findOrder('negocio-a', old.id), undefined);
});

const sheet = (tenant: string, code: string, now = Date.now()) =>
  createOrder({ id: newOrderId(), code, tenant, customer: code, note: '', lines: [{ name: 'Mojito', choice: '', qty: 1 }], now });

test('a code finds the open order of its own business only', () => {
  const o = sheet('negocio-c', 'K7P4');
  insertOrder(o);
  insertOrder(sheet('negocio-c', 'B2B2', Date.now() - 13 * 3600_000)); // already closed
  assert.equal(findByCode('negocio-c', 'K7P4')?.id, o.id);
  assert.equal(findByCode('negocio-d', 'K7P4'), undefined);
  assert.equal(findByCode('negocio-c', 'B2B2'), undefined);
});

test('the staff list holds the open orders of one business', () => {
  insertOrder(sheet('negocio-e', 'C3C3'));
  insertOrder(sheet('negocio-e', 'D4D4', Date.now() - 13 * 3600_000));
  insertOrder(sheet('negocio-f', 'F5F5'));
  assert.deepEqual(openOrders('negocio-e').map((o) => o.code), ['C3C3']);
});

test('each business has its own lasting staff key', () => {
  const key = staffKey('negocio-a');
  assert.match(key, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(staffKey('negocio-a'), key);
  assert.notEqual(staffKey('negocio-b'), key);
  assert.equal(isStaffKey('negocio-a', key), true);
  for (const bad of [staffKey('negocio-b'), '', key.slice(0, 21), undefined]) assert.equal(isStaffKey('negocio-a', bad), false);
});

test('ids are 22 URL-safe characters and do not repeat', () => {
  const ids = new Set(Array.from({ length: 1000 }, newOrderId));
  assert.equal(ids.size, 1000);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});

test.after(() => {
  closeStore();
  rmSync(dir, { recursive: true, force: true });
});
