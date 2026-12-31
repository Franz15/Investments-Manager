/**
 * Formatea precios con 4 decimales, pero muestra solo 2 si los dos últimos son 00
 */
export const formatPrice = (value, currency = 'EUR') => {
  if (value === null || value === undefined || isNaN(value)) {
    return '0,00 €';
  }

  // Redondeado: 104.32 * 10000 no es un entero exacto en coma flotante
  const hasTrailingZeros = Math.round(value * 10000) % 100 === 0;
  const decimals = hasTrailingZeros ? 2 : 4;

  return numberFormat({
    style: 'currency',
    currency: currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
};

const formatters = new Map();

/** Intl.NumberFormat es-ES con punto de millares también en cifras de 4 dígitos (1.234,56 €) */
export const numberFormat = (options) => {
  const key = JSON.stringify(options);
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat('es-ES', { useGrouping: 'always', ...options }));
  }
  return formatters.get(key);
};

/** Número con decimales fijos y coma decimal (21.45 → "21,45") */
export const formatDecimal = (value, digits) =>
  numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
