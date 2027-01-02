import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronRight } from 'lucide-react';
import Logo from '../Logo';
import ThemeToggle from '../ThemeToggle';
import { SmartEur } from '../SmartNumber';
import { useUser } from '../../contexts/UserContext';
import {
  ASSET_DOT,
  RANGE_OPTIONS,
  buildNavLinks,
  computeDelta,
  fmtAxisK,
  fmtCompact,
  fmtEur,
  fmtPct,
  fmtShortDate,
  fmtSignedEur,
  fmtSignedPct,
  fmtTodayLabel,
  normalizeDashboardData,
  sliceByRange,
} from './dashboardUtils';

const glassStyle = {
  background: 'var(--c-surface)',
  borderColor: 'var(--c-line)',
  boxShadow: 'var(--c-rim)',
};

const glassChrome = {
  background: 'var(--c-glass)',
  borderColor: 'var(--c-line)',
  boxShadow: 'var(--c-rim)',
};

const tabContainerStyle = {
  background: 'var(--c-surface-2)',
  borderColor: 'transparent',
};

const tabActiveStyle = {
  background: 'var(--c-surface)',
  boxShadow: 'var(--c-rim)',
  color: 'var(--c-ink-1)',
};

const SCOPE_OPTIONS = [
  { id: 'personal', label: 'Personal' },
  { id: 'negocios', label: 'Negocios' },
];

const METRIC_OPTIONS = [
  { id: 'balance', label: 'Patrimonio' },
  { id: 'investments', label: 'Inversiones' },
];

const DIST_OPTIONS = [
  { id: 'class', label: 'Clase' },
  { id: 'type', label: 'Renta' },
];

const POS_SORT_OPTIONS = [
  { id: 'value', label: 'Valor' },
  { id: 'ret', label: 'Retorno' },
];

