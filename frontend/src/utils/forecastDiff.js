/** Diferencia de una previsión: positivo es dinero a favor, negativo lo pendiente o lo pasado */
export const forecastDiff = ({ type, planned, actual, closed }) => {
  // Importe negativo (retirada de ahorro, descuento de nómina): resta, y no hay real con que compararlo
  if (planned < 0) return planned;
  if (type !== 'expense') return actual - planned;

  const left = planned - actual;
  if (Math.abs(left) < 0.005) return 0;
  // Con el mes abierto, lo no gastado aún está por pagar; solo al cerrarlo es sobrante
  return closed ? left : -Math.abs(left);
};
