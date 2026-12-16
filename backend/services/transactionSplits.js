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

/**
 * FEAT-40: líneas de un ticket copiado a mano. Cada línea lleva su categoría;
 * se agrupan por categoría para obtener las partes del movimiento.
 * Admite líneas negativas (descuentos), pero cada categoría debe quedar en positivo.
 * Devuelve { items, splits, category } (category solo si hay una única categoría) o { error }.
 */
export function receiptToSplits(items, amount) {
  if (!Array.isArray(items) || items.length === 0) {
    return { error: 'El ticket necesita al menos una línea' };
  }
  const normalized = [];
  const byCategory = new Map();
  for (const it of items) {
    const description = typeof it?.description === 'string' ? it.description.trim() : '';
    const category = typeof it?.category === 'string' ? it.category.trim() : '';
    const value = Number(it?.amount);
    if (!description) return { error: 'Cada línea necesita una descripción' };
    if (!category) return { error: `Falta la categoría de "${description}"` };
    if (!Number.isFinite(value) || value === 0) {
      return { error: `Importe no válido en "${description}"` };
    }
    if (Math.abs(value * 100 - toCents(value)) > 1e-6) {
      return { error: `"${description}" tiene más de 2 decimales` };
    }
    normalized.push({ description, amount: toCents(value) / 100, category });
    byCategory.set(category, (byCategory.get(category) || 0) + toCents(value));
  }

  const sum = normalized.reduce((acc, i) => acc + toCents(i.amount), 0);
  if (sum !== toCents(amount)) {
    return {
      error: `Las líneas suman ${(sum / 100).toFixed(2)} y el movimiento ${Number(amount).toFixed(2)}`,
    };
  }
  for (const [category, cents] of byCategory) {
    if (cents <= 0)
      return { error: `La categoría ${category} queda en ${(cents / 100).toFixed(2)}` };
  }

  if (byCategory.size === 1) {
    return { items: normalized, splits: [], category: normalized[0].category };
  }
  const parts = [...byCategory].map(([category, cents]) => ({ category, amount: cents / 100 }));
  const { splits, error } = normalizeSplits(parts, amount);
  if (error) return { error };
  return { items: normalized, splits };
}
