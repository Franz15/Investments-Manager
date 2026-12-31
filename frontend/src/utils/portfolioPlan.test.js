import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareWithPlan,
  hasUnsavedChanges,
  indexFundCategories,
  parseAllocation,
  planContribution,
  resolveHolding,
  splitContribution,
  sumHoldings,
} from './portfolioPlan.js';

const funds = indexFundCategories([
  { isin: 'IE00BYX5NX33', category: 'Renta Variable' },
  { isin: ' FR0000989626 ', category: 'Monetarios' },
  { isin: 'LU0000000001', category: 'Mixtos' },
  { isin: null, category: 'Alternativos' },
]);
const resolve = (investment, link) => resolveHolding(investment, funds, link);
const categoriesOf = (r) => r.parts.map((p) => `${p.category} ${p.share}`);

test('el ISIN del catálogo manda sobre el tipo de la inversión', () => {
  const r = resolve({ isin: 'FR0000989626', assetClass: 'variable_income' });
  assert.deepEqual([categoriesOf(r), r.isin, r.source], [['Monetarios 1'], 'FR0000989626', 'isin']);
});

test('el ISIN se reconoce con espacios o en minúsculas', () => {
  assert.equal(resolve({ isin: ' ie00byx5nx33 ' }).isin, 'IE00BYX5NX33');
});

test('sin ISIN en el catálogo se usa el tipo, como en el Dashboard', () => {
  const cases = [
    [{ assetClass: 'variable_income' }, ['RV 1']],
    [{ assetClass: 'fixed_income', fixedIncomeSubtype: 'short' }, ['RF Corto 1']],
    [{ assetClass: 'fixed_income' }, ['RF Medio 1']],
    [{ assetClass: 'fixed_income', isAlternative: true }, ['Alternativos 1']],
    [{ assetClass: 'mixed', fixedIncomePercentage: 25 }, ['RF Medio 0.25', 'RV 0.75']],
    [{ assetClass: 'mixed', fixedIncomePercentage: 0 }, ['RV 1']],
    [{ assetClass: 'mixed', fixedIncomePercentage: 100 }, ['RF Medio 1']],
    [{}, ['RV 1']],
    // Está en el catálogo, pero su categoría no existe en la calculadora
    [{ isin: 'LU0000000001', isAlternative: true }, ['Alternativos 1']],
  ];
  cases.forEach(([investment, expected]) => {
    const r = resolve(investment);
    assert.deepEqual([categoriesOf(r), r.isin, r.source], [expected, null, 'type']);
  });
});

test('lo emparejado a mano manda sobre el ISIN', () => {
  const investment = { isin: 'FR0000989626' };
  const byFund = resolve(investment, 'fund:IE00BYX5NX33');
  assert.deepEqual([categoriesOf(byFund), byFund.isin], [['RV 1'], 'IE00BYX5NX33']);
  const byCategory = resolve(investment, 'cat:Alternativos');
  assert.deepEqual([categoriesOf(byCategory), byCategory.isin], [['Alternativos 1'], null]);
  assert.deepEqual(resolve(investment, 'none').parts, []);
});

test('si el fondo emparejado ya no está en el catálogo, vuelve al automático', () => {
  assert.equal(resolve({ isin: 'FR0000989626' }, 'fund:BORRADO').source, 'isin');
});

test('dos inversiones del mismo fondo suman y "No contar" queda fuera del total', () => {
  const totals = sumHoldings([
    { value: 600, ...resolve({ isin: 'IE00BYX5NX33' }) },
    { value: 400, ...resolve({}, 'fund:IE00BYX5NX33') },
    { value: 999, ...resolve({}, 'none') },
    { value: 1000, ...resolve({ assetClass: 'mixed', fixedIncomePercentage: 40 }) },
  ]);
  assert.deepEqual(totals, {
    byCategory: { RV: 1600, 'RF Medio': 400 },
    byIsin: { IE00BYX5NX33: 1000 },
    total: 2000,
  });
});

test('compara con el objetivo sobre el total que hay', () => {
  const rows = compareWithPlan(
    [
      { name: 'RV', weight: 25 },
      { name: 'RF Medio', weight: 75 },
      { name: 'Monetarios', weight: 0 },
    ],
    { byCategory: { RV: 3100, 'RF Medio': 6900 }, total: 10000 }
  );
  assert.deepEqual(
    rows.map((r) => [r.target, r.have, r.havePct, r.diff]),
    [
      [2500, 3100, 31, 600],
      [7500, 6900, 69, -600],
      [0, 0, 0, 0],
    ]
  );
});

test('sin nada invertido no divide entre cero', () => {
  const [row] = compareWithPlan([{ name: 'RV', weight: 100 }], sumHoldings([]));
  assert.deepEqual([row.havePct, row.target, row.diff], [0, 0, 0]);
});

