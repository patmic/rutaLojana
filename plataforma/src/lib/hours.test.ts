import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStatus } from './hours.ts';

// Loja is UTC-5 all year. 2026-12-21 is a Monday.
const at = (day: number, time: string) => Date.parse(`2026-12-${day}T${time}:00-05:00`);
const TAMAL = ['Mo-Fr 08:00-20:30', 'Sa 08:00-12:00', 'Sa 15:30-20:00', 'Su 08:00-12:00'];
const BALCON = ['Tu-Sa 09:00-23:00', 'Su 09:00-21:00'];

test('open now says when it closes', () => {
  assert.deepEqual(openStatus(TAMAL, at(21, '10:00')), { open: true, label: 'Abierto ahora · cierra a las 20:30' });
  assert.equal(openStatus(TAMAL, at(21, '08:00'))!.open, true);
  assert.equal(openStatus(TAMAL, at(21, '20:30'))!.open, false);
});

test('closed says when it opens: later today, tomorrow or a named day', () => {
  assert.equal(openStatus(TAMAL, at(26, '13:00'))!.label, 'Cerrado ahora · abre a las 15:30');
  assert.equal(openStatus(TAMAL, at(21, '22:00'))!.label, 'Cerrado ahora · abre mañana a las 8:00');
  assert.equal(openStatus(BALCON, at(27, '22:00'))!.label, 'Cerrado ahora · abre el martes a las 9:00');
});

test('a business open all day says so, and unknown hours say nothing', () => {
  assert.deepEqual(openStatus(['Mo-Su 00:00-23:59'], at(23, '03:00')), { open: true, label: 'Abierto las 24 horas' });
  assert.equal(openStatus([], at(23, '03:00')), undefined);
});

test('a night that ends after midnight still counts the next morning', () => {
  assert.deepEqual(openStatus(['Fr 20:00-02:00'], at(26, '01:00')), { open: true, label: 'Abierto ahora · cierra a las 2:00' });
  assert.equal(openStatus(['Fr 20:00-02:00'], at(26, '02:00'))!.open, false);
});
