import { describe, it, expect } from 'vitest';
import { createStrokes, waterInUse } from '../services/congaStrokes.js';

const setup = () => {
  let time = 1e12;
  const strokes = createStrokes(() => time);
  let snapshot;
  let trail = [];
  return {
    strokes,
    wait: (hours) => (time += hours * 3_600_000),
    state: (state, { water = 'Off', ...rest } = {}) => {
      const next = { prefs: { water }, state: { state, ...rest } };
      if (state === 'cleaning' && snapshot?.state.state === 'docked') trail = [];
      strokes.update(snapshot?.state.state, next);
      snapshot = next;
    },
    go: (...points) => {
      for (const point of points) {
        trail = [...trail, point];
        strokes.add(snapshot, trail);
      }
    },
    summary: () => strokes.list().map(({ water, pass, points }) => [water, pass, points.length]),
  };
};

describe('trazos de la limpieza', () => {
  it('cambiar los ajustes no repinta lo ya limpio', () => {
    const { state, go, summary } = setup();
    state('docked');
    state('cleaning', { water: 'Bajo' });
    go([0, 0], [1, 0]);
    state('docked', { water: 'Bajo' });
    state('docked', { water: 'Off' }); // elige solo aspirar para la siguiente
    expect(summary()).toEqual([['Bajo', 1, 2]]);

    state('cleaning', { water: 'Off' });
    go([5, 5], [6, 5]);
    expect(summary()).toEqual([
      ['Bajo', 1, 2],
      [null, 1, 2],
    ]);
  });

  it('un cambio a mitad empieza trazo nuevo, unido al anterior', () => {
    const { state, go, strokes } = setup();
    state('docked');
    state('cleaning');
    go([0, 0], [1, 0]);
    state('cleaning', { water: 'Medio' });
    go([2, 0]);
    expect(strokes.list().map((s) => [s.water, s.points.map(([x]) => x)])).toEqual([
      [null, [0, 1]],
      ['Medio', [1, 2]],
    ]);
  });

  it('separa la segunda pasada y no hereda el aviso de la limpieza anterior', () => {
    const { state, go, summary } = setup();
    state('docked');
    state('cleaning', { repeat_clean: 0 });
    go([0, 0], [1, 0]);
    state('cleaning', { repeat_clean: 1 });
    go([0, 1], [0, 1.01], [1, 1]); // el segundo punto es casi parado: no suma
    expect(summary()).toEqual([
      [null, 1, 2],
      [null, 2, 3],
    ]);
    state('docked', { repeat_clean: 1 });
    state('cleaning', { repeat_clean: 1 });
    go([5, 5]);
    expect(summary().at(-1)).toEqual([null, 1, 1]);
  });

  it('olvida lo limpiado hace más de 4 horas o en otro mapa', () => {
    const { state, go, wait, summary } = setup();
    state('docked', { map_head_id: 1 });
    state('cleaning', { map_head_id: 1 });
    go([0, 0]);
    wait(5);
    expect(summary()).toEqual([]);
    state('docked', { map_head_id: 1 });
    state('cleaning', { map_head_id: 1 });
    go([1, 1]);
    expect(summary()).toHaveLength(1);
    state('docked', { map_head_id: 2 });
    expect(summary()).toEqual([]);
  });

  it('distingue lo limpio de los desplazamientos con las casillas del robot', () => {
    const { state, go, strokes } = setup();
    const map = (cells) => ({
      rooms: [{ id: 10 }],
      bbox: [0, 0, 10, 1],
      world: { min_x: 0, min_y: 0, res: 1 },
      cells_b64: Buffer.from(cells).toString('base64'),
    });
    const flags = () => strokes.list()[0].points.map((p) => p[2]);
    state('docked');
    state('cleaning');
    go([0.5, 0.5], [2.5, 0.5], [8.5, 0.5]);
    strokes.confirm(map(Array(10).fill(10)));
    expect(flags()).toEqual([1, 1, 1]); // aún no marca nada: vale todo
    strokes.confirm(map([10, 10, 10, 10, 10, 10, 10, 10, 60, 60]));
    expect(flags()).toEqual([0, 0, 1]);
    strokes.confirm(map(Array(10).fill(10))); // al acabar borra las marcas: se conserva
    expect(flags()).toEqual([0, 0, 1]);
    go([9.5, 0.5]); // el final llega sin mapa que lo confirme
    expect(flags()).toEqual([0, 0, 1, 0]);
    state('docked');
    expect(flags()).toEqual([0, 0, 1, 1]);
  });

  it('acota los puntos guardados', () => {
    const { state, go, strokes } = setup();
    state('docked');
    state('cleaning');
    go(...Array.from({ length: 6000 }, (_, i) => [i, 0]));
    const points = strokes.list().flatMap((s) => s.points);
    expect(points.length).toBeLessThanOrEqual(2500);
    expect(points.at(-1)[0]).toBe(5999);
  });

  it('sin mopa no friega', () => {
    expect(waterInUse({ prefs: { water: 'Alto' }, state: { fault: 0 } })).toBe('Alto');
    expect(waterInUse({ prefs: { water: 'Alto' }, state: { fault: 522 } })).toBeNull();
    expect(waterInUse({ prefs: { water: 'Off' }, state: {} })).toBeNull();
    expect(waterInUse(null)).toBeNull();
  });
});
