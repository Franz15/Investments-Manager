import NumberFlow from '@number-flow/react';

export function SmartEur({ value, decimals = 0, className = '', style }) {
  return (
    <NumberFlow
      value={Number(value) || 0}
      locales="es-ES"
      format={{
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }}
      className={`tnum ${className}`}
      style={style}
    />
  );
}