function SegmentedTabs({ options, value, onChange, compact = false, ariaLabel }) {
  const btnPad = compact ? 'px-2 sm:px-2.5 py-1' : 'px-2.5 py-1';
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center p-[2px] border rounded-full shrink-0"
      style={tabContainerStyle}
    >
      {options.map((opt) => {
        const key = typeof opt === 'string' ? opt : opt.id;
        const label = typeof opt === 'string' ? opt : opt.label;
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={`${btnPad} text-[12px] font-medium rounded-full transition-colors motion-reduce:transition-none cursor-pointer select-none whitespace-nowrap`}
            style={
              active
                ? tabActiveStyle
                : { background: 'transparent', color: 'var(--c-ink-2)' }
            }
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function StudioTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-[14px] border px-3 py-2 text-[12px] backdrop-blur-xl"
      style={{
        background: 'var(--c-glass)',
        borderColor: 'var(--c-line-strong)',
        boxShadow: 'var(--c-rim)',
        color: 'var(--c-ink-1)',
      }}
    >
      <div className="text-[12px]" style={{ color: 'var(--c-ink-3)' }}>
        {fmtShortDate(label)}
      </div>
      <div className="mt-0.5 text-[13px] font-semibold tnum">
        {fmtEur(payload[0].value, 0)}
      </div>
    </div>
  );
}

export default function DashboardIOSStudio({
  stats,
  balanceChart,
  investmentsEvolution,
  distributionByAssetClass,
  distributionByAssetType,
  investmentsDetailed,
  distributionByBank,
  performance,
  contributedCapital,
  accumulatedReturn,
  accumulatedReturnPercent,
  includeBusinessAccounts,
  setIncludeBusinessAccounts,
  onOpenBalanceModal,
  onSelectInvestment,
  isDark,
  isMobile,
  t,
}) {
  const { currentUser } = useUser();
  const location = useLocation();

  const [metric, setMetric] = useState('balance');
  const [range, setRange] = useState('6M');
  const [distMode, setDistMode] = useState('class');
  const [posSort, setPosSort] = useState('value');
  const [scrubPoint, setScrubPoint] = useState(null);

  const data = useMemo(
    () =>
      normalizeDashboardData({
        stats,
        balanceChart,
        investmentsEvolution,
        distributionByAssetClass,
        distributionByAssetType,
        investmentsDetailed,
        distributionByBank,
        performance,
        contributedCapital,
        accumulatedReturn,
        accumulatedReturnPercent,
      }),
    [
      stats,
      balanceChart,
      investmentsEvolution,
      distributionByAssetClass,
      distributionByAssetType,
      investmentsDetailed,
      distributionByBank,
      performance,
      contributedCapital,
      accumulatedReturn,
      accumulatedReturnPercent,
    ]
  );

  const { top: desktopNav, mobile: mobileNav } = useMemo(
    () => buildNavLinks(currentUser, t),
    [currentUser, t]
  );

  const userInitial = useMemo(() => {
    const raw = (currentUser?.name || currentUser?.username || 'U').trim();
    return raw ? raw.charAt(0).toUpperCase() : 'U';
  }, [currentUser]);

  const todayLabel = useMemo(() => fmtTodayLabel(), []);

  const rawSeries = metric === 'balance' ? data.balanceSeries : data.investSeries;
  const chartSeries = useMemo(() => sliceByRange(rawSeries, range), [rawSeries, range]);
  const hasSeries = chartSeries.length >= 2;
  const baseDelta = useMemo(() => computeDelta(chartSeries), [chartSeries]);

  const baseValue = metric === 'balance' ? data.totalBalance : data.totalInvestments;
  const refValue = metric === 'balance' ? data.contributed : data.netInvested;
  const hasRefLine =
    typeof refValue === 'number' && Number.isFinite(refValue) && refValue > 0;

  const displayValue = scrubPoint ? scrubPoint.value : baseValue;
  const displayDateLabel = scrubPoint ? fmtShortDate(scrubPoint.date) : todayLabel;
  const displayDelta = useMemo(() => {
    if (!scrubPoint || chartSeries.length === 0) return baseDelta;
    const first = chartSeries[0].value;
    const diff = scrubPoint.value - first;
    return { diff, pct: first > 0 ? (diff / first) * 100 : 0 };
  }, [scrubPoint, chartSeries, baseDelta]);

  const yDomain = useMemo(() => {
    if (!hasSeries) return [0, 1000];
    const vals = chartSeries.map((p) => p.value);
    if (hasRefLine) vals.push(refValue);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(500, Math.round((max - min) * 0.14));
    return [Math.floor((min - pad) / 500) * 500, Math.ceil((max + pad) / 500) * 500];
  }, [chartSeries, hasSeries, hasRefLine, refValue]);

  const distItems = distMode === 'class' ? data.distByClass : data.distByType;

  const sortedPositions = useMemo(() => {
    const copy = [...data.positions];
    if (posSort === 'ret') return copy.sort((a, b) => b.retPct - a.retPct);
    return copy.sort((a, b) => b.value - a.value);
  }, [data.positions, posSort]);

  const maxPosValue = useMemo(
    () => Math.max(...data.positions.map((p) => p.value), 1),
    [data.positions]
  );
  const maxBankPct = useMemo(
    () => Math.max(...data.banks.map((b) => b.pct), 1),
    [data.banks]
  );
  const maxHistoryAbsPct = useMemo(
    () => Math.max(...data.history.map((h) => Math.abs(h.pct)), 1),
    [data.history]
  );

  const goodDebtShare =
    data.totalDebts > 0 ? (data.totalGoodDebts / data.totalDebts) * 100 : 0;
  const badDebtShare =
    data.totalDebts > 0 ? (data.totalBadDebts / data.totalDebts) * 100 : 0;

  const isNavActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const handleChartMove = (state) => {
    if (!state) return;
    const fromPayload = state.activePayload?.[0]?.payload;
    if (fromPayload && typeof fromPayload.value === 'number') {
      setScrubPoint(fromPayload);
      return;
    }
    const idx = state.activeTooltipIndex;
    if (typeof idx === 'number' && chartSeries[idx]) {
      setScrubPoint(chartSeries[idx]);
      return;
    }
    if (state.activeLabel) {
      const found = chartSeries.find((p) => p.date === state.activeLabel);
      if (found) setScrubPoint(found);
    }
  };

  const scopeValue = includeBusinessAccounts ? 'negocios' : 'personal';
  const hasPerformanceData =
    data.periodReturns.length > 0 || data.annualizedPct != null;

  return (
    <div
      className="min-h-screen relative overflow-x-clip pt-3"
      data-theme={isDark ? 'dark' : 'light'}
      data-viewport={isMobile ? 'mobile' : 'desktop'}
      style={{ background: 'var(--c-bg)', color: 'var(--c-ink-1)' }}
    >
      {/* Velo radial neutro sutil para dar profundidad al cristal */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[380px] z-0"
        style={{
          background:
            'radial-gradient(ellipse 72% 58% at 50% -14%, var(--c-accent-soft), transparent 72%)',
          opacity: 0.3,
        }}
      />

      {/* 1. Cápsula flotante superior Liquid Glass */}
      <header className="sticky top-3 z-30 max-w-[1160px] mx-auto px-4 sm:px-6">
        <div
          className="rounded-full border px-2.5 sm:px-4 h-12 flex items-center justify-between gap-2 backdrop-blur-2xl"
          style={glassChrome}
        >
          <Link
            to="/"
            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
            style={{ color: 'var(--c-ink-1)' }}
          >
            <Logo size={17} />
            <span className="text-[15px] font-semibold tracking-[-0.02em]">Lar</span>
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-0.5 min-w-0 overflow-x-auto"
          >
            {desktopNav.map((item) => {
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  className="rounded-full px-2.5 lg:px-3 py-1 text-[13px] font-medium transition-colors motion-reduce:transition-none whitespace-nowrap shrink-0"
                  style={{
                    background: active ? 'var(--c-accent-soft)' : 'transparent',
                    color: active ? 'var(--c-accent)' : 'var(--c-ink-2)',
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SegmentedTabs
              ariaLabel="Ámbito de cuentas"
              options={SCOPE_OPTIONS}
              value={scopeValue}
              onChange={(next) => setIncludeBusinessAccounts?.(next === 'negocios')}
              compact
            />

            <div
              className="h-8 w-8 rounded-full flex items-center justify-center shrink-0 overflow-hidden [&_button]:h-8 [&_button]:w-8 [&_button]:p-0 [&_button]:rounded-full [&_button]:flex [&_button]:items-center [&_button]:justify-center"
              style={{ background: 'var(--c-surface-2)' }}
            >
              <ThemeToggle />
            </div>

            <Link
              to="/profile"
              aria-label={
                currentUser?.name ? `Perfil de ${currentUser.name}` : 'Perfil'
              }
              title={currentUser?.name || 'Perfil'}
              className="h-8 w-8 rounded-full border flex items-center justify-center text-[12px] font-semibold shrink-0 transition-colors motion-reduce:transition-none hover:bg-[var(--c-hover)]"
              style={{
                background: isNavActive('/profile')
                  ? 'var(--c-accent-soft)'
                  : 'var(--c-surface-2)',
                borderColor: isNavActive('/profile')
                  ? 'var(--c-accent-border)'
                  : 'var(--c-line)',
                color: isNavActive('/profile') ? 'var(--c-accent)' : 'var(--c-ink-1)',
              }}
            >
              {userInitial}
            </Link>

            <button
              type="button"
              onClick={() => onOpenBalanceModal?.()}
              aria-label="Ver desglose"
              className="btn-accent rounded-full px-2.5 sm:px-3.5 py-1 text-[12px] font-medium transition-colors motion-reduce:transition-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Ver desglose</span>
              <span className="sm:hidden">Desglose</span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-5">
        {/* 2. Hero Cristal con Hover-Scrubbing + Barra de Composición integrada */}
        <section
          className="backdrop-blur-xl rounded-[24px] border p-5 sm:p-6"
          style={glassStyle}
        >
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="min-w-0">
              <div
                className="flex items-center gap-2 text-[13px] font-medium"
                style={{ color: 'var(--c-ink-2)' }}
              >
                <span>{metric === 'balance' ? 'Balance total' : 'Inversiones'}</span>
                <span style={{ color: 'var(--c-ink-3)' }}>·</span>
                <span className="tnum inline-flex items-center gap-1.5">
                  {scrubPoint && (
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ background: 'var(--c-accent)' }}
                    />
                  )}
                  {displayDateLabel}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <SmartEur
                  value={displayValue}
                  className="text-[36px] sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.06]"
                />
                {displayDelta && (
                  <span
                    className="text-[14px] font-medium tnum"
                    style={{
                      color:
                        displayDelta.diff >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                    }}
                  >
                    {fmtSignedEur(displayDelta.diff)} ({fmtSignedPct(displayDelta.pct)})
                  </span>
                )}
              </div>

              <div className="mt-1 text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                {scrubPoint
                  ? `Variación desde inicio de ${range}`
                  : hasRefLine
                    ? `Aportado ${fmtEur(refValue, 0)} · ${
                        range === 'Todo' ? 'histórico completo' : `últimos ${range}`
                      }`
                    : range === 'Todo'
                      ? 'Histórico completo'
                      : `Últimos ${range}`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <SegmentedTabs
                ariaLabel="Serie del gráfico"
                options={METRIC_OPTIONS}
                value={metric}
                onChange={(next) => {
                  setMetric(next);
                  setScrubPoint(null);
                }}
              />
              <SegmentedTabs
                ariaLabel="Rango temporal"
                options={RANGE_OPTIONS}
                value={range}
                onChange={(next) => {
                  setRange(next);
                  setScrubPoint(null);
                }}
              />
            </div>
          </div>

          <div className="mt-5 -mx-1">
            {hasSeries ? (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart
                  data={chartSeries}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                  onMouseMove={handleChartMove}
                  onMouseLeave={() => setScrubPoint(null)}
                >
                  <defs>
                    <linearGradient id="iosStudioAreaFade" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--c-accent)" stopOpacity={0.08} />
                      <stop offset="100%" stopColor="var(--c-accent)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--c-line)" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={fmtShortDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={48}
                    tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                    dy={6}
                  />
                  <YAxis
                    width={54}
                    tickFormatter={fmtAxisK}
                    axisLine={false}
                    tickLine={false}
                    tickCount={4}
                    domain={yDomain}
                    tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                  />
                  <Tooltip
                    content={<StudioTooltip />}
                    cursor={{ stroke: 'var(--c-line-strong)', strokeWidth: 1 }}
                  />
                  {hasRefLine && (
                    <ReferenceLine
                      y={refValue}
                      stroke="var(--c-line-strong)"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Aportado',
                        position: 'insideTopRight',
                        fill: 'var(--c-ink-3)',
                        fontSize: 12,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="var(--c-accent)"
                    strokeWidth={2}
                    fill="url(#iosStudioAreaFade)"
                    dot={false}
                    activeDot={{
                      r: 3.5,
                      fill: 'var(--c-accent)',
                      stroke: 'var(--c-bg)',
                      strokeWidth: 1.5,
                    }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div
                className="h-[220px] flex items-center justify-center text-[13px]"
                style={{ color: 'var(--c-ink-3)' }}
              >
                Sin histórico en este período
              </div>
            )}
          </div>

          {/* Pie del hero: composición integrada */}
          <div className="border-t pt-4 mt-3" style={{ borderColor: 'var(--c-line)' }}>
            <div className="flex items-center justify-between gap-3 mb-3">
              <span className="text-[13px] font-medium" style={{ color: 'var(--c-ink-2)' }}>
                Composición
              </span>
              <SegmentedTabs
                ariaLabel="Agrupación de composición"
                options={DIST_OPTIONS}
                value={distMode}
                onChange={setDistMode}
              />
            </div>

            {distItems.length > 0 ? (
              <div
                className="h-[6px] w-full rounded-full overflow-hidden flex gap-[2px]"
                style={{ background: 'var(--c-surface-2)' }}
              >
                {distItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      width: `${item.pct}%`,
                      background: ASSET_DOT[item.semantic] || 'var(--c-accent)',
                    }}
                    title={`${item.name}: ${fmtPct(item.pct, 1)}`}
                  />
                ))}
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-[12px]">
              {distItems.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  {distItems.map((item) => (
                    <div key={item.id} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{
                          background: ASSET_DOT[item.semantic] || 'var(--c-accent)',
                        }}
                      />
                      <span style={{ color: 'var(--c-ink-2)' }}>{item.name}</span>
                      <span className="font-semibold tnum">{fmtPct(item.pct, 1)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span style={{ color: 'var(--c-ink-3)' }}>Sin distribución activa</span>
              )}

              <div className="tnum" style={{ color: 'var(--c-ink-2)' }}>
                Invertido{' '}
                <span className="font-semibold" style={{ color: 'var(--c-ink-1)' }}>
                  {fmtEur(data.totalInvestments)}
                </span>
                {' · '}Efectivo{' '}
                <span className="font-semibold" style={{ color: 'var(--c-ink-1)' }}>
                  {fmtEur(data.totalCash)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Bloque central asimétrico */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-5 items-start">
          {/* Izquierda · Posiciones (Kargul + iOS Inset, CERO tarjetas anidadas) */}
          <section
            className="backdrop-blur-xl rounded-[22px] border overflow-hidden"
            style={glassStyle}
          >
            <div
              className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                  Posiciones
                </h2>
                <p className="text-[12px] tnum mt-0.5" style={{ color: 'var(--c-ink-3)' }}>
                  {data.positions.length}{' '}
                  {data.positions.length === 1 ? 'activo' : 'activos'} ·{' '}
                  {fmtEur(data.totalInvestments)}
                </p>
              </div>

              {data.positions.length > 1 && (
                <SegmentedTabs
                  ariaLabel="Ordenar posiciones"
                  options={POS_SORT_OPTIONS}
                  value={posSort}
                  onChange={setPosSort}
                />
              )}
            </div>

            {sortedPositions.length === 0 ? (
              <div
                className="px-5 py-10 text-center text-[13px]"
                style={{ color: 'var(--c-ink-3)' }}
              >
                Sin posiciones abiertas en cartera.
              </div>
            ) : (
              <div>
                {sortedPositions.map((p, idx) => {
                  const relWidth = (p.value / maxPosValue) * 100;
                  const positive = p.ret >= 0;
                  const isLast = idx === sortedPositions.length - 1;
                  const metaLine = [p.type, p.symbol].filter(Boolean).join(' · ');

                  return (
                    <div key={p.id}>
                      <button
                        type="button"
                        onClick={() => onSelectInvestment?.(p.raw)}
                        className="w-full text-left px-4 sm:px-5 py-3.5 transition-colors motion-reduce:transition-none cursor-pointer block hover:bg-[var(--c-hover)]"
                      >
                        {/* Desktop sm+: fila fluida con barra horizontal comparativa */}
                        <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.45fr)_minmax(96px,124px)_88px_76px_16px] items-center gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{
                                  background:
                                    ASSET_DOT[p.semantic] || 'var(--c-accent)',
                                }}
                              />
                              <span className="text-[14px] font-medium truncate">
                                {p.name}
                              </span>
                            </div>
                            {metaLine && (
                              <div
                                className="text-[12px] pl-[18px] truncate mt-0.5"
                                style={{ color: 'var(--c-ink-3)' }}
                              >
                                {metaLine}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <span
                              className="text-[12px] tnum"
                              style={{ color: 'var(--c-ink-3)' }}
                            >
                              {fmtPct(p.weight, 1)}
                            </span>
                            <div
                              className="h-[4px] w-full rounded-full overflow-hidden"
                              style={{ background: 'var(--c-surface-2)' }}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${relWidth}%`,
                                  background: 'var(--c-ink-1)',
                                  opacity: 0.5,
                                }}
                              />
                            </div>
                          </div>

                          <div className="text-right text-[13px] font-semibold tnum">
                            {fmtEur(p.value)}
                          </div>

                          <div
                            className="text-right text-[13px] font-medium tnum"
                            style={{
                              color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                            }}
                          >
                            {fmtSignedPct(p.retPct)}
                          </div>

                          <ChevronRight
                            size={15}
                            className="shrink-0"
                            style={{ color: 'var(--c-ink-3)' }}
                          />
                        </div>

                        {/* Móvil 390px: 2 líneas nítidas sin recorte */}
                        <div className="sm:hidden space-y-1">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{
                                  background:
                                    ASSET_DOT[p.semantic] || 'var(--c-accent)',
                                }}
                              />
                              <span className="text-[14px] font-medium truncate">
                                {p.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[13px] font-semibold tnum">
                                {fmtEur(p.value)}
                              </span>
                              <ChevronRight
                                size={15}
                                style={{ color: 'var(--c-ink-3)' }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pl-4 min-w-0">
                            <span
                              className="text-[12px] truncate tnum"
                              style={{ color: 'var(--c-ink-3)' }}
                            >
                              {p.type
                                ? `${p.type} · ${fmtPct(p.weight, 1)}`
                                : fmtPct(p.weight, 1)}
                            </span>
                            <span
                              className="text-[13px] font-medium tnum shrink-0"
                              style={{
                                color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                              }}
                            >
                              {fmtSignedPct(p.retPct)}
                            </span>
                          </div>
                        </div>
                      </button>

                      {!isLast && (
                        <div
                          className="ml-4 border-b"
                          style={{ borderColor: 'var(--c-line)' }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Derecha apilada: Rentabilidad, Entidades y Pasivos */}
          <div className="space-y-5">
            {/* Panel cristal Rentabilidad */}
            {hasPerformanceData && (
              <section
                className="backdrop-blur-xl rounded-[22px] border p-5"
                style={glassStyle}
              >
                <div
                  className={`flex items-start justify-between gap-3 ${
                    data.periodReturns.length > 0 ? 'pb-4 border-b' : ''
                  }`}
                  style={{ borderColor: 'var(--c-line)' }}
                >
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                      Rentabilidad
                    </h2>
                    {data.years != null && (
                      <p
                        className="text-[12px] mt-0.5 tnum"
                        style={{ color: 'var(--c-ink-3)' }}
                      >
                        Anualizada · {String(data.years).replace('.', ',')} años
                      </p>
                    )}
                  </div>

                  {data.annualizedPct != null && (
                    <div className="text-right">
                      <div
                        className="text-[24px] font-semibold tracking-[-0.025em] leading-none tnum"
                        style={{
                          color:
                            data.annualizedPct >= 0
                              ? 'var(--c-pos)'
                              : 'var(--c-neg)',
                        }}
                      >
                        {fmtSignedPct(data.annualizedPct)}
                      </div>
                      {data.sp500?.outperformance != null && (
                        <div
                          className="mt-1 text-[12px] tnum"
                          style={{ color: 'var(--c-ink-3)' }}
                        >
                          vs S&amp;P 500{' '}
                          <span
                            className="font-semibold"
                            style={{
                              color:
                                data.sp500.outperformance >= 0
                                  ? 'var(--c-pos)'
                                  : 'var(--c-neg)',
                            }}
                          >
                            {fmtSignedPct(data.sp500.outperformance)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {data.periodReturns.length > 0 && (
                  <div>
                    {data.periodReturns.map((item, idx) => {
                      const positive = item.amount >= 0;
                      const isLast = idx === data.periodReturns.length - 1;
                      return (
                        <div
                          key={item.key}
                          className={`py-3 flex items-center justify-between gap-3 ${
                            isLast ? 'pb-0.5' : 'border-b'
                          }`}
                          style={{ borderColor: 'var(--c-line)' }}
                        >
                          <span
                            className="text-[13px]"
                            style={{ color: 'var(--c-ink-2)' }}
                          >
                            {item.label}
                          </span>
                          <div className="flex items-baseline gap-3 tnum shrink-0">
                            <span className="text-[13px] font-semibold">
                              {fmtSignedEur(item.amount)}
                            </span>
                            <span
                              className="text-[13px] font-medium min-w-[60px] text-right"
                              style={{
                                color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                              }}
                            >
                              {fmtSignedPct(item.pct)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Panel cristal Entidades */}
            <section
              className="backdrop-blur-xl rounded-[22px] border p-5"
              style={glassStyle}
            >
              <div
                className="flex items-baseline justify-between gap-2 pb-3 border-b"
                style={{ borderColor: 'var(--c-line)' }}
              >
                <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                  Entidades
                </h2>
                <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                  {data.banks.length}{' '}
                  {data.banks.length === 1 ? 'entidad' : 'entidades'}
                </span>
              </div>

              {data.banks.length === 0 ? (
                <p
                  className="pt-3 text-[13px]"
                  style={{ color: 'var(--c-ink-3)' }}
                >
                  Sin entidades con saldo.
                </p>
              ) : (
                <div>
                  {data.banks.map((bank, idx) => {
                    const isLast = idx === data.banks.length - 1;
                    return (
                      <div
                        key={bank.bankName}
                        className={`py-3.5 ${isLast ? 'pb-0.5' : 'border-b'}`}
                        style={{ borderColor: 'var(--c-line)' }}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[14px] font-medium truncate">
                            {bank.bankName}
                          </span>
                          <div className="flex items-baseline gap-2 tnum shrink-0">
                            <span
                              className="text-[12px]"
                              style={{ color: 'var(--c-ink-3)' }}
                            >
                              {fmtPct(bank.pct, 1)}
                            </span>
                            <span className="text-[14px] font-semibold">
                              {fmtEur(bank.total)}
                            </span>
                          </div>
                        </div>

                        <div
                          className="mt-2 h-[4px] w-full rounded-full overflow-hidden"
                          style={{ background: 'var(--c-surface-2)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${(bank.pct / maxBankPct) * 100}%`,
                              background: 'var(--c-ink-1)',
                              opacity: 0.62,
                            }}
                          />
                        </div>

                        {bank.subAccounts.length > 0 && (
                          <div className="mt-2.5">
                            {bank.subAccounts.map((sub, sIdx) => (
                              <div
                                key={`${bank.bankName}-${sub.name}-${sIdx}`}
                                className={`flex items-center justify-between gap-2 py-1 text-[12px] ${
                                  sIdx > 0 ? 'border-t' : ''
                                }`}
                                style={{
                                  borderColor: 'var(--c-line)',
                                  color: 'var(--c-ink-2)',
                                }}
                              >
                                <span className="truncate">{sub.name}</span>
                                <span className="tnum shrink-0">
                                  {fmtEur(sub.value)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Panel cristal Pasivos */}
            <section
              className="backdrop-blur-xl rounded-[22px] border p-5"
              style={glassStyle}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                  Pasivos
                </h2>
                <span className="text-[16px] font-semibold tnum">
                  {fmtEur(data.totalDebts)}
                </span>
              </div>

              {data.totalDebts === 0 ? (
                <p
                  className="mt-2.5 text-[13px]"
                  style={{ color: 'var(--c-ink-3)' }}
                >
                  Sin pasivos activos
                </p>
              ) : (
                <>
                  <div
                    className="mt-3 h-[5px] w-full rounded-full overflow-hidden flex gap-[2px]"
                    style={{ background: 'var(--c-surface-2)' }}
                  >
                    {data.totalGoodDebts > 0 && (
                      <div
                        style={{
                          width: `${goodDebtShare}%`,
                          background: 'var(--c-info)',
                        }}
                        title="Deuda buena"
                      />
                    )}
                    {data.totalBadDebts > 0 && (
                      <div
                        style={{
                          width: `${Math.max(badDebtShare, 2)}%`,
                          background: 'var(--c-neg)',
                        }}
                        title="Deuda mala"
                      />
                    )}
                  </div>

                  <div className="mt-3.5 text-[13px]">
                    <div
                      className="py-2.5 border-b flex items-center justify-between gap-2"
                      style={{ borderColor: 'var(--c-line)' }}
                    >
                      <span
                        className="inline-flex items-center gap-2"
                        style={{ color: 'var(--c-ink-2)' }}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ background: 'var(--c-info)' }}
                        />
                        Deuda buena
                      </span>
                      <span
                        className="font-semibold tnum"
                        style={{ color: 'var(--c-info)' }}
                      >
                        {fmtEur(data.totalGoodDebts)}
                      </span>
                    </div>

                    <div
                      className="py-2.5 border-b flex items-center justify-between gap-2"
                      style={{ borderColor: 'var(--c-line)' }}
                    >
                      <span
                        className="inline-flex items-center gap-2"
                        style={{ color: 'var(--c-ink-2)' }}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ background: 'var(--c-neg)' }}
                        />
                        Deuda mala
                      </span>
                      <span
                        className="font-semibold tnum"
                        style={{ color: 'var(--c-neg)' }}
                      >
                        {fmtEur(data.totalBadDebts)}
                      </span>
                    </div>

                    <div className="pt-2.5 flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--c-ink-2)' }}>Cuota</span>
                      <span className="font-semibold tnum">
                        {fmtEur(data.monthlyDebt)}/mes
                      </span>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        </div>

        {/* 4. Panel cristal Rendimientos históricos */}
        {data.history.length > 0 && (
          <section
            className="backdrop-blur-xl rounded-[22px] border p-5"
            style={glassStyle}
          >
            <div
              className="flex items-baseline justify-between gap-2 pb-3 border-b"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                Rendimientos históricos
              </h2>
              <span className="text-[12px]" style={{ color: 'var(--c-ink-3)' }}>
                Evolución anual
              </span>
            </div>

            <div>
              {data.history.map((row, idx) => {
                const positive = row.result >= 0;
                const barWidth = Math.max(
                  (Math.abs(row.pct) / maxHistoryAbsPct) * 100,
                  6
                );
                const netFlow = row.contributed - row.withdrawn;
                const isLast = idx === data.history.length - 1;

                return (
                  <div
                    key={row.year}
                    className={`py-3.5 ${isLast ? 'pb-0.5' : 'border-b'}`}
                    style={{ borderColor: 'var(--c-line)' }}
                  >
                    {/* Desktop sm+ */}
                    <div className="hidden sm:grid sm:grid-cols-[56px_170px_136px_1fr_152px] items-center gap-4">
                      <span className="text-[14px] font-semibold tnum">
                        {row.year}
                      </span>

                      <div
                        className="text-[13px] tnum"
                        style={{ color: 'var(--c-ink-2)' }}
                      >
                        {fmtEur(row.start)} →{' '}
                        <span
                          className="font-medium"
                          style={{ color: 'var(--c-ink-1)' }}
                        >
                          {fmtEur(row.end)}
                        </span>
                      </div>

                      <div
                        className="text-[12px] tnum"
                        style={{ color: 'var(--c-ink-3)' }}
                      >
                        Flujo {fmtSignedEur(netFlow)}
                      </div>

                      <div
                        className="h-[5px] w-full rounded-full overflow-hidden"
                        style={{ background: 'var(--c-surface-2)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barWidth}%`,
                            background: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                            opacity: 0.85,
                          }}
                        />
                      </div>

                      <div className="flex items-baseline justify-end gap-3 tnum">
                        <span
                          className="text-[13px] font-semibold"
                          style={{
                            color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                          }}
                        >
                          {fmtSignedEur(row.result)}
                        </span>
                        <span
                          className="text-[13px] font-medium min-w-[58px] text-right"
                          style={{
                            color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                          }}
                        >
                          {fmtSignedPct(row.pct)}
                        </span>
                      </div>
                    </div>

                    {/* Móvil 390px */}
                    <div className="sm:hidden space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[14px] font-semibold tnum">
                          {row.year}
                        </span>
                        <div className="flex items-baseline gap-2.5 tnum shrink-0">
                          <span
                            className="text-[13px] font-semibold"
                            style={{
                              color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                            }}
                          >
                            {fmtSignedEur(row.result)}
                          </span>
                          <span
                            className="text-[13px] font-medium"
                            style={{
                              color: positive ? 'var(--c-pos)' : 'var(--c-neg)',
                            }}
                          >
                            {fmtSignedPct(row.pct)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div
                          className="h-[5px] flex-1 rounded-full overflow-hidden"
                          style={{ background: 'var(--c-surface-2)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${barWidth}%`,
                              background: positive
                                ? 'var(--c-pos)'
                                : 'var(--c-neg)',
                              opacity: 0.85,
                            }}
                          />
                        </div>
                        <span
                          className="text-[12px] tnum shrink-0"
                          style={{ color: 'var(--c-ink-3)' }}
                        >
                          {fmtCompact(row.start)} → {fmtCompact(row.end)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* 5. Cápsula flotante inferior iOS 26 solo móvil */}
      {mobileNav.length > 0 && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden ios-bottom-bar fixed bottom-3 inset-x-4 z-40 rounded-full border backdrop-blur-2xl px-2 py-1.5"
          style={glassChrome}
        >
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))`,
            }}
          >
            {mobileNav.map(({ href, label, icon: Icon }) => {
              const active = isNavActive(href);
              return (
                <Link
                  key={href}
                  to={href}
                  className="flex flex-col items-center justify-center rounded-full py-1 px-0.5 transition-colors motion-reduce:transition-none min-w-0"
                  style={{
                    background: active ? 'var(--c-accent-soft)' : 'transparent',
                    color: active ? 'var(--c-accent)' : 'var(--c-ink-2)',
                  }}
                >
                  <Icon size={17} strokeWidth={active ? 2 : 1.75} />
                  <span className="mt-0.5 text-[12px] font-medium leading-tight truncate max-w-full">
                    {label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
