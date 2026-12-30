/** Categoría del catálogo de fondos → categoría de la calculadora */
export const PLAN_CATEGORY = {
  Monetarios: 'Monetarios',
  'RF corto plazo': 'RF Corto',
  'RF medio plazo': 'RF Medio',
  'Renta Variable': 'RV',
  Alternativos: 'Alternativos',
};

const normalizeIsin = (isin) => (isin || '').trim().toUpperCase();

/** Mapa ISIN → categoría de la calculadora (solo fondos cuya categoría está en ella) */
export const indexFundCategories = (funds) =>
  new Map(
    funds
      .filter((f) => normalizeIsin(f.isin) && PLAN_CATEGORY[f.category])
      .map((f) => [normalizeIsin(f.isin), PLAN_CATEGORY[f.category]])
  );

/** Mismo criterio que la distribución por tipo de renta del Dashboard */
const partsByType = (investment) => {
  if (investment.isAlternative) return [{ category: 'Alternativos', share: 1 }];
  if (investment.assetClass === 'fixed_income') {
    const category = investment.fixedIncomeSubtype === 'short' ? 'RF Corto' : 'RF Medio';
    return [{ category, share: 1 }];
  }
  if (investment.assetClass === 'mixed') {
    const fixed = (investment.fixedIncomePercentage || 0) / 100;
    return [
      { category: 'RF Medio', share: fixed },
      { category: 'RV', share: 1 - fixed },
    ].filter((p) => p.share > 0);
  }
  return [{ category: 'RV', share: 1 }];
};

/**
 * Decide a qué categoría (y a qué fondo del plan) cuenta una inversión.
 * Manda lo emparejado a mano; después el ISIN en el catálogo, y si no, el tipo de la inversión.
 * @returns {{ parts: {category: string, share: number}[], isin: string|null, source: string }}
 */
export const resolveHolding = (investment, fundCategories, link) => {
  if (link === 'none') return { parts: [], isin: null, source: 'none' };
  if (link?.startsWith('cat:')) {
    return { parts: [{ category: link.slice(4), share: 1 }], isin: null, source: 'manual' };
  }
  const linkedIsin = link?.startsWith('fund:') ? normalizeIsin(link.slice(5)) : '';
  if (fundCategories.has(linkedIsin)) {
    const category = fundCategories.get(linkedIsin);
    return { parts: [{ category, share: 1 }], isin: linkedIsin, source: 'manual' };
  }
  const isin = normalizeIsin(investment.isin);
  if (fundCategories.has(isin)) {
    return { parts: [{ category: fundCategories.get(isin), share: 1 }], isin, source: 'isin' };
  }
  return { parts: partsByType(investment), isin: null, source: 'type' };
};

/** Suma lo que hay en cada categoría y en cada fondo */
export const sumHoldings = (resolved) => {
  const byCategory = {};
  const byIsin = {};
  let total = 0;
  resolved.forEach(({ value, parts, isin }) => {
    parts.forEach(({ category, share }) => {
      byCategory[category] = (byCategory[category] || 0) + value * share;
      total += value * share;
    });
    if (isin) byIsin[isin] = (byIsin[isin] || 0) + value;
  });
  return { byCategory, byIsin, total };
};

/** Objetivo frente a lo que hay, sobre el total que hay. diff > 0: sobra; diff < 0: falta */
export const compareWithPlan = (categories, { byCategory, total }) =>
  categories.map(({ name, weight }) => {
    const have = byCategory[name] || 0;
    const target = (total * weight) / 100;
    return {
      name,
      weight,
      target,
      have,
      havePct: total > 0 ? (have / total) * 100 : 0,
      diff: have - target,
    };
  });

/**
 * Reparte euros enteros entre lo que está por debajo de su objetivo, en proporción a lo que
 * le falta. No vende: lo que ya va por encima recibe 0. La suma siempre es `amount`.
 * @param {{ weight: number, have: number }[]} items
 */
export const splitContribution = (amount, items) => {
  if (!(amount > 0) || items.length === 0) return items.map(() => 0);
  const weightSum = items.reduce((sum, i) => sum + i.weight, 0);
  const after = items.reduce((sum, i) => sum + i.have, amount);
  const gaps = items.map(({ weight, have }) =>
    Math.max(0, after * (weightSum > 0 ? weight / weightSum : 1 / items.length) - have)
  );
  const gapSum = gaps.reduce((sum, gap) => sum + gap, 0);
  const exact = gaps.map((gap) => (amount * gap) / gapSum);
  const result = exact.map(Math.floor);
  const pending = amount - result.reduce((sum, euros) => sum + euros, 0);
  // Los euros sueltos del redondeo, para quien más decimales pierde
  exact
    .map((value, i) => ({ i, lost: value - result[i] }))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, pending)
    .forEach(({ i }) => (result[i] += 1));
  return result;
};

/** Reparto de una aportación por categorías y, dentro de cada una, por los fondos del plan */
export const planContribution = (amount, categories, { byCategory, byIsin, total }, planFunds) => {
  const have = (name) => byCategory[name] || 0;
  const amounts = splitContribution(
    amount,
    categories.map(({ name, weight }) => ({ weight, have: have(name) }))
  );
  return categories.map(({ name, weight }, i) => {
    const funds = planFunds[name] || [];
    const fundAmounts = splitContribution(
      amounts[i],
      funds.map((f) => ({ weight: f.weight, have: byIsin[normalizeIsin(f.isin)] || 0 }))
    );
    return {
      name,
      weight,
      amount: amounts[i],
      beforePct: total > 0 ? (have(name) / total) * 100 : 0,
      afterPct: ((have(name) + amounts[i]) / (total + amount)) * 100,
      funds: funds.map((f, j) => ({ ...f, amount: fundAmounts[j] })).filter((f) => f.amount > 0),
    };
  });
};

/** La API guarda pesos y rentabilidades como texto ("40%"): a números, con su total */
export const parseAllocation = (allocation) => {
  const number = (text) => parseFloat(text) || 0;
  const categories = (allocation?.categories || []).map((cat) => ({
    name: cat.name,
    expectedReturn: number(cat.expectedReturn),
    weight: number(cat.weight),
    description: cat.description || '',
  }));
  return {
    totalAmount: allocation?.totalAmountCalculated ?? 120000,
    categories,
    totalReturn: categories.reduce((sum, c) => sum + (c.expectedReturn * c.weight) / 100, 0),
  };
};

/** Si lo que se ve en la calculadora difiere de lo guardado */
export const hasUnsavedChanges = (calculator, allocation) => {
  const saved = parseAllocation(allocation);
  return (
    Number(calculator.totalAmount || 0) !== saved.totalAmount ||
    calculator.categories.some(
      (cat, i) => (parseFloat(cat.weight) || 0) !== saved.categories[i]?.weight
    )
  );
};
