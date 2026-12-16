// FEAT-39: movimientos divididos en varias categorías.

const toCents = (n) => Math.round(Number(n) * 100);

/**
 * Valida y normaliza las partes de un movimiento. `[]` = desdividir.
 * Devuelve { splits } normalizadas o { error } con el motivo.
 */
export function normalizeSplits(splits, amount) {
  if (!Array.isArray(splits)) return { error: 'splits debe ser un array' };
  if (splits.length === 0) return { splits: [] };
  if (splits.length < 2) return { error: 'Un movimiento dividido necesita al menos 2 partes' };

  const normalized = [];
  for (const s of splits) {
    const category = typeof s?.category === 'string' ? s.category.trim() : '';
    if (!category) return { error: 'Cada parte necesita una categoría' };
    const value = Number(s.amount);
    if (!Number.isFinite(value) || value <= 0) {
      return { error: 'Cada parte necesita un importe mayor que 0' };
    }
    if (Math.abs(value * 100 - toCents(value)) > 1e-6) {
      return { error: 'Los importes de las partes admiten como mucho 2 decimales' };
    }
    const tags = Array.isArray(s.tags)
      ? [...new Set(s.tags.map((t) => String(t).trim()).filter(Boolean))]
      : [];
    normalized.push({ category, amount: toCents(value) / 100, tags });
  }

  const sum = normalized.reduce((acc, s) => acc + toCents(s.amount), 0);
  if (sum !== toCents(amount)) {
    return {
      error: `Las partes suman ${(sum / 100).toFixed(2)} y el movimiento ${Number(amount).toFixed(2)}`,
    };
  }
  return { splits: normalized };
}

/**
 * Partes de un movimiento para agregar por categoría: las del split o el movimiento
 * entero. Las tags del movimiento se aplican a todas sus partes.
 */
export function categoryParts(t) {
  const tags = t.tags || [];
  if (!t.splits?.length) return [{ category: t.category, amount: t.amount, tags }];
  return t.splits.map((s) => ({
    category: s.category,
    amount: s.amount,
    tags: [...new Set([...tags, ...(s.tags || [])])],
  }));
}

/** Importe de un movimiento que cae en una categoría. */
export function amountInCategory(t, category) {
  return categoryParts(t)
    .filter((p) => p.category === category)
    .reduce((sum, p) => sum + p.amount, 0);
}

/** Filtro Mongo: sin dividir con esa categoría, o divididos con alguna parte en ella. */
export function categoryMatch(category) {
  return {
    $or: [{ category, 'splits.0': { $exists: false } }, { 'splits.category': category }],
  };
}
