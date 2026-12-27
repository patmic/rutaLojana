import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekFrom, weekOpeningHours, weekRows } from './week.ts';
import { openStatus } from './hours.ts';
import { parsePhone, showPhone } from './phone.ts';

test('a week survives the trip to schema.org hours and back', () => {
  const rows = ['Mo-Fr 08:00-20:30', 'Sa 08:00-12:00', 'Sa 15:30-20:00', 'Su 08:00-12:00'];
  const week = weekFrom(rows)!;
  assert.deepEqual(weekOpeningHours(week), rows);
  assert.deepEqual(weekRows(week), [
    { days: 'Lunes a viernes', time: '8:00 – 20:30' },
    { days: 'Sábado', time: '8:00 – 12:00 y 15:30 – 20:00' },
    { days: 'Domingo', time: '8:00 – 12:00' },
  ]);
});

test('closed days, pairs of days and 24 hours read naturally', () => {
  const day = [{ from: '09:00', to: '23:00' }];
  assert.deepEqual(weekRows([[], [], day, day, day, day, []]).map((r) => `${r.days}: ${r.time}`), ['Lunes y martes: Cerrado', 'Miércoles a sábado: 9:00 – 23:00', 'Domingo: Cerrado']);
  const always = Array.from({ length: 7 }, () => [{ from: '00:00', to: '00:00' }]);
  assert.deepEqual(weekRows(always), [{ days: 'Todos los días', time: '24 horas' }]);
  assert.equal(openStatus(weekOpeningHours(always), Date.now())?.label, 'Abierto las 24 horas');
  assert.equal(weekFrom([]), undefined);
});

test('phones are read however they are typed', () => {
  for (const typed of ['0990064111', '099 006 4111', '+593 99 006 4111', '593990064111', '00593990064111']) assert.equal(parsePhone(typed), '+593990064111');
  assert.equal(parsePhone('07-257-5603'), '+59372575603');
  assert.equal(showPhone('+593990064111'), '099 006 4111');
  assert.equal(showPhone('+59372575603'), '07 257 5603');
  for (const wrong of ['', '257 5603', '09900641', '099006411112', '099006411a']) assert.equal(parsePhone(wrong), undefined);
});
