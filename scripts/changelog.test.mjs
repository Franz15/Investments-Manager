import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, changelogEntry } from './changelog.mjs';

test('agrupa los commits y calla los arreglos de lo que se estrena', () => {
  const entry = changelogEntry('1.1.0', '2026-12-31', [
    'feat(FEAT-2): mapa nuevo',
    'fix(FEAT-2): el mapa no salía',
    'fix(FIX-3): el login no entraba',
    'perf: carga más rápida',
    'chore: limpieza',
  ]);
  assert.equal(
    entry,
    '## 1.1.0 (2026-12-31)\n\n### Novedades\n\n- Mapa nuevo (FEAT-2)\n\n### Mejoras\n\n' +
      '- Carga más rápida\n\n### Arreglos\n\n- El login no entraba (FIX-3)'
  );
  assert.match(changelogEntry('1.1.1', '2026-12-31', ['chore: nada']), /Cambios internos\.$/);
});

test('la versión nueva va arriba', () => {
  const first = addEntry('', '## 1.0.0');
  assert.equal(addEntry(first, '## 1.1.0'), '# Cambios\n\n## 1.1.0\n\n## 1.0.0\n');
});
