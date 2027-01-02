import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastDiff } from './forecastDiff.js';

const diff = (type, planned, actual, closed = false) =>
  forecastDiff({ type, planned, actual, closed });

test('lo pendiente sale en negativo y lo que sobra en positivo', () => {
  assert.equal(diff('expense', 800, 0), -800);
  assert.equal(diff('expense', 100, 60, true), 40);
  assert.equal(diff('saving', 400, 0), -400);
  assert.equal(diff('income', 2000, 0), -2000);
  assert.equal(diff('income', 2000, 2100), 100);
});

test('pasarse de un gasto es negativo, abierto o cerrado el mes', () => {
  assert.equal(diff('expense', 100, 150), -50);
  assert.equal(diff('expense', 100, 150, true), -50);
});

test('un gasto clavado da 0, nunca -0', () => {
  assert.ok(Object.is(diff('expense', 38, 38), 0));
});

test('un importe previsto negativo resta', () => {
  assert.equal(diff('saving', -600, 0), -600);
  assert.equal(diff('income', -80, 2400), -80);
});
