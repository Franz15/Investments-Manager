import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp } from 'lucide-react';
import Logo from '../Logo';
import ThemeToggle from '../ThemeToggle';
import { SmartEur } from '../SmartNumber';
import { useUser } from '../../contexts/UserContext';
import { formatDecimal } from '../../utils/format';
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

function SegmentedTabs({ options, value, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center p-[2px] border rounded-[5px]"
      style={{
        backgroundColor: 'var(--c-surface-2)',
        borderColor: 'var(--c-line)',
      }}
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
            className="px-2.5 py-1 text-[12px] font-medium rounded-[3px] transition-colors cursor-pointer select-none whitespace-nowrap"
            style={
              active
                ? {
                    backgroundColor: 'var(--c-surface)',
                    color: 'var(--c-ink-1)',
                    boxShadow: '0 1px 2px var(--c-line)',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--c-ink-2)',
                  }
            }
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function LedgerTooltip({ active, payload, refValue }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  const hasRef = refValue != null && refValue > 0;
  const vsRef = hasRef ? point.value - refValue : null;

  return (
    <div
      className="px-3 py-2 border rounded-[4px] text-[12px]"
      style={{
        backgroundColor: 'var(--c-surface)',
        borderColor: 'var(--c-line-strong)',
        color: 'var(--c-ink-1)',
      }}
    >
      <div style={{ color: 'var(--c-ink-3)' }}>{fmtShortDate(point.date)}</div>
      <div className="text-[14px] font-medium tnum mt-0.5">{fmtEur(point.value)}</div>
      {vsRef != null && (
        <div
          className="text-[12px] tnum mt-0.5"
          style={{ color: vsRef >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
        >
          {fmtSignedEur(vsRef)} vs aportado
        </div>
      )}
    </div>
  );
}

export default function DashboardMonocle({
  stats,
  balanceChart = [],
  investmentsEvolution = [],
  distributionByAssetClass = [],
  distributionByAssetType = [],
  investmentsDetailed = [],
  distributionByBank = [],
  performance,
  contributedCapital,
  accumulatedReturn,
  accumulatedReturnPercent,
  includeBusinessAccounts,
  setIncludeBusinessAccounts,
  onOpenBalanceModal,
  onSelectInvestment,
  isDark, // eslint-disable-line no-unused-vars
  isMobile,
  t,
}) {
  const location = useLocation();
  const { currentUser } = useUser();

  const [metric, setMetric] = useState('balance');
  const [range, setRange] = useState('6M');
  const [distMode, setDistMode] = useState('class');
  const [sortBy, setSortBy] = useState('value');
  const [sortDir, setSortDir] = useState('desc');
  const [hoveredPoint, setHoveredPoint] = useState(null);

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

  const navLinks = useMemo(() => buildNavLinks(currentUser, t), [currentUser, t]);
  const todayLabel = useMemo(() => fmtTodayLabel(), []);
  const userName = currentUser?.name || 'Perfil';
  const userInitial = (currentUser?.name || 'U').trim().charAt(0).toUpperCase() || 'U';

  const isNavActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const rawSeries = metric === 'balance' ? data.balanceSeries : data.investSeries;
  const chartData = useMemo(() => sliceByRange(rawSeries, range), [rawSeries, range]);
  const periodDelta = useMemo(() => computeDelta(chartData), [chartData]);
  const refValue = metric === 'balance' ? data.contributed : data.netInvested;
  const hasRefLine = refValue != null && refValue > 0;

  const yDomain = useMemo(() => {
    if (chartData.length < 2) return ['auto', 'auto'];
    let min = Infinity;
    let max = -Infinity;
    for (const pt of chartData) {
      if (pt.value < min) min = pt.value;
      if (pt.value > max) max = pt.value;
    }
    if (hasRefLine) {
      if (refValue < min) min = refValue;
      if (refValue > max) max = refValue;
    }
    const span = Math.max(max - min, Math.max(Math.abs(max) * 0.05, 500));
    const pad = span * 0.14;
    const low = min >= 0 ? Math.max(0, Math.floor((min - pad) / 500) * 500) : Math.floor((min - pad) / 500) * 500;
    const high = Math.ceil((max + pad) / 500) * 500;
    return [low, high];
  }, [chartData, hasRefLine, refValue]);

  const isScrubbing = Boolean(hoveredPoint);
  const heroValue = isScrubbing ? hoveredPoint.value : data.totalBalance;

  const scrubDelta = useMemo(() => {
    if (!hoveredPoint || chartData.length === 0) {
      return {
        diff: data.accRet,
        pct: data.accRetPct,
      };
    }
    const first = chartData[0].value;
    const diff = hoveredPoint.value - first;
    return { diff, pct: first > 0 ? (diff / first) * 100 : 0 };
  }, [hoveredPoint, chartData, data.accRet, data.accRetPct]);

  const activeDistribution = distMode === 'class' ? data.distByClass : data.distByType;

  const sortedPositions = useMemo(() => {
    const fieldMap = { value: 'value', weight: 'weight', ret: 'retPct' };
    const field = fieldMap[sortBy] || 'value';
    return [...data.positions].sort((a, b) =>
      sortDir === 'desc' ? b[field] - a[field] : a[field] - b[field]
    );
  }, [data.positions, sortBy, sortDir]);

  const totalCost = useMemo(
    () => data.positions.reduce((acc, p) => acc + p.cost, 0),
    [data.positions]
  );
  const totalPosRet = useMemo(
    () => data.positions.reduce((acc, p) => acc + p.ret, 0),
    [data.positions]
  );
  const totalPosRetPct = totalCost > 0 ? (totalPosRet / totalCost) * 100 : 0;

  const hasSp500 = data.sp500?.outperformance != null;
  const hasAnnualized = data.annualizedPct != null;
  const historyYearSpan =
    data.history.length > 1
      ? `${data.history[0].year} · ${data.history[data.history.length - 1].year}`
      : data.history.length === 1
        ? String(data.history[0].year)
        : null;

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  const handleChartMouseMove = (state) => {
    if (!state || chartData.length < 2) return;
    const fromPayload = state.activePayload?.[0]?.payload;
    if (fromPayload && typeof fromPayload.value === 'number') {
      setHoveredPoint(fromPayload);
      return;
    }
    const idx = state.activeTooltipIndex;
    if (idx !== undefined && idx !== null && idx !== '') {
      const point = chartData[Number(idx)];
      if (point) {
        setHoveredPoint(point);
        return;
      }
    }
    if (state.activeLabel) {
      const matched = chartData.find((d) => d.date === state.activeLabel);
      if (matched) setHoveredPoint(matched);
    }
  };

  const handleRowKeyDown = (e, raw) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectInvestment?.(raw);
    }
  };

  return (
    <div
      className="min-h-screen w-full overflow-x-clip transition-colors"
      style={{ backgroundColor: 'var(--c-bg)', color: 'var(--c-ink-1)' }}
    >
      {/* Header editorial de 2 niveles con filetes 1 px */}
      <header style={{ backgroundColor: 'var(--c-surface)' }}>
        {/* Nivel 1 */}
        <div className="h-[52px] border-b" style={{ borderColor: 'var(--c-line)' }}>
          <div className="max-w-[1220px] mx-auto px-3.5 sm:px-6 h-full flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <Link
                to="/"
                className="inline-flex items-center gap-2 shrink-0 hover:opacity-80 transition-opacity"
                style={{ color: 'var(--c-ink-1)' }}
                aria-label="Lar"
              >
                <Logo size={17} />
                <span className="text-[16px] font-semibold leading-none tracking-[-0.02em]">
                  Lar
                </span>
              </Link>
              <span className="hidden sm:inline text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
                /
              </span>
              <span
                className="hidden sm:inline text-[13px] truncate"
                style={{ color: 'var(--c-ink-2)' }}
              >
                Patrimonio · {todayLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <SegmentedTabs
                ariaLabel="Ámbito de cuentas"
                options={[
                  { id: 'personal', label: 'Personal' },
                  { id: 'negocios', label: 'Negocios' },
                ]}
                value={includeBusinessAccounts ? 'negocios' : 'personal'}
                onChange={(next) => setIncludeBusinessAccounts?.(next === 'negocios')}
              />

              <div
                className="h-8 w-8 rounded-[5px] border inline-flex items-center justify-center overflow-hidden shrink-0"
                style={{
                  backgroundColor: 'var(--c-surface)',
                  borderColor: 'var(--c-line)',
                }}
              >
                <ThemeToggle />
              </div>

              <Link
                to="/profile"
                aria-label={userName}
                title={userName}
                className="h-8 w-8 rounded-[5px] border inline-flex items-center justify-center text-[12px] font-semibold transition-opacity hover:opacity-80 shrink-0"
                style={{
                  backgroundColor: 'var(--c-surface-2)',
                  borderColor: 'var(--c-line)',
                  color: 'var(--c-ink-1)',
                }}
              >
                {userInitial}
              </Link>

              <button
                type="button"
                onClick={() => onOpenBalanceModal?.()}
                className="btn-accent hidden sm:inline-flex h-8 px-3 rounded-[5px] text-[12px] font-medium items-center transition-all cursor-pointer whitespace-nowrap"
              >
                Ver desglose
              </button>
            </div>
          </div>
        </div>

        {/* Nivel 2 (desktop) */}
        {navLinks.top.length > 0 && (
          <nav
            aria-label="Secciones principales"
            className="hidden md:block h-10 border-b"
            style={{ borderColor: 'var(--c-line)' }}
          >
            <div className="max-w-[1220px] mx-auto px-6 h-full flex items-center gap-6 overflow-x-auto">
              {navLinks.top.map((item) => {
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    aria-current={active ? 'page' : undefined}
                    className="relative h-full inline-flex items-center text-[13px] whitespace-nowrap transition-colors"
                    style={{
                      color: active ? 'var(--c-ink-1)' : 'var(--c-ink-2)',
                      fontWeight: active ? 500 : 400,
                    }}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px]"
                        style={{ backgroundColor: 'var(--c-accent)' }}
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Cuadrícula editorial cerrada */}
      <main className="max-w-[1220px] mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 md:pb-6">
        <div
          className="border rounded-[6px] overflow-hidden"
          style={{
            backgroundColor: 'var(--c-surface)',
            borderColor: 'var(--c-line)',
          }}
        >
          {/* Fila 1 · Portada y 3 cifras clave */}
          <section
            className="grid grid-cols-1 lg:grid-cols-12 border-b"
            style={{ borderColor: 'var(--c-line)' }}
          >
            <div
              className="lg:col-span-5 p-4 sm:p-6 border-b lg:border-b-0 lg:border-r flex flex-col justify-between gap-3"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span style={{ color: 'var(--c-ink-2)' }}>
                  {isScrubbing
                    ? metric === 'balance'
                      ? `Balance patrimonial · ${fmtShortDate(hoveredPoint.date)}`
                      : `Cartera invertida · ${fmtShortDate(hoveredPoint.date)}`
                    : 'Balance patrimonial consolidado'}
                </span>
                <span className="hidden sm:inline text-[12px]" style={{ color: 'var(--c-ink-3)' }}>
                  {isScrubbing ? `Periodo ${range}` : todayLabel}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenBalanceModal?.()}
                  className="btn-accent sm:hidden h-7 px-2.5 rounded-[5px] text-[12px] font-medium inline-flex items-center shrink-0 cursor-pointer whitespace-nowrap"
                >
                  Ver desglose
                </button>
              </div>

              <div>
                <SmartEur
                  value={heroValue}
                  className="text-[40px] sm:text-[44px] font-semibold leading-[1.05] tracking-[-0.03em] tnum"
                />
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px] tnum">
                <span
                  className="font-medium"
                  style={{ color: scrubDelta.diff >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
                >
                  {fmtSignedEur(scrubDelta.diff)} ({fmtSignedPct(scrubDelta.pct)})
                </span>
                <span className="text-[12px]" style={{ color: 'var(--c-ink-3)' }}>
                  {isScrubbing ? `desde inicio de ${range}` : 'rentabilidad acumulada'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3">
              {/* Celda 1: Capital invertido */}
              <div className="p-4 sm:p-6 flex flex-col justify-between gap-3">
                <div className="text-[13px]" style={{ color: 'var(--c-ink-2)' }}>
                  Capital invertido
                </div>
                <div className="text-[26px] font-semibold leading-none tracking-[-0.025em] tnum">
                  <SmartEur value={data.totalInvestments} />
                </div>
                <div className="text-[12px] tnum space-y-0.5" style={{ color: 'var(--c-ink-2)' }}>
                  <div>
                    <span className="font-medium" style={{ color: 'var(--c-ink-1)' }}>
                      {fmtPct(data.investedPct, 1)}
                    </span>{' '}
                    del patrimonio
                  </div>
                  <div style={{ color: 'var(--c-ink-3)' }}>
                    {data.netInvested != null
                      ? `Coste neto ${fmtEur(data.netInvested)}`
                      : 'Sin coste registrado'}
                  </div>
                </div>
              </div>

              {/* Celda 2: Liquidez */}
              <div
                className="p-4 sm:p-6 border-t sm:border-t-0 sm:border-l flex flex-col justify-between gap-3"
                style={{ borderColor: 'var(--c-line)' }}
              >
                <div className="text-[13px]" style={{ color: 'var(--c-ink-2)' }}>
                  Liquidez
                </div>
                <div className="text-[26px] font-semibold leading-none tracking-[-0.025em] tnum">
                  <SmartEur value={data.totalCash} />
                </div>
                <div className="text-[12px] tnum space-y-0.5" style={{ color: 'var(--c-ink-2)' }}>
                  <div>
                    {data.contributed != null ? (
                      <>
                        Aportado{' '}
                        <span className="font-medium" style={{ color: 'var(--c-ink-1)' }}>
                          {fmtEur(data.contributed)}
                        </span>
                      </>
                    ) : (
                      'Capital aportado no disponible'
                    )}
                  </div>
                  <div style={{ color: 'var(--c-ink-3)' }}>
                    {fmtPct(data.cashPct, 1)} disponible en efectivo
                  </div>
                </div>
              </div>

              {/* Celda 3: Pasivos */}
              <div
                className="p-4 sm:p-6 border-t sm:border-t-0 sm:border-l flex flex-col justify-between gap-3"
                style={{ borderColor: 'var(--c-line)' }}
              >
                <div className="text-[13px]" style={{ color: 'var(--c-ink-2)' }}>
                  Pasivos
                </div>
                <div className="text-[26px] font-semibold leading-none tracking-[-0.025em] tnum">
                  <SmartEur value={data.totalDebts} />
                </div>
                {data.totalDebts > 0 ? (
                  <div className="text-[12px] tnum space-y-0.5">
                    <div>
                      <span style={{ color: 'var(--c-info)' }}>
                        Buena {fmtCompact(data.totalGoodDebts)}
                      </span>
                      <span style={{ color: 'var(--c-ink-3)' }}> / </span>
                      <span style={{ color: 'var(--c-neg)' }}>
                        Mala {fmtCompact(data.totalBadDebts)}
                      </span>
                    </div>
                    <div style={{ color: 'var(--c-ink-3)' }}>
                      Cuota {fmtEur(data.monthlyDebt)}/mes
                    </div>
                  </div>
                ) : (
                  <div className="text-[12px] space-y-0.5">
                    <div style={{ color: 'var(--c-ink-2)' }}>Sin deuda activa</div>
                    <div style={{ color: 'var(--c-ink-3)' }}>Libre de cuotas mensuales</div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Fila 2 · Gráfica limpia sin relleno */}
          <section className="p-4 sm:p-6 border-b" style={{ borderColor: 'var(--c-line)' }}>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-5">
              <div>
                <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                  {metric === 'balance' ? 'Evolución de patrimonio' : 'Evolución de inversiones'}
                </h2>
                <p className="text-[12px] tnum mt-1" style={{ color: 'var(--c-ink-2)' }}>
                  {periodDelta ? (
                    <>
                      Periodo {range}:{' '}
                      <span
                        className="font-medium"
                        style={{ color: periodDelta.diff >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
                      >
                        {fmtSignedEur(periodDelta.diff)} ({fmtSignedPct(periodDelta.pct)})
                      </span>
                      {hasRefLine ? ` · Aportado ${fmtEur(refValue)}` : ''}
                    </>
                  ) : hasRefLine ? (
                    `Aportado ${fmtEur(refValue)}`
                  ) : (
                    `Sin serie suficiente para ${range}`
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SegmentedTabs
                  ariaLabel="Serie a mostrar"
                  options={[
                    { id: 'balance', label: 'Patrimonio' },
                    { id: 'investments', label: 'Inversiones' },
                  ]}
                  value={metric}
                  onChange={(next) => {
                    setMetric(next);
                    setHoveredPoint(null);
                  }}
                />

                <SegmentedTabs
                  ariaLabel="Periodo temporal"
                  options={RANGE_OPTIONS}
                  value={range}
                  onChange={(next) => {
                    setRange(next);
                    setHoveredPoint(null);
                  }}
                />
              </div>
            </div>

            {chartData.length >= 2 ? (
              <div className="w-full" style={{ height: 225 }}>
                <ResponsiveContainer width="100%" height={225}>
                  <LineChart
                    data={chartData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={() => setHoveredPoint(null)}
                  >
                    <CartesianGrid vertical={false} stroke="var(--c-line)" strokeOpacity={0.7} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={fmtShortDate}
                      axisLine={{ stroke: 'var(--c-line)' }}
                      tickLine={false}
                      minTickGap={isMobile ? 36 : 48}
                      tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                      dy={6}
                    />
                    <YAxis
                      width={isMobile ? 46 : 52}
                      tickFormatter={fmtAxisK}
                      axisLine={false}
                      tickLine={false}
                      tickCount={4}
                      domain={yDomain}
                      tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                    />
                    {hasRefLine && (
                      <ReferenceLine
                        y={refValue}
                        stroke="var(--c-ink-3)"
                        strokeDasharray="4 4"
                        strokeOpacity={0.65}
                        label={{
                          value: `Aportado ${fmtAxisK(refValue)}`,
                          position: 'insideTopRight',
                          fill: 'var(--c-ink-3)',
                          fontSize: 12,
                        }}
                      />
                    )}
                    <Tooltip
                      content={<LedgerTooltip refValue={hasRefLine ? refValue : null} />}
                      cursor={{ stroke: 'var(--c-line-strong)', strokeWidth: 1 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="var(--c-accent)"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                      activeDot={{
                        r: 4,
                        fill: 'var(--c-accent)',
                        stroke: 'var(--c-surface)',
                        strokeWidth: 2,
                      }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div
                className="h-[180px] flex items-center justify-center text-[13px] text-center px-4"
                style={{ color: 'var(--c-ink-3)' }}
              >
                Se necesitan al menos dos registros para trazar la evolución.
              </div>
            )}
          </section>

          {/* Fila 3 · Libro mayor en 2 columnas cerradas */}
          <section
            className="grid grid-cols-1 lg:grid-cols-12 border-b"
            style={{ borderColor: 'var(--c-line)' }}
          >
            {/* Columna izquierda: Posiciones de cartera */}
            <div
              className="lg:col-span-7 p-4 sm:p-6 border-b lg:border-b-0 lg:border-r flex flex-col justify-between"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                      Posiciones de cartera
                    </h2>
                    <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                      {data.positions.length}{' '}
                      {data.positions.length === 1 ? 'instrumento' : 'instrumentos'}
                    </span>
                  </div>

                  {data.positions.length > 1 && (
                    <div className="flex items-center gap-1 text-[12px]">
                      <span className="mr-1" style={{ color: 'var(--c-ink-3)' }}>
                        Ordenar:
                      </span>
                      {[
                        { id: 'value', label: 'Valor' },
                        { id: 'weight', label: 'Peso' },
                        { id: 'ret', label: 'Rentab.' },
                      ].map((col) => {
                        const active = sortBy === col.id;
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => handleSort(col.id)}
                            className="px-2 py-0.5 rounded-[4px] border inline-flex items-center gap-1 transition-colors cursor-pointer"
                            style={{
                              borderColor: active ? 'var(--c-line-strong)' : 'transparent',
                              backgroundColor: active ? 'var(--c-surface-2)' : 'transparent',
                              color: active ? 'var(--c-ink-1)' : 'var(--c-ink-2)',
                            }}
                          >
                            <span>{col.label}</span>
                            {active &&
                              (sortDir === 'desc' ? (
                                <ArrowDown size={12} />
                              ) : (
                                <ArrowUp size={12} />
                              ))}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {sortedPositions.length === 0 ? (
                  <p className="py-8 text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
                    Sin posiciones activas en cartera.
                  </p>
                ) : (
                  <>
                    {/* Móvil: filas de 2 líneas sin desbordamiento en 390 px */}
                    <div
                      className="sm:hidden border-t divide-y"
                      style={{ borderColor: 'var(--c-line-strong)' }}
                    >
                      {sortedPositions.map((p) => {
                        const pos = p.ret >= 0;
                        const dotColor = ASSET_DOT[p.semantic] || 'var(--c-accent)';
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onSelectInvestment?.(p.raw)}
                            className="w-full py-3 text-left flex items-start justify-between gap-3 transition-colors hover:bg-[var(--c-hover)] cursor-pointer"
                            style={{ borderColor: 'var(--c-line)' }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <span className="text-[13px] font-medium truncate">{p.name}</span>
                              </div>
                              <div
                                className="text-[12px] pl-4 mt-0.5 truncate tnum"
                                style={{ color: 'var(--c-ink-3)' }}
                              >
                                {p.type ? `${p.type} · ` : ''}
                                {fmtPct(p.weight, 1)}
                              </div>
                            </div>
                            <div className="text-right tnum shrink-0">
                              <div className="text-[13px] font-medium">{fmtEur(p.value)}</div>
                              <div
                                className="text-[12px] font-medium"
                                style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                              >
                                {fmtSignedEur(p.ret)} ({fmtSignedPct(p.retPct)})
                              </div>
                            </div>
                          </button>
                        );
                      })}
                      <div
                        className="pt-3 flex items-baseline justify-between text-[13px] font-medium tnum"
                        style={{ borderColor: 'var(--c-line-strong)' }}
                      >
                        <span>Total cartera</span>
                        <span style={{ color: totalPosRet >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}>
                          {fmtEur(data.totalPosVal)} · {fmtSignedPct(totalPosRetPct)}
                        </span>
                      </div>
                    </div>

                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr
                          className="border-t border-b text-[12px]"
                          style={{
                            borderColor: 'var(--c-line-strong)',
                            color: 'var(--c-ink-3)',
                          }}
                        >
                          <th className="py-2.5 pr-3 text-left font-medium">Instrumento</th>
                          <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSort('weight')}
                              className="inline-flex items-center gap-1 cursor-pointer"
                              style={{
                                color: sortBy === 'weight' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                              }}
                            >
                              Peso
                            </button>
                          </th>
                          <th className="py-2.5 px-2 text-right font-medium hidden sm:table-cell whitespace-nowrap">
                            Coste
                          </th>
                          <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSort('value')}
                              className="inline-flex items-center gap-1 cursor-pointer"
                              style={{
                                color: sortBy === 'value' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                              }}
                            >
                              Valor
                            </button>
                          </th>
                          <th className="py-2.5 pl-2 text-right font-medium whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSort('ret')}
                              className="inline-flex items-center gap-1 cursor-pointer"
                              style={{
                                color: sortBy === 'ret' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                              }}
                            >
                              Resultado
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedPositions.map((p, idx) => {
                          const pos = p.ret >= 0;
                          const dotColor = ASSET_DOT[p.semantic] || 'var(--c-accent)';
                          return (
                            <tr
                              key={p.id}
                              tabIndex={0}
                              role="button"
                              onClick={() => onSelectInvestment?.(p.raw)}
                              onKeyDown={(e) => handleRowKeyDown(e, p.raw)}
                              className="transition-colors hover:bg-[var(--c-hover)] cursor-pointer"
                              style={
                                idx > 0
                                  ? { borderTop: '1px solid var(--c-line)' }
                                  : undefined
                              }
                            >
                              <td className="py-3 pr-3 min-w-[140px]">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: dotColor }}
                                  />
                                  <span className="font-medium leading-snug">{p.name}</span>
                                </div>
                                {(p.type || p.symbol) && (
                                  <div
                                    className="text-[12px] pl-4 mt-0.5 truncate max-w-[200px] sm:max-w-none"
                                    style={{ color: 'var(--c-ink-3)' }}
                                  >
                                    {p.type}
                                    {p.type && p.symbol ? ' · ' : ''}
                                    {p.symbol && <span className="font-mono">{p.symbol}</span>}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-2 text-right tnum whitespace-nowrap">
                                <div className="inline-flex flex-col items-end gap-1">
                                  <span style={{ color: 'var(--c-ink-2)' }}>
                                    {fmtPct(p.weight, 1)}
                                  </span>
                                  <div
                                    className="w-12 sm:w-14 h-[3px] overflow-hidden"
                                    style={{ backgroundColor: 'var(--c-surface-2)' }}
                                  >
                                    <div
                                      className="h-full"
                                      style={{
                                        width: `${Math.min(100, p.weight * 2.2)}%`,
                                        backgroundColor: dotColor,
                                      }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td
                                className="py-3 px-2 text-right tnum hidden sm:table-cell whitespace-nowrap"
                                style={{ color: 'var(--c-ink-2)' }}
                              >
                                {fmtEur(p.cost)}
                              </td>
                              <td className="py-3 px-2 text-right font-medium tnum whitespace-nowrap">
                                {fmtEur(p.value)}
                              </td>
                              <td className="py-3 pl-2 text-right tnum whitespace-nowrap">
                                <div
                                  className="font-medium"
                                  style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                                >
                                  {fmtSignedEur(p.ret)}
                                </div>
                                <div
                                  className="text-[12px]"
                                  style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                                >
                                  {fmtSignedPct(p.retPct)}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr
                          className="border-t font-medium text-[13px]"
                          style={{ borderColor: 'var(--c-line-strong)' }}
                        >
                          <td className="pt-3 pr-3">Total cartera</td>
                          <td className="pt-3 px-2 text-right tnum whitespace-nowrap">100,0%</td>
                          <td
                            className="pt-3 px-2 text-right tnum hidden sm:table-cell whitespace-nowrap"
                            style={{ color: 'var(--c-ink-2)' }}
                          >
                            {fmtEur(totalCost)}
                          </td>
                          <td className="pt-3 px-2 text-right tnum whitespace-nowrap">
                            {fmtEur(data.totalPosVal)}
                          </td>
                          <td
                            className="pt-3 pl-2 text-right tnum whitespace-nowrap"
                            style={{ color: totalPosRet >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
                          >
                            <div>{fmtSignedEur(totalPosRet)}</div>
                            <div className="text-[12px]">{fmtSignedPct(totalPosRetPct)}</div>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Columna derecha: Asignación + Entidades + Ventanas de rentabilidad */}
            <div className="lg:col-span-5">
              {/* Arriba: Asignación de activos */}
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em]">
                    Asignación de activos
                  </h2>
                  <SegmentedTabs
                    ariaLabel="Agrupación de activos"
                    options={[
                      { id: 'class', label: 'Clase' },
                      { id: 'type', label: 'Renta' },
                    ]}
                    value={distMode}
                    onChange={setDistMode}
                  />
                </div>

                {activeDistribution.length === 0 ? (
                  <p className="text-[13px] py-2" style={{ color: 'var(--c-ink-3)' }}>
                    Sin datos de distribución.
                  </p>
                ) : (
                  <>
                    <div
                      className="h-[5px] w-full flex gap-[2px] mb-3.5 overflow-hidden"
                      style={{ backgroundColor: 'var(--c-surface-2)' }}
                    >
                      {activeDistribution.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            width: `${item.pct}%`,
                            backgroundColor: ASSET_DOT[item.semantic] || 'var(--c-accent)',
                          }}
                          title={`${item.name}: ${fmtPct(item.pct, 1)}`}
                        />
                      ))}
                    </div>

                    <table className="w-full border-collapse text-[13px]">
                      <tbody>
                        {activeDistribution.map((item, idx) => (
                          <tr
                            key={item.id}
                            style={
                              idx > 0
                                ? { borderTop: '1px solid var(--c-line)' }
                                : undefined
                            }
                          >
                            <td className="py-2 pr-2">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      ASSET_DOT[item.semantic] || 'var(--c-accent)',
                                  }}
                                />
                                <span>{item.name}</span>
                              </span>
                            </td>
                            <td
                              className="py-2 px-2 text-right tnum text-[12px] whitespace-nowrap"
                              style={{ color: 'var(--c-ink-3)' }}
                            >
                              {fmtPct(item.pct, 1)}
                            </td>
                            <td className="py-2 pl-2 text-right font-medium tnum whitespace-nowrap">
                              {fmtEur(item.value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>

              {/* Medio: Entidades depositarias */}
              <div className="p-4 sm:p-6 border-t" style={{ borderColor: 'var(--c-line)' }}>
                <div className="flex items-baseline justify-between gap-2 mb-3.5">
                  <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em]">
                    Entidades depositarias
                  </h2>
                  <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                    {fmtEur(data.totalBanks || data.totalBalance)}
                  </span>
                </div>

                {data.banks.length === 0 ? (
                  <p className="text-[13px] py-2" style={{ color: 'var(--c-ink-3)' }}>
                    Sin entidades registradas.
                  </p>
                ) : (
                  <div>
                    {data.banks.map((bank, idx) => (
                      <div
                        key={bank.bankName}
                        className="py-2.5 first:pt-0 last:pb-0"
                        style={
                          idx > 0
                            ? { borderTop: '1px solid var(--c-line)' }
                            : undefined
                        }
                      >
                        <div className="flex items-baseline justify-between gap-2 text-[13px]">
                          <span className="font-medium truncate">{bank.bankName}</span>
                          <span className="tnum shrink-0 whitespace-nowrap">
                            <span
                              className="text-[12px] mr-2.5"
                              style={{ color: 'var(--c-ink-3)' }}
                            >
                              {fmtPct(bank.pct, 1)}
                            </span>
                            <span className="font-medium">{fmtEur(bank.total)}</span>
                          </span>
                        </div>
                        {bank.subAccounts.length > 0 && (
                          <div className="mt-1 space-y-0.5">
                            {bank.subAccounts.map((sub, subIdx) => (
                              <div
                                key={`${bank.bankName}-${sub.name}-${subIdx}`}
                                className="flex items-center justify-between gap-2 text-[12px]"
                                style={{ color: 'var(--c-ink-2)' }}
                              >
                                <span className="truncate">{sub.name}</span>
                                <span className="tnum shrink-0 whitespace-nowrap">
                                  {fmtEur(sub.value)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Abajo: Ventanas de rentabilidad */}
              <div className="p-4 sm:p-6 border-t" style={{ borderColor: 'var(--c-line)' }}>
                <div className="flex items-baseline justify-between gap-2 mb-3">
                  <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em]">
                    Ventanas de rentabilidad
                  </h2>
                  {hasSp500 && (
                    <span className="text-[12px]" style={{ color: 'var(--c-ink-3)' }}>
                      vs S&amp;P 500
                    </span>
                  )}
                </div>

                {data.periodReturns.length === 0 && !hasAnnualized && !hasSp500 ? (
                  <p className="text-[13px] py-2" style={{ color: 'var(--c-ink-3)' }}>
                    Sin datos de rentabilidad todavía.
                  </p>
                ) : (
                  <>
                    {data.periodReturns.length > 0 && (
                      <table className="w-full border-collapse text-[13px]">
                        <tbody>
                          {data.periodReturns.map((r, idx) => {
                            const pos = (Number(r.amount) || 0) >= 0;
                            return (
                              <tr
                                key={r.key}
                                style={
                                  idx > 0
                                    ? { borderTop: '1px solid var(--c-line)' }
                                    : undefined
                                }
                              >
                                <td className="py-2" style={{ color: 'var(--c-ink-2)' }}>
                                  {r.label}
                                </td>
                                <td
                                  className="py-2 text-right tnum whitespace-nowrap"
                                  style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                                >
                                  {fmtSignedEur(r.amount)}
                                </td>
                                <td
                                  className="py-2 pl-3 text-right font-medium tnum whitespace-nowrap"
                                  style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                                >
                                  {fmtSignedPct(r.pct)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}

                    {(hasAnnualized || hasSp500) && (
                      <div
                        className={`mt-3 pt-3 border-t grid gap-4 text-[12px] ${
                          hasAnnualized && hasSp500 ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                        style={{ borderColor: 'var(--c-line-strong)' }}
                      >
                        {hasAnnualized && (
                          <div>
                            <div style={{ color: 'var(--c-ink-3)' }}>
                              {data.years != null
                                ? `Anualizada (${formatDecimal(data.years, 1)} años)`
                                : 'Anualizada'}
                            </div>
                            <div
                              className="text-[15px] font-medium tnum mt-0.5"
                              style={{
                                color:
                                  Number(data.annualizedPct) >= 0
                                    ? 'var(--c-pos)'
                                    : 'var(--c-neg)',
                              }}
                            >
                              {fmtSignedPct(data.annualizedPct)}
                            </div>
                          </div>
                        )}
                        {hasSp500 && (
                          <div className={hasAnnualized ? 'text-right' : 'text-left'}>
                            <div style={{ color: 'var(--c-ink-3)' }}>
                              {data.sp500?.historicalAnnualReturn != null
                                ? `vs S&P 500 (${fmtPct(data.sp500.historicalAnnualReturn, 1)})`
                                : 'vs S&P 500'}
                            </div>
                            <div
                              className="text-[15px] font-medium tnum mt-0.5"
                              style={{
                                color:
                                  Number(data.sp500.outperformance) >= 0
                                    ? 'var(--c-pos)'
                                    : 'var(--c-neg)',
                              }}
                            >
                              {fmtSignedPct(data.sp500.outperformance)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Fila 4 · Rendimientos históricos anuales */}
          <section className="p-4 sm:p-6">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                Rendimientos históricos anuales
              </h2>
              {historyYearSpan && (
                <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                  {historyYearSpan}
                </span>
              )}
            </div>

            {data.history.length === 0 ? (
              <p className="text-[13px] py-2" style={{ color: 'var(--c-ink-3)' }}>
                Sin historial anual registrado todavía.
              </p>
            ) : (
              <>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full border-collapse text-[13px]">
                    <thead>
                      <tr
                        className="border-t border-b text-[12px]"
                        style={{
                          borderColor: 'var(--c-line-strong)',
                          color: 'var(--c-ink-3)',
                        }}
                      >
                        <th className="py-2.5 pr-3 text-left font-medium">Año</th>
                        <th className="py-2.5 px-3 text-right font-medium">Inicio</th>
                        <th className="py-2.5 px-3 text-right font-medium">Aportado</th>
                        <th className="py-2.5 px-3 text-right font-medium">Retirado</th>
                        <th className="py-2.5 px-3 text-right font-medium">Cierre</th>
                        <th className="py-2.5 px-3 text-right font-medium">Resultado</th>
                        <th className="py-2.5 pl-3 text-right font-medium">Rentabilidad</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.history.map((row, idx) => {
                        const pos = row.result >= 0;
                        return (
                          <tr
                            key={row.year}
                            className="transition-colors hover:bg-[var(--c-hover)]"
                            style={
                              idx > 0
                                ? { borderTop: '1px solid var(--c-line)' }
                                : undefined
                            }
                          >
                            <td className="py-2.5 pr-3 font-medium tnum whitespace-nowrap">
                              {row.year}
                            </td>
                            <td
                              className="py-2.5 px-3 text-right tnum whitespace-nowrap"
                              style={{ color: 'var(--c-ink-2)' }}
                            >
                              {fmtEur(row.start)}
                            </td>
                            <td
                              className="py-2.5 px-3 text-right tnum whitespace-nowrap"
                              style={{ color: 'var(--c-ink-2)' }}
                            >
                              {fmtEur(row.contributed)}
                            </td>
                            <td
                              className="py-2.5 px-3 text-right tnum whitespace-nowrap"
                              style={{ color: 'var(--c-ink-2)' }}
                            >
                              {fmtEur(row.withdrawn)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium tnum whitespace-nowrap">
                              {fmtEur(row.end)}
                            </td>
                            <td
                              className="py-2.5 px-3 text-right font-medium tnum whitespace-nowrap"
                              style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                            >
                              {fmtSignedEur(row.result)}
                            </td>
                            <td
                              className="py-2.5 pl-3 text-right font-medium tnum whitespace-nowrap"
                              style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                            >
                              {fmtSignedPct(row.pct)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Filas editoriales en móvil sin recortes horizontales */}
                <div className="sm:hidden">
                  {data.history.map((row, idx) => {
                    const pos = row.result >= 0;
                    return (
                      <div
                        key={row.year}
                        className="py-3 first:pt-0 last:pb-0 tnum"
                        style={
                          idx > 0
                            ? { borderTop: '1px solid var(--c-line)' }
                            : undefined
                        }
                      >
                        <div className="flex items-baseline justify-between gap-2 text-[13px]">
                          <span className="font-semibold">{row.year}</span>
                          <span
                            className="font-medium whitespace-nowrap"
                            style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                          >
                            {fmtSignedEur(row.result)} ({fmtSignedPct(row.pct)})
                          </span>
                        </div>
                        <div
                          className="mt-1 text-[12px] leading-relaxed"
                          style={{ color: 'var(--c-ink-2)' }}
                        >
                          Inicio {fmtEur(row.start)} · Cierre {fmtEur(row.end)} · Aportado{' '}
                          {fmtEur(row.contributed)}
                          {row.withdrawn > 0 ? ` · Retirado ${fmtEur(row.withdrawn)}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {/* Barra inferior limpia en móvil */}
      {navLinks.mobile.length > 0 && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden ios-bottom-bar fixed bottom-0 inset-x-0 z-40 border-t grid"
          style={{
            backgroundColor: 'var(--c-surface)',
            borderColor: 'var(--c-line)',
            gridTemplateColumns: `repeat(${navLinks.mobile.length}, minmax(0, 1fr))`,
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          {navLinks.mobile.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={active ? 'page' : undefined}
                className="relative h-14 flex flex-col items-center justify-center gap-0.5 min-w-0 px-1 transition-colors"
                style={{ color: active ? 'var(--c-ink-1)' : 'var(--c-ink-3)' }}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2px]"
                    style={{ backgroundColor: 'var(--c-accent)' }}
                  />
                )}
                <Icon size={18} strokeWidth={active ? 2 : 1.65} />
                <span
                  className="text-[12px] leading-none truncate max-w-full"
                  style={{ fontWeight: active ? 500 : 400 }}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
