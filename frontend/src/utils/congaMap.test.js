import test from 'node:test';
import assert from 'node:assert/strict';
import { traceRegion } from './congaMap.js';

const trace = (rows) => {
  const width = rows[0].length;
  const cells = rows.join('');
  return traceRegion(width, rows.length, (i) => cells[i] === '#');
};
// Área con signo: los huecos restan
const area = (loops) =>
  loops.reduce(
    (total, loop) =>
      total +
      loop.reduce((sum, [x, y], i) => {
        const [nx, ny] = loop[(i + 1) % loop.length];
        return sum + (x * ny - nx * y) / 2;
      }, 0),
    0
  );

test('un rectángulo queda en cuatro esquinas', () => {
  const loops = trace(['......', '.####.', '.####.', '......']);
  assert.equal(loops.length, 1);
  assert.equal(loops[0].length, 4);
  assert.equal(area(loops), 8);
});

test('conserva los huecos', () => {
  const loops = trace(['#####', '#...#', '#...#', '#...#', '#####']);
  assert.equal(loops.length, 2);
  assert.equal(area(loops), 16);
});

test('dos regiones que se tocan en diagonal no se pierden', () => {
  const loops = trace(['##..', '##..', '..##', '..##']);
  assert.equal(area(loops), 8);
});

test('una pared en diagonal pierde los escalones', () => {
  const size = 20;
  const rows = Array.from({ length: size }, (_, y) => '#'.repeat(y + 1).padEnd(size, '.'));
  const [loop] = trace(rows);
  assert.ok(loop.length <= 6, `${loop.length} vértices`);
});

test('una pared de una celda en diagonal no desaparece', () => {
  const size = 20;
  const rows = Array.from({ length: size }, (_, y) => '.'.repeat(y) + '##' + '.'.repeat(size - y));
  assert.equal(area(trace(rows)), 40);
});

test('una mota pegada por la esquina no deforma la habitación', () => {
  const loops = trace(['.....#', '#####.', '#####.', '#####.', '#####.']);
  assert.equal(area(loops), 20);
});

test('una puerta de una celda de fondo se conserva', () => {
  const rows = Array.from({ length: 60 }, (_, y) => (y >= 20 && y < 30 ? '######' : '#####.'));
  assert.equal(area(trace(rows)), 310);
});
