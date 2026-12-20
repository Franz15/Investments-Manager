// Operaciones sobre una inversión que no deben tocar el historial anterior (FEAT-42)

const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Split o contrasplit: `from` títulos antiguos pasan a ser `to` títulos nuevos
 * (contrasplit 25:1 → from 25, to 1; split 1:2 → from 1, to 2).
 * Cambian los títulos y los precios por título; el dinero invertido y el valor no cambian.
 * Modifica `investment` y devuelve { before, after, label }.
 */
export function applySplit(investment, from, to) {
  from = Number(from);
  to = Number(to);
  if (!(from > 0) || !(to > 0) || from === to) {
    throw new Error('Proporción no válida: indica cuántos títulos antiguos pasan a cuántos nuevos');
  }
  if (investment.isAutomatedPortfolio) {
    throw new Error('Las carteras automatizadas no tienen títulos que dividir');
  }
  const factor = to / from;
  const before = investment.quantity;
  investment.quantity = round(before * factor);
  for (const field of ['purchasePrice', 'averagePurchasePrice', 'currentPrice']) {
    if (investment[field]) investment[field] = round(investment[field] / factor);
  }
  for (const allocation of investment.allocations || []) {
    if (allocation.quantity) allocation.quantity = round(allocation.quantity * factor);
    if (allocation.averagePurchasePrice) {
      allocation.averagePurchasePrice = round(allocation.averagePurchasePrice / factor);
    }
  }
  const label = `${to < from ? 'Contrasplit' : 'Split'} ${from}:${to}: ${before} → ${investment.quantity} títulos`;
  return { before, after: investment.quantity, label };
}

/**
 * Nota del apunte "Corrección manual" cuando una edición cambia títulos o precio medio,
 * o null si no cambian. Así la edición queda registrada y el historial anterior se conserva.
 */
export function describeCorrection(old, body) {
  const changes = [];
  const changed = (field) =>
    body[field] !== undefined && body[field] !== null && Number(body[field]) !== Number(old[field]);
  if (changed('quantity')) changes.push(`títulos ${old.quantity} → ${Number(body.quantity)}`);
  const priceField = changed('averagePurchasePrice')
    ? 'averagePurchasePrice'
    : changed('purchasePrice')
      ? 'purchasePrice'
      : null;
  if (priceField) {
    const oldPrice = old.averagePurchasePrice || old.purchasePrice;
    changes.push(`precio medio ${oldPrice} → ${Number(body[priceField])}`);
  }
  return changes.length ? `Corrección manual: ${changes.join(', ')}` : null;
}

// Un apunte con fecha pasada no debe pisar el estado actual de la inversión:
// solo el apunte más reciente manda en quantity y currentPrice.
export async function hasLaterHistoryEntry(History, { user, investment, date, excludeId }) {
  const query = { user, investment, date: { $gt: new Date(date) } };
  if (excludeId) query._id = { $ne: excludeId };
  return Boolean(await History.exists(query));
}
