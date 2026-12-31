/** Marca de Lar: casa con una línea que sube. Usa currentColor. */
const Logo = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    fill="none"
    stroke="currentColor"
    strokeWidth="7"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-label="Lar"
    role="img"
    style={{ display: 'block', flexShrink: 0 }}
  >
    <path d="M10 46 L50 12 L90 46 V88 H10 Z" />
    <polyline points="28,70 42,56 54,64 72,46" />
  </svg>
);

export default Logo;