const split = (amount, ...items) =>
  splitContribution(
    amount,
    items.map(([weight, have]) => ({ weight, have }))
  );

test('la aportación va solo a lo que está por debajo, en proporción a lo que falta', () => {
  // Tras aportar 1.000 hay 10.000: faltan 1.500 y 500, y al tercero le sobran 1.000
  assert.deepEqual(split(1000, [40, 2500], [20, 1500], [40, 5000]), [750, 250, 0]);
});

test('casos límite del reparto', () => {
  assert.deepEqual(split(1000), []);
  assert.deepEqual(split(0, [100, 0]), [0]);
  assert.deepEqual(split('', [100, 0]), [0]);
  assert.deepEqual(split(-5, [100, 0]), [0]);
  assert.deepEqual(split(1, [50, 0], [50, 0]), [1, 0]);
  assert.deepEqual(split(100, [1, 0], [1, 0], [1, 0]), [34, 33, 33]);
  assert.deepEqual(split(100, [0, 0], [0, 0]), [50, 50]); // sin pesos, a partes iguales
  assert.deepEqual(split(100, [100, 5000], [0, 0]), [100, 0]); // peso 0 no recibe nada
  assert.deepEqual(split(500, [50, 1000], [50, 1000]), [250, 250]); // ya equilibrada
});

test('con cualquier cartera reparte todo, sin negativos ni nada a lo que ya sobra', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 5000; n++) {
    const items = Array.from({ length: 1 + Math.floor(random() * 8) }, () => ({
      weight: random() < 0.2 ? 0 : random() * 100,
      have: random() < 0.3 ? 0 : random() * 10 ** Math.floor(random() * 7),
    }));
    const amount = 1 + Math.floor(random() * 10 ** Math.floor(1 + random() * 6));
    const result = splitContribution(amount, items);
    const weightSum = items.reduce((s, i) => s + i.weight, 0);
    const after = items.reduce((s, i) => s + i.have, amount);
    assert.equal(
      result.reduce((s, x) => s + x, 0),
      amount
    );
    result.forEach((x, i) => {
      assert.ok(Number.isInteger(x) && x >= 0);
      const target = (after * items[i].weight) / weightSum;
      // No pasa del objetivo (salvo el euro del redondeo)
      if (weightSum > 0 && x > 0) assert.ok(items[i].have + x <= target + 1.001);
    });
  }
});

test('dentro de la categoría va a los fondos del plan que menos tienen', () => {
  const totals = { byCategory: { RV: 4000 }, byIsin: { AAA: 3000 }, total: 4000 };
  const planFunds = {
    RV: [
      { name: 'A', isin: 'aaa', weight: 50 },
      { name: 'B', isin: 'BBB', weight: 50 },
    ],
  };
  const [rv, rf] = planContribution(
    2000,
    [
      { name: 'RV', weight: 90 },
      { name: 'RF Medio', weight: 10 },
    ],
    totals,
    planFunds
  );
  assert.deepEqual([rv.amount, rf.amount], [1400, 600]);
  assert.deepEqual(
    rv.funds.map((f) => [f.name, f.amount]),
    [['B', 1400]]
  );
  assert.deepEqual([rv.beforePct, rv.afterPct, rf.beforePct, rf.afterPct], [100, 90, 0, 10]);
  assert.deepEqual(rf.funds, []); // categoría sin fondos en el plan
});

const allocation = {
  totalAmountCalculated: 1000,
  categories: [
    { name: 'RV', expectedReturn: '9%', weight: '22.5%' },
    { name: 'Monetarios', expectedReturn: '2.00%', weight: '77.5%' },
  ],
};

test('lee los pesos y la rentabilidad de una cartera guardada', () => {
  const { totalAmount, categories, totalReturn } = parseAllocation(allocation);
  assert.equal(totalAmount, 1000);
  assert.deepEqual(
    categories.map((c) => c.weight),
    [22.5, 77.5]
  );
  assert.equal(totalReturn.toFixed(3), '3.575');
  assert.deepEqual(parseAllocation(null), { totalAmount: 120000, categories: [], totalReturn: 0 });
});

test('detecta cambios sin guardar en el monto y en los pesos', () => {
  const { totalAmount, categories } = parseAllocation(allocation);
  const withWeight = (weight) => ({
    totalAmount,
    categories: [{ ...categories[0], weight }, categories[1]],
  });
  assert.equal(hasUnsavedChanges({ totalAmount, categories }, allocation), false);
  assert.equal(hasUnsavedChanges(withWeight('22.5'), allocation), false);
  assert.equal(hasUnsavedChanges(withWeight(''), allocation), true);
  assert.equal(hasUnsavedChanges(withWeight(22), allocation), true);
  assert.equal(hasUnsavedChanges({ totalAmount: '', categories }, allocation), true);
});
