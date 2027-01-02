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
import { ArrowDown, ArrowUp, Moon, Sun, User } from 'lucide-react';
import Logo from '../Logo';
import { SmartEur } from '../SmartNumber';
import { useTheme } from '../../contexts/ThemeContext';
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

function SegmentedControl({ options, value, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center p-[2px] rounded-[7px] border"
      style={{
        backgroundColor: 'var(--c-surface-2)',
        borderColor: 'var(--c-line)',
      }}
    >
      {options.map((opt) => {
        const id = typeof opt === 'string' ? opt : opt.id;
        const label = typeof opt === 'string' ? opt : opt.label;
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className="px-2.5 h-[26px] rounded-[5px] text-[12px] whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor: active ? 'var(--c-surface)' : 'transparent',
              color: active ? 'var(--c-ink-1)' : 'var(--c-ink-2)',
              fontWeight: active ? 500 : 400,
              boxShadow: active ? '0 1px 2px var(--c-line)' : 'none',
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function SignalTooltip({ active, payload, label, refValue }) {
  if (!active || !payload?.length) return null;
  const val = Number(payload[0].value) || 0;
  const hasRef = refValue != null && refValue > 0;
  const diff = hasRef ? val - refValue : null;

  return (
    <div
      className="rounded-[8px] border px-3 py-2 text-[12px] shadow-sm"
      style={{
        backgroundColor: 'var(--c-surface)',
        borderColor: 'var(--c-line-strong)',
        color: 'var(--c-ink-1)',
      }}
    >
      <div className="font-mono text-[12px] mb-0.5" style={{ color: 'var(--c-ink-3)' }}>
        {fmtShortDate(label)}
      </div>
      <div className="tnum font-semibold text-[13px]">{fmtEur(val, 0)}</div>
      {diff != null && (
        <div
          className="tnum text-[12px] mt-0.5"
          style={{ color: diff >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
        >
          {fmtSignedEur(diff)} vs aportado
        </div>
      )}
    </div>
  );
}

export default function DashboardSignalBrief({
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
  includeBusinessAccounts = false,
  setIncludeBusinessAccounts,
  onOpenBalanceModal,
  onSelectInvestment,
  isDark,
  isMobile, // eslint-disable-line no-unused-vars
  t,
}) {
  const location = useLocation();
  const { currentUser } = useUser();
  const { isDark: themeIsDark, toggleTheme } = useTheme();
  const resolvedIsDark = isDark ?? themeIsDark;

  const [metric, setMetric] = useState('balance');
  const [range, setRange] = useState('6M');
  const [distMode, setDistMode] = useState('class');
  const [posFilter, setPosFilter] = useState('all');
  const [sortBy, setSortBy] = useState('weight');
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

  const {
    totalBalance,
    totalInvestments,
    totalCash,
    cashPct,
    totalDebts,
    totalGoodDebts,
    totalBadDebts,
    monthlyDebt,
    contributed,
    netInvested,
    accRet,
    accRetPct,
    annualizedPct,
    years,
    sp500,
    balanceSeries,
    investSeries,
    distByClass,
    distByType,
    positions,
    banks,
    periodReturns,
    history,
  } = data;

  const { top: topNav, mobile: mobileNav } = useMemo(
    () => buildNavLinks(currentUser, t),
    [currentUser, t]
  );

  const todayLabel = useMemo(() => fmtTodayLabel(), []);
  const userName = currentUser?.name || '';
  const userInitial = userName.trim().charAt(0).toUpperCase();

  const rawSeries = metric === 'balance' ? balanceSeries : investSeries;
  const chartData = useMemo(() => sliceByRange(rawSeries, range), [rawSeries, range]);
  const periodDelta = useMemo(() => computeDelta(chartData), [chartData]);
  const hasChart = chartData.length >= 2;

  const refValue = metric === 'balance' ? contributed : netInvested;
  const hasRef = refValue != null && refValue > 0;
  const defaultValue = metric === 'balance' ? totalBalance : totalInvestments;
  const displayValue = hoveredPoint ? hoveredPoint.value : defaultValue;
  const displayDate = hoveredPoint ? fmtShortDate(hoveredPoint.date) : todayLabel;

  const activeDelta = useMemo(() => {
    if (!hoveredPoint || chartData.length === 0) return periodDelta;
    const first = Number(chartData[0].value) || 0;
    const diff = hoveredPoint.value - first;
    return { diff, pct: first > 0 ? (diff / first) * 100 : 0 };
  }, [hoveredPoint, chartData, periodDelta]);

  const negPositions = useMemo(
    () => positions.filter((p) => p.ret < 0).sort((a, b) => a.ret - b.ret),
    [positions]
  );
  const posPositions = useMemo(() => positions.filter((p) => p.ret >= 0), [positions]);
  const negativeTotal = useMemo(
    () => negPositions.reduce((sum, p) => sum + p.ret, 0),
    [negPositions]
  );

  const coverageMonths = monthlyDebt > 0 ? Math.floor(totalCash / monthlyDebt) : null;
  const goodDebtPct = totalDebts > 0 ? (totalGoodDebts / totalDebts) * 100 : 0;
  const badDebtPct = totalDebts > 0 ? (totalBadDebts / totalDebts) * 100 : 0;
  const totalSubAccounts = useMemo(
    () => banks.reduce((sum, b) => sum + b.subAccounts.length, 0),
    [banks]
  );

  const distItems = distMode === 'class' ? distByClass : distByType;
  const maxWeight = useMemo(() => Math.max(...positions.map((p) => p.weight), 1), [positions]);

  const visiblePositions = useMemo(() => {
    const base =
      posFilter === 'neg' ? negPositions : posFilter === 'pos' ? posPositions : positions;
    const fieldMap = { weight: 'weight', value: 'value', ret: 'retPct' };
    const field = fieldMap[sortBy] || 'weight';
    return [...base].sort((a, b) =>
      sortDir === 'desc' ? b[field] - a[field] : a[field] - b[field]
    );
  }, [posFilter, negPositions, posPositions, positions, sortBy, sortDir]);

  const headline = useMemo(() => {
    const parts = [];
    if (sp500?.outperformance != null) {
      const diff = Number(sp500.outperformance) || 0;
      if (diff > 0) {
        parts.push(`Tu cartera bate al S&P 500 en ${fmtSignedPct(diff, 2)}.`);
      } else if (diff < 0) {
        parts.push(`Tu cartera cede ${fmtPct(Math.abs(diff), 2)} frente al S&P 500.`);
      } else {
        parts.push('Tu cartera iguala al S&P 500.');
      }
    }

    if (positions.length === 0) {
      parts.push('Sin posiciones registradas en cartera.');
    } else if (negPositions.length === 0) {
      parts.push('Todas tus posiciones están en positivo.');
    } else if (negPositions.length === 1) {
      parts.push('1 posición en negativo requiere seguimiento.');
    } else {
      parts.push(`${negPositions.length} posiciones en negativo requieren seguimiento.`);
    }

    return parts.join(' ');
  }, [sp500, positions.length, negPositions.length]);

  const attentionSummary = useMemo(() => {
    if (negPositions.length === 0) {
      return positions.length === 0
        ? 'Añade inversiones para activar el seguimiento'
        : `${posPositions.length} ${posPositions.length === 1 ? 'activo' : 'activos'} sin pérdidas latentes`;
    }
    const preview = negPositions
      .slice(0, 2)
      .map((p) => `${p.name} ${fmtSignedPct(p.retPct)}`)
      .join(' · ');
    return negPositions.length > 2 ? `${preview} · +${negPositions.length - 2} más` : preview;
  }, [negPositions, posPositions.length, positions.length]);

  const historyRangeLabel = useMemo(() => {
    if (history.length === 0) return '';
    const latest = history[0]?.year;
    const earliest = history[history.length - 1]?.year;
    if (!earliest || earliest === latest) return String(latest ?? '');
    return `${earliest}–${latest}`;
  }, [history]);

  const yearsLabel = useMemo(() => {
    if (years == null) return null;
    return Number(years).toLocaleString('es-ES', { maximumFractionDigits: 1 });
  }, [years]);

  const hasAlerts = negPositions.length > 0 || totalBadDebts > 0;
  const scopeValue = includeBusinessAccounts ? 'business' : 'personal';

  const isNavActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  const handleChartMouseMove = (state) => {
    if (!state || !hasChart) return;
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

  const handleJumpToNegative = () => {
    setPosFilter('neg');
    const el = document.getElementById('signal-positions');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectPosition = (pos) => {
    onSelectInvestment?.(pos.raw);
  };

  const handleRowKeyDown = (e, pos) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelectPosition(pos);
    }
  };

  return (
    <div
      className="min-h-screen transition-colors"
      style={{ backgroundColor: 'var(--c-bg)', color: 'var(--c-ink-1)' }}
    >
      {/* Topbar técnica minimalista */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: 'var(--c-surface)',
          borderColor: 'var(--c-line)',
        }}
      >
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-[52px] flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-6 min-w-0 h-full">
            <Link
              to="/"
              className="flex items-center gap-2 shrink-0"
              style={{ color: 'var(--c-ink-1)' }}
            >
              <Logo size={18} />
              <span className="text-[15px] font-semibold tracking-[-0.02em]">Lar</span>
            </Link>

            <nav
              aria-label="Navegación principal"
              className="hidden md:flex items-center gap-5 h-full"
            >
              {topNav.map((item) => {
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
                        className="absolute bottom-0 left-0 right-0 h-[2px]"
                        style={{ backgroundColor: 'var(--c-accent)' }}
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SegmentedControl
              ariaLabel="Ámbito de cuentas"
              options={[
                { id: 'personal', label: 'Personal' },
                { id: 'business', label: 'Negocios' },
              ]}
              value={scopeValue}
              onChange={(next) => setIncludeBusinessAccounts?.(next === 'business')}
            />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedIsDark ? 'Activar modo claro' : 'Activar modo oscuro'}
              className="h-8 w-8 rounded-[7px] border inline-flex items-center justify-center transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--c-line)',
                backgroundColor: 'var(--c-surface)',
                color: 'var(--c-ink-2)',
              }}
            >
              {resolvedIsDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <Link
              to="/profile"
              aria-label="Perfil"
              title={userName || 'Perfil'}
              className="h-8 w-8 rounded-[7px] border inline-flex items-center justify-center text-[12px] font-medium transition-colors"
              style={{
                borderColor:
                  location.pathname === '/profile' ? 'var(--c-accent)' : 'var(--c-line)',
                backgroundColor: 'var(--c-surface)',
                color: location.pathname === '/profile' ? 'var(--c-accent)' : 'var(--c-ink-2)',
              }}
            >
              {userInitial || <User size={14} />}
            </Link>

            <button
              type="button"
              onClick={() => onOpenBalanceModal?.()}
              className="btn-accent h-8 px-2.5 sm:px-3 rounded-[7px] text-[12px] font-medium inline-flex items-center transition-all cursor-pointer whitespace-nowrap"
            >
              <span className="hidden sm:inline">Ver desglose</span>
              <span className="sm:hidden">Desglose</span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="max-w-[1220px] mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-10">
        {/* Franja de Diagnóstico por Excepciones */}
        <section aria-label="Diagnóstico del patrimonio">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h1 className="text-[22px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.2]">
                {headline}
              </h1>
              <p className="mt-1.5 text-[13px] tnum" style={{ color: 'var(--c-ink-2)' }}>
                {todayLabel} · Patrimonio consolidado {fmtEur(totalBalance)}
                {banks.length > 0 &&
                  ` · ${banks.length} ${banks.length === 1 ? 'entidad' : 'entidades'} al día`}
              </p>
            </div>
            <div className="text-[12px] tnum shrink-0" style={{ color: 'var(--c-ink-3)' }}>
              Ámbito {includeBusinessAccounts ? 'Personal y negocios' : 'Personal'}
            </div>
          </div>

          {/* Bandeja horizontal de 3 estados en una sola rejilla cerrada 1px */}
          <div
            className="mt-5 rounded-[10px] border overflow-hidden grid grid-cols-1 md:grid-cols-3"
            style={{
              backgroundColor: 'var(--c-surface)',
              borderColor: 'var(--c-line)',
            }}
          >
            {/* Estado 1: Requiere atención */}
            <div
              className="p-4 sm:p-5 border-b md:border-b-0 md:border-r flex flex-col justify-between"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: hasAlerts ? 'var(--c-neg)' : 'var(--c-pos)',
                      }}
                    />
                    <span>{hasAlerts ? 'Requiere atención' : 'Sin alertas'}</span>
                  </div>
                  {negPositions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleJumpToNegative}
                      className="text-[12px] font-medium transition-opacity hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--c-neg)' }}
                    >
                      Revisar ({negPositions.length})
                    </button>
                  )}
                </div>

                <div className="mt-2.5 text-[15px] font-semibold tnum leading-snug">
                  {positions.length === 0 ? (
                    'Sin posiciones en cartera'
                  ) : negPositions.length === 0 ? (
                    <span style={{ color: 'var(--c-pos)' }}>Todas las posiciones en positivo</span>
                  ) : (
                    <>
                      {negPositions.length}{' '}
                      {negPositions.length === 1 ? 'posición' : 'posiciones'} en negativo{' '}
                      <span style={{ color: 'var(--c-neg)' }}>({fmtSignedEur(negativeTotal)})</span>
                    </>
                  )}
                </div>
                <div className="mt-1 text-[13px] tnum" style={{ color: 'var(--c-ink-2)' }}>
                  {totalBadDebts > 0 ? (
                    <>
                      Deuda mala{' '}
                      <span className="font-medium" style={{ color: 'var(--c-neg)' }}>
                        {fmtEur(totalBadDebts)}
                      </span>
                    </>
                  ) : totalDebts > 0 ? (
                    <>Sin deuda mala · Deuda buena {fmtEur(totalGoodDebts)}</>
                  ) : (
                    'Sin pasivos activos'
                  )}
                </div>
              </div>

              <div
                className="mt-2.5 text-[12px] tnum truncate"
                style={{ color: 'var(--c-ink-3)' }}
                title={attentionSummary}
              >
                {attentionSummary}
              </div>
            </div>

            {/* Estado 2: Cobertura y liquidez */}
            <div
              className="p-4 sm:p-5 border-b md:border-b-0 md:border-r flex flex-col justify-between"
              style={{ borderColor: 'var(--c-line)' }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--c-info)' }}
                    />
                    <span>Cobertura y liquidez</span>
                  </div>
                  <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                    {fmtPct(cashPct, 1)} del total
                  </span>
                </div>

                <div className="mt-2.5 text-[15px] font-semibold tnum leading-snug">
                  {fmtEur(totalCash)} en efectivo
                </div>
                <div className="mt-1 text-[13px] tnum" style={{ color: 'var(--c-ink-2)' }}>
                  {coverageMonths != null
                    ? `${coverageMonths} ${coverageMonths === 1 ? 'mes' : 'meses'} de cuota cubiertos`
                    : 'Sin cuotas mensuales de deuda'}
                </div>
              </div>

              <div className="mt-2.5 text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                {monthlyDebt > 0
                  ? `Cuota de pasivos ${fmtEur(monthlyDebt)}/mes`
                  : 'Sin compromisos mensuales de pasivos'}
              </div>
            </div>

            {/* Estado 3: Rendimiento al día */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: accRet >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                      }}
                    />
                    <span>Rendimiento al día</span>
                  </div>
                  {sp500?.outperformance != null && (
                    <span
                      className="text-[12px] font-medium tnum"
                      style={{
                        color: sp500.outperformance >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                      }}
                    >
                      {fmtSignedPct(sp500.outperformance)} vs S&P
                    </span>
                  )}
                </div>

                <div className="mt-2.5 text-[15px] font-semibold tnum leading-snug">
                  <span style={{ color: accRet >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}>
                    {fmtSignedPct(accRetPct)}
                  </span>{' '}
                  acumulado ({fmtSignedEur(accRet)})
                </div>
                <div className="mt-1 text-[13px] tnum" style={{ color: 'var(--c-ink-2)' }}>
                  {annualizedPct != null && yearsLabel != null
                    ? `Anualizada ${fmtSignedPct(annualizedPct)} en ${yearsLabel} años`
                    : annualizedPct != null
                      ? `Anualizada ${fmtSignedPct(annualizedPct)}`
                      : `Cartera invertida ${fmtEur(totalInvestments)}`}
                </div>
              </div>

              <div className="mt-2.5 text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                {contributed != null && netInvested != null
                  ? `Aportado ${fmtEur(contributed)} · Neto invertido ${fmtEur(netInvested)}`
                  : contributed != null
                    ? `Aportado ${fmtEur(contributed)}`
                    : `Cartera actual ${fmtEur(totalInvestments)}`}
              </div>
            </div>
          </div>
        </section>

        {/* Bloque principal: Evolución + Panel de señales */}
        <section className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-5 mt-5">
          {/* Izquierda: Evolución con hover-scrubbing */}
          <div
            className="rounded-[10px] border p-4 sm:p-5 flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--c-surface)',
              borderColor: 'var(--c-line)',
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <div
                  className="flex items-center gap-2 text-[12px]"
                  style={{ color: 'var(--c-ink-2)' }}
                >
                  <span>
                    {metric === 'balance'
                      ? 'Evolución del patrimonio'
                      : 'Evolución de inversiones'}
                  </span>
                  <span style={{ color: 'var(--c-ink-3)' }}>·</span>
                  <span className="tnum inline-flex items-center gap-1.5">
                    {hoveredPoint && (
                      <span
                        className="inline-block w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--c-accent)' }}
                      />
                    )}
                    {displayDate}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <SmartEur
                    value={displayValue}
                    className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.03em] leading-none"
                  />
                  {activeDelta != null && (
                    <span
                      className="text-[13px] font-medium tnum"
                      style={{
                        color: activeDelta.diff >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                      }}
                    >
                      {fmtSignedEur(activeDelta.diff)} ({fmtSignedPct(activeDelta.pct)})
                    </span>
                  )}
                </div>

                {hasRef && (
                  <div className="mt-1.5 text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                    Referencia aportado {fmtEur(refValue)} · Diferencia{' '}
                    <span
                      style={{
                        color: displayValue - refValue >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                      }}
                    >
                      {fmtSignedEur(displayValue - refValue)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  ariaLabel="Serie del gráfico"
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
                <SegmentedControl
                  ariaLabel="Rango temporal"
                  options={RANGE_OPTIONS}
                  value={range}
                  onChange={(next) => {
                    setRange(next);
                    setHoveredPoint(null);
                  }}
                />
              </div>
            </div>

            <div className="mt-5 w-full h-[230px]">
              {hasChart ? (
                <ResponsiveContainer width="100%" height={230}>
                  <AreaChart
                    data={chartData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={() => setHoveredPoint(null)}
                  >
                    <defs>
                      <linearGradient id="signalBriefGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--c-accent)" stopOpacity={0.16} />
                        <stop offset="100%" stopColor="var(--c-accent)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--c-line)" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={fmtShortDate}
                      minTickGap={42}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                    />
                    <YAxis
                      width={52}
                      tickFormatter={fmtAxisK}
                      domain={['auto', 'auto']}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: 'var(--c-ink-3)' }}
                    />
                    <Tooltip
                      content={<SignalTooltip refValue={refValue} />}
                      cursor={{ stroke: 'var(--c-line-strong)', strokeWidth: 1 }}
                    />
                    {hasRef && (
                      <ReferenceLine
                        y={refValue}
                        stroke="var(--c-ink-3)"
                        strokeDasharray="4 4"
                        label={{
                          value: `Aportado ${fmtCompact(refValue)}`,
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
                      strokeWidth={1.85}
                      fill="url(#signalBriefGrad)"
                      isAnimationActive={false}
                      activeDot={{
                        r: 3.5,
                        fill: 'var(--c-accent)',
                        stroke: 'var(--c-surface)',
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div
                  className="h-full flex items-center justify-center text-[13px] rounded-[8px] border border-dashed"
                  style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-3)' }}
                >
                  Sin suficientes puntos históricos para mostrar la evolución
                </div>
              )}
            </div>
          </div>

          {/* Derecha: Panel de señales con divisores internos limpios (cero sub-tarjetas) */}
          <div
            className="rounded-[10px] border flex flex-col divide-y"
            style={{
              backgroundColor: 'var(--c-surface)',
              borderColor: 'var(--c-line)',
            }}
          >
            {/* Ventanas de rentabilidad */}
            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--c-line)' }}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[14px] font-semibold">Ventanas de rentabilidad</h2>
                <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                  Cartera
                </span>
              </div>

              {periodReturns.length > 0 ? (
                <div className="space-y-2 text-[13px]">
                  {periodReturns.map((r) => {
                    const pos = (Number(r.amount) || 0) >= 0;
                    return (
                      <div key={r.key} className="flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--c-ink-2)' }}>{r.label}</span>
                        <div className="flex items-center gap-3 tnum">
                          <span>{fmtSignedEur(r.amount)}</span>
                          <span
                            className="w-16 text-right font-medium"
                            style={{ color: pos ? 'var(--c-pos)' : 'var(--c-neg)' }}
                          >
                            {fmtSignedPct(r.pct)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {sp500?.outperformance != null && (
                    <div
                      className="pt-2 mt-2 border-t flex items-center justify-between gap-2"
                      style={{ borderColor: 'var(--c-line)' }}
                    >
                      <span style={{ color: 'var(--c-ink-2)' }}>
                        {sp500.historicalAnnualReturn != null
                          ? `vs S&P 500 (${fmtPct(sp500.historicalAnnualReturn, 1)})`
                          : 'vs S&P 500'}
                      </span>
                      <span
                        className="font-medium tnum"
                        style={{
                          color: sp500.outperformance >= 0 ? 'var(--c-pos)' : 'var(--c-neg)',
                        }}
                      >
                        {fmtSignedPct(sp500.outperformance)} anual
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
                  Sin datos de rentabilidad disponibles
                </p>
              )}
            </div>

            {/* Distribución */}
            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--c-line)' }}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[14px] font-semibold">Distribución</h2>
                <SegmentedControl
                  ariaLabel="Modo de distribución"
                  options={[
                    { id: 'class', label: 'Clase' },
                    { id: 'type', label: 'Renta' },
                  ]}
                  value={distMode}
                  onChange={setDistMode}
                />
              </div>

              {distItems.length > 0 ? (
                <>
                  <div
                    className="h-[6px] w-full rounded-[2px] overflow-hidden flex gap-[2px] mb-3.5"
                    style={{ backgroundColor: 'var(--c-surface-2)' }}
                  >
                    {distItems.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          width: `${item.pct}%`,
                          backgroundColor: ASSET_DOT[item.semantic] || 'var(--c-ink-3)',
                        }}
                      />
                    ))}
                  </div>

                  <div className="space-y-2 text-[13px]">
                    {distItems.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: ASSET_DOT[item.semantic] || 'var(--c-ink-3)',
                            }}
                          />
                          <span className="truncate" style={{ color: 'var(--c-ink-2)' }}>
                            {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tnum shrink-0">
                          <span className="font-medium">{fmtEur(item.value)}</span>
                          <span
                            className="w-11 text-right text-[12px]"
                            style={{ color: 'var(--c-ink-3)' }}
                          >
                            {fmtPct(item.pct, 1)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
                  Sin activos para distribuir
                </p>
              )}
            </div>

            {/* Pasivos */}
            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--c-line)' }}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[14px] font-semibold">Pasivos</h2>
                <span className="text-[13px] font-semibold tnum">{fmtEur(totalDebts)}</span>
              </div>

              {totalDebts > 0 ? (
                <>
                  <div
                    className="h-[5px] w-full rounded-[2px] overflow-hidden flex gap-[2px] mb-3"
                    style={{ backgroundColor: 'var(--c-surface-2)' }}
                  >
                    {totalGoodDebts > 0 && (
                      <div
                        style={{
                          width: `${goodDebtPct}%`,
                          backgroundColor: 'var(--c-info)',
                        }}
                      />
                    )}
                    {totalBadDebts > 0 && (
                      <div
                        style={{
                          width: `${Math.max(badDebtPct, 2)}%`,
                          backgroundColor: 'var(--c-neg)',
                        }}
                      />
                    )}
                  </div>

                  <div className="space-y-1.5 text-[13px] tnum">
                    <div className="flex items-center justify-between">
                      <span
                        className="inline-flex items-center gap-2"
                        style={{ color: 'var(--c-ink-2)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--c-info)' }}
                        />
                        Deuda buena
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-medium">{fmtEur(totalGoodDebts)}</span>
                        <span
                          className="w-11 text-right text-[12px]"
                          style={{ color: 'var(--c-ink-3)' }}
                        >
                          {fmtPct(goodDebtPct, 1)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span
                        className="inline-flex items-center gap-2"
                        style={{ color: 'var(--c-ink-2)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--c-neg)' }}
                        />
                        Deuda mala
                      </span>
                      <div className="flex items-center gap-3">
                        <span
                          className="font-medium"
                          style={{
                            color: totalBadDebts > 0 ? 'var(--c-neg)' : 'var(--c-ink-2)',
                          }}
                        >
                          {fmtEur(totalBadDebts)}
                        </span>
                        <span
                          className="w-11 text-right text-[12px]"
                          style={{ color: 'var(--c-ink-3)' }}
                        >
                          {fmtPct(badDebtPct, 1)}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
                  Sin deudas registradas
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Tabla protagonista de Posiciones */}
        <section
          id="signal-positions"
          className="mt-5 rounded-[10px] border overflow-hidden"
          style={{
            backgroundColor: 'var(--c-surface)',
            borderColor: 'var(--c-line)',
          }}
        >
          <div
            className="px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--c-line)' }}
          >
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-[14px] font-semibold">Posiciones</h2>
              <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                {visiblePositions.length} de {positions.length} activos · {fmtEur(totalInvestments)}
              </span>
            </div>

            <SegmentedControl
              ariaLabel="Filtrar posiciones"
              options={[
                { id: 'all', label: `Todas (${positions.length})` },
                { id: 'neg', label: `Negativo (${negPositions.length})` },
                { id: 'pos', label: `Positivo (${posPositions.length})` },
              ]}
              value={posFilter}
              onChange={setPosFilter}
            />
          </div>

          {visiblePositions.length === 0 ? (
            <div className="px-4 sm:px-5 py-8 text-center text-[13px]" style={{ color: 'var(--c-ink-3)' }}>
              {positions.length === 0
                ? 'No hay posiciones en cartera todavía.'
                : posFilter === 'neg'
                  ? 'No hay posiciones en negativo.'
                  : 'No hay posiciones en positivo.'}
            </div>
          ) : (
            <>
              {/* Desktop: tabla de 5 columnas */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr
                      className="border-b text-left text-[12px]"
                      style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-3)' }}
                    >
                      <th className="py-2.5 pl-5 pr-3 font-medium">Activo</th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('weight')}
                          className="inline-flex items-center gap-1 cursor-pointer"
                          style={{
                            color: sortBy === 'weight' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                          }}
                        >
                          <span>Peso</span>
                          {sortBy === 'weight' &&
                            (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">Coste</th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('value')}
                          className="inline-flex items-center gap-1 cursor-pointer"
                          style={{
                            color: sortBy === 'value' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                          }}
                        >
                          <span>Valor</span>
                          {sortBy === 'value' &&
                            (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      </th>
                      <th className="py-2.5 pl-3 pr-5 font-medium text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('ret')}
                          className="inline-flex items-center gap-1 cursor-pointer"
                          style={{
                            color: sortBy === 'ret' ? 'var(--c-ink-1)' : 'var(--c-ink-3)',
                          }}
                        >
                          <span>Resultado</span>
                          {sortBy === 'ret' &&
                            (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--c-line)' }}>
                    {visiblePositions.map((p) => {
                      const isNeg = p.ret < 0;
                      const meta = [p.symbol, p.type].filter(Boolean).join(' · ');
                      return (
                        <tr
                          key={p.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectPosition(p)}
                          onKeyDown={(e) => handleRowKeyDown(e, p)}
                          className="transition-colors hover:bg-[var(--c-hover)] cursor-pointer"
                          style={{ borderColor: 'var(--c-line)' }}
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: isNeg
                                    ? 'var(--c-neg)'
                                    : ASSET_DOT[p.semantic] || 'var(--c-ink-3)',
                                }}
                              />
                              <div className="min-w-0">
                                <div className="font-medium truncate">{p.name}</div>
                                {meta && (
                                  <div
                                    className="font-mono text-[12px] truncate"
                                    style={{ color: 'var(--c-ink-3)' }}
                                  >
                                    {meta}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right tnum">
                            <div className="inline-flex items-center justify-end gap-2.5">
                              <div
                                className="hidden md:block w-16 h-[4px] rounded-[2px] overflow-hidden"
                                style={{ backgroundColor: 'var(--c-surface-2)' }}
                              >
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${(p.weight / maxWeight) * 100}%`,
                                    backgroundColor: 'var(--c-ink-3)',
                                  }}
                                />
                              </div>
                              <span style={{ color: 'var(--c-ink-2)' }}>{fmtPct(p.weight, 1)}</span>
                            </div>
                          </td>

                          <td
                            className="py-3 px-3 text-right tnum"
                            style={{ color: 'var(--c-ink-2)' }}
                          >
                            {fmtEur(p.cost)}
                          </td>

                          <td className="py-3 px-3 text-right tnum font-medium">
                            {fmtEur(p.value)}
                          </td>

                          <td className="py-3 pl-3 pr-5 text-right tnum">
                            {isNeg ? (
                              <div className="inline-flex flex-col items-end">
                                <span
                                  className="px-2 py-0.5 rounded-[5px] font-semibold"
                                  style={{
                                    backgroundColor: 'var(--c-neg-bg)',
                                    color: 'var(--c-neg)',
                                  }}
                                >
                                  {fmtSignedPct(p.retPct)}
                                </span>
                                <span
                                  className="text-[12px] mt-0.5 font-medium"
                                  style={{ color: 'var(--c-neg)' }}
                                >
                                  {fmtSignedEur(p.ret)}
                                </span>
                              </div>
                            ) : (
                              <div>
                                <div className="font-medium" style={{ color: 'var(--c-ink-1)' }}>
                                  {fmtSignedPct(p.retPct)}
                                </div>
                                <div className="text-[12px]" style={{ color: 'var(--c-ink-2)' }}>
                                  {fmtSignedEur(p.ret)}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Móvil (390px): filas de 2 líneas sin scroll horizontal */}
              <div className="sm:hidden divide-y" style={{ borderColor: 'var(--c-line)' }}>
                {visiblePositions.map((p) => {
                  const isNeg = p.ret < 0;
                  const meta = [p.symbol, p.type, fmtPct(p.weight, 1)].filter(Boolean).join(' · ');
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPosition(p)}
                      className="w-full text-left px-4 py-3 transition-colors hover:bg-[var(--c-hover)] cursor-pointer"
                      style={{ borderColor: 'var(--c-line)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: isNeg
                                ? 'var(--c-neg)'
                                : ASSET_DOT[p.semantic] || 'var(--c-ink-3)',
                            }}
                          />
                          <span className="text-[13px] font-medium truncate">{p.name}</span>
                        </div>
                        <span className="text-[13px] font-semibold tnum shrink-0">
                          {fmtEur(p.value)}
                        </span>
                      </div>

                      <div className="mt-1.5 pl-4 flex items-center justify-between gap-2 text-[12px]">
                        <span
                          className="font-mono truncate min-w-0"
                          style={{ color: 'var(--c-ink-3)' }}
                        >
                          {meta}
                        </span>
                        {isNeg ? (
                          <span className="inline-flex items-center gap-1.5 tnum shrink-0">
                            <span
                              className="px-1.5 py-0.5 rounded-[5px] font-semibold"
                              style={{
                                backgroundColor: 'var(--c-neg-bg)',
                                color: 'var(--c-neg)',
                              }}
                            >
                              {fmtSignedPct(p.retPct)}
                            </span>
                            <span className="font-medium" style={{ color: 'var(--c-neg)' }}>
                              {fmtSignedEur(p.ret)}
                            </span>
                          </span>
                        ) : (
                          <span className="tnum shrink-0" style={{ color: 'var(--c-ink-2)' }}>
                            <span className="font-medium" style={{ color: 'var(--c-ink-1)' }}>
                              {fmtSignedPct(p.retPct)}
                            </span>{' '}
                            · {fmtSignedEur(p.ret)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Pie 2 columnas: Entidades + Rendimientos históricos */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
          {/* Entidades */}
          <div
            className="rounded-[10px] border overflow-hidden flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--c-surface)',
              borderColor: 'var(--c-line)',
            }}
          >
            <div>
              <div
                className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--c-line)' }}
              >
                <h2 className="text-[14px] font-semibold">Entidades</h2>
                <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                  {banks.length} {banks.length === 1 ? 'banco' : 'bancos'} · {totalSubAccounts}{' '}
                  {totalSubAccounts === 1 ? 'subcuenta' : 'subcuentas'}
                </span>
              </div>

              {banks.length > 0 ? (
                <div className="divide-y" style={{ borderColor: 'var(--c-line)' }}>
                  {banks.map((bank) => (
                    <div
                      key={bank.bankName}
                      className="px-4 sm:px-5 py-3.5"
                      style={{ borderColor: 'var(--c-line)' }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-semibold truncate">{bank.bankName}</span>
                        <div className="flex items-center gap-3 tnum shrink-0">
                          <span className="font-medium">{fmtEur(bank.total)}</span>
                          <span
                            className="w-11 text-right text-[12px]"
                            style={{ color: 'var(--c-ink-3)' }}
                          >
                            {fmtPct(bank.pct, 1)}
                          </span>
                        </div>
                      </div>

                      <div
                        className="mt-2 h-[3px] w-full rounded-[1px] overflow-hidden"
                        style={{ backgroundColor: 'var(--c-surface-2)' }}
                      >
                        <div
                          className="h-full"
                          style={{
                            width: `${bank.pct}%`,
                            backgroundColor: 'var(--c-accent)',
                          }}
                        />
                      </div>

                      {bank.subAccounts.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {bank.subAccounts.map((sub, idx) => (
                            <div
                              key={`${bank.bankName}-${sub.name || idx}`}
                              className="flex items-center justify-between gap-2 text-[12px] tnum"
                              style={{ color: 'var(--c-ink-2)' }}
                            >
                              <span className="truncate">{sub.name}</span>
                              <span className="shrink-0">{fmtEur(sub.value)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className="px-4 sm:px-5 py-8 text-center text-[13px]"
                  style={{ color: 'var(--c-ink-3)' }}
                >
                  Sin entidades con saldo
                </div>
              )}
            </div>

            <div
              className="px-4 sm:px-5 py-3 border-t flex items-center justify-between text-[12px] tnum"
              style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-2)' }}
            >
              <span>Total consolidado</span>
              <span className="font-semibold" style={{ color: 'var(--c-ink-1)' }}>
                {fmtEur(totalBalance)}
              </span>
            </div>
          </div>

          {/* Rendimientos históricos */}
          <div
            className="rounded-[10px] border overflow-hidden flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--c-surface)',
              borderColor: 'var(--c-line)',
            }}
          >
            <div>
              <div
                className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--c-line)' }}
              >
                <h2 className="text-[14px] font-semibold">Rendimientos históricos</h2>
                {historyRangeLabel && (
                  <span className="text-[12px] tnum" style={{ color: 'var(--c-ink-3)' }}>
                    {historyRangeLabel}
                  </span>
                )}
              </div>

              {history.length > 0 ? (
                <>
                  {/* Desktop */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr
                          className="border-b text-left text-[12px]"
                          style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-3)' }}
                        >
                          <th className="py-2.5 pl-5 pr-3 font-medium">Año</th>
                          <th className="py-2.5 px-3 font-medium text-right">Inicio</th>
                          <th className="py-2.5 px-3 font-medium text-right">Aportado</th>
                          <th className="py-2.5 px-3 font-medium text-right">Cierre</th>
                          <th className="py-2.5 pl-3 pr-5 font-medium text-right">Resultado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--c-line)' }}>
                        {history.map((row) => {
                          const isNeg = row.result < 0;
                          return (
                            <tr
                              key={row.year}
                              className="transition-colors hover:bg-[var(--c-hover)]"
                              style={{ borderColor: 'var(--c-line)' }}
                            >
                              <td className="py-3 pl-5 pr-3 font-medium tnum">{row.year}</td>
                              <td
                                className="py-3 px-3 text-right tnum"
                                style={{ color: 'var(--c-ink-2)' }}
                              >
                                {fmtEur(row.start)}
                              </td>
                              <td
                                className="py-3 px-3 text-right tnum"
                                style={{ color: 'var(--c-ink-2)' }}
                              >
                                {fmtEur(row.contributed)}
                              </td>
                              <td className="py-3 px-3 text-right tnum font-medium">
                                {fmtEur(row.end)}
                              </td>
                              <td className="py-3 pl-3 pr-5 text-right tnum">
                                <div
                                  className="font-medium"
                                  style={{ color: isNeg ? 'var(--c-neg)' : 'var(--c-pos)' }}
                                >
                                  {fmtSignedPct(row.pct)}
                                </div>
                                <div
                                  className="text-[12px]"
                                  style={{ color: isNeg ? 'var(--c-neg)' : 'var(--c-ink-2)' }}
                                >
                                  {fmtSignedEur(row.result)}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Móvil: filas de 2 líneas */}
                  <div className="sm:hidden divide-y" style={{ borderColor: 'var(--c-line)' }}>
                    {history.map((row) => {
                      const isNeg = row.result < 0;
                      return (
                        <div
                          key={row.year}
                          className="px-4 py-3 tnum"
                          style={{ borderColor: 'var(--c-line)' }}
                        >
                          <div className="flex items-baseline justify-between gap-2 text-[13px]">
                            <span className="font-semibold">{row.year}</span>
                            <span
                              className="font-medium"
                              style={{ color: isNeg ? 'var(--c-neg)' : 'var(--c-pos)' }}
                            >
                              {fmtSignedPct(row.pct)} · {fmtSignedEur(row.result)}
                            </span>
                          </div>
                          <div
                            className="mt-1 text-[12px]"
                            style={{ color: 'var(--c-ink-3)' }}
                          >
                            Inicio {fmtEur(row.start)} · Aport. {fmtEur(row.contributed)} · Cierre{' '}
                            {fmtEur(row.end)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div
                  className="px-4 sm:px-5 py-8 text-center text-[13px]"
                  style={{ color: 'var(--c-ink-3)' }}
                >
                  Sin historial anual todavía
                </div>
              )}
            </div>

            <div
              className="px-4 sm:px-5 py-3 border-t flex items-center justify-between gap-2 text-[12px] tnum"
              style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-2)' }}
            >
              <span>
                {yearsLabel != null
                  ? `Acumulado cartera (${yearsLabel} años)`
                  : 'Acumulado cartera'}
              </span>
              <span
                className="font-semibold shrink-0"
                style={{ color: accRet >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }}
              >
                {fmtSignedEur(accRet)} ({fmtSignedPct(accRetPct)})
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* Barra inferior fija móvil */}
      {mobileNav.length > 0 && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden ios-bottom-bar fixed bottom-0 inset-x-0 z-40 border-t h-[60px]"
          style={{
            backgroundColor: 'var(--c-surface)',
            borderColor: 'var(--c-line)',
          }}
        >
          <div
            className="h-full grid"
            style={{ gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))` }}
          >
            {mobileNav.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? 'page' : undefined}
                  className="relative flex flex-col items-center justify-center gap-1 min-w-0 px-1 transition-colors"
                  style={{ color: active ? 'var(--c-accent)' : 'var(--c-ink-3)' }}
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
          </div>
        </nav>
      )}
    </div>
  );
}
