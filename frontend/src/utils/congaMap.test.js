import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanedRuns, traceRegion, vacuumColor } from './congaMap.js';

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

test('lo aspirado no se confunde con el azul de lo fregado', () => {
  const mop = '#3b82f6';
  // Colores que ofrece el perfil
  for (const blue of ['#3b82f6', '#06b6d4', '#6366f1', '#8b5cf6']) {
    assert.equal(vacuumColor(blue, mop), '#c9961a', blue);
  }
  for (const other of ['#c9961a', '#ec4899', '#10b981', '#ef4444', '#84cc16', '#6b7280']) {
    assert.equal(vacuumColor(other, mop), other);
  }
});

test('el trazo de lo limpio deja fuera los desplazamientos', () => {
  const cleaned = (x) => (x >= 20 && x < 40) || (x >= 60 && x < 95);
  const points = Array.from({ length: 100 }, (_, x) => [x, 0, cleaned(x) ? 1 : 0]);
  const spans = (runs) => runs.map((run) => [run[0][0], run.at(-1)[0]]);
  assert.deepEqual(spans(cleanedRuns(points)), [
    [20, 39],
    [60, 94],
  ]);
  // En marcha, el último tramo llega hasta el robot aunque el mapa aún no lo confirme
  assert.deepEqual(spans(cleanedRuns(points, 15)).at(-1), [60, 99]);
  assert.deepEqual(cleanedRuns([[0, 0, 0]], 15), []);
});
