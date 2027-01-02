import {
  LayoutDashboard,
  Wallet,
  TrendingUp,
  PiggyBank,
  AlertCircle,
} from 'lucide-react';
import { formatDecimal, numberFormat } from '../../utils/format';
import { hasModule } from '../../utils/modules';

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const ASSET_TYPE_LABELS = {
  fund: 'Fondo',
  etf: 'ETF',
  stock: 'Acción',
  bond: 'Bono',
  crypto: 'Cripto',
  automated_portfolio: 'Cartera',
  other: 'Otro',
};

export const ASSET_DOT = {
  variable: 'var(--c-pos)',
  fixed: 'var(--c-info)',
  cash: 'var(--c-ink-3)',
  alternative: 'var(--c-alt)',
  mixed: 'var(--c-accent)',
};

export const RANGE_OPTIONS = [
  { id: '1M', label: '1M', days: 30 },
  { id: '3M', label: '3M', days: 90 },
  { id: '6M', label: '6M', days: 180 },
  { id: 'Todo', label: 'Todo', days: null },
];

export const fmtEur = (n, decimals = 0) =>
  numberFormat({
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(n) || 0);

export const fmtSignedEur = (n) => {
  const v = Number(n) || 0;
  const f = fmtEur(Math.abs(v), 0);
  return v > 0 ? `+${f}` : v < 0 ? `-${f}` : f;
};

export const fmtPct = (n, digits = 2) => `${formatDecimal(Number(n) || 0, digits)}%`;

export const fmtSignedPct = (n, digits = 2) => {
  const v = Number(n) || 0;
  const f = fmtPct(Math.abs(v), digits);
  return v > 0 ? `+${f}` : v < 0 ? `-${f}` : f;
};

export const fmtAxisK = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.', ',')}M\u00A0€`;
  if (Math.abs(v) >= 1000) return `${Math.round(v / 1000)}k\u00A0€`;
  return `${Math.round(v)}\u00A0€`;
};

export const fmtCompact = (n) => {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${formatDecimal(abs / 1_000_000, 1).replace(/,0$/, '')}M\u00A0€`;
  }
  if (abs >= 1000) {
    return `${sign}${formatDecimal(abs / 1000, 1).replace(/,0$/, '')}k\u00A0€`;
  }
  return fmtEur(v, 0);
};

export const fmtShortDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '';
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
};

export const fmtTodayLabel = () => {
  const d = new Date();
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export const sliceByRange = (series, rangeId) => {
  if (!series || !series.length) return [];
  const opt = RANGE_OPTIONS.find((r) => r.id === rangeId);
  if (!opt || !opt.days || series.length <= 2) return series;
  const lastTs = new Date(series[series.length - 1].date).getTime();
  if (Number.isNaN(lastTs)) return series.slice(-Math.min(opt.days, series.length));
  const cutoff = lastTs - opt.days * 86_400_000;
  const filtered = series.filter((pt) => {
    const ts = new Date(pt.date).getTime();
    return !Number.isNaN(ts) && ts >= cutoff;
  });
  return filtered.length >= 2 ? filtered : series.slice(-Math.min(2, series.length));
};

export const computeDelta = (series) => {
  if (!series || series.length < 2) return null;
  const first = Number(series[0].value) || 0;
  const last = Number(series[series.length - 1].value) || 0;
  const diff = last - first;
  return { diff, pct: first > 0 ? (diff / first) * 100 : 0 };
};

export const resolveSemanticClass = (item) => {
  if (!item) return 'variable';
  if (item.isAlternative || item.id === 'alternative') return 'alternative';
  if (item.assetClass === 'fixed_income' || item.id === 'fixed_short' || item.id === 'fixed_medium') {
    return 'fixed';
  }
  if (item.assetClass === 'variable_income' || item.id === 'variable') return 'variable';
  if (item.assetClass === 'mixed') return 'mixed';
  const name = String(item.name || '').toLowerCase();
  if (name.includes('efectivo') || name.includes('cash') || name.includes('liquidez')) return 'cash';
  if (name.includes('fija')) return 'fixed';
  if (name.includes('alternat')) return 'alternative';
  return 'variable';
};

// Mismos permisos que Layout.jsx para no enseñar enlaces a módulos sin acceso
export function buildNavLinks(currentUser, t) {
  const isAdmin = currentUser?.role === 'admin' || currentUser?.id === 'javier';
  const hasFinance = hasModule(currentUser, 'finances');
  const hasPortfolioBuilder =
    isAdmin || (currentUser?.permissions?.portfolioBuilder && currentUser?.id !== 'test-dca');
  const hasFinancesAccess =
    hasFinance && (isAdmin || (currentUser?.permissions?.canAccessFinances ?? true));
  const hasBusinessesAccess =
    hasFinance && (isAdmin || (currentUser?.permissions?.canAccessBusinesses ?? true));
  const hasConga = hasModule(currentUser, 'conga');

  const top = [];
  if (hasFinance) {
    top.push(
      { label: t ? t('sidebar.dashboard') : 'Resumen', href: '/' },
      { label: t ? t('sidebar.accounts') : 'Cuentas', href: '/accounts' },
      { label: t ? t('sidebar.investments') : 'Inversiones', href: '/investments' }
    );
    if (hasFinancesAccess) {
      top.push({ label: t ? t('sidebar.finances') : 'Movimientos', href: '/finances' });
    }
    top.push({ label: t ? t('sidebar.debts') : 'Deudas', href: '/debts' });
    if (hasPortfolioBuilder) {
      top.push({ label: t ? t('sidebar.portfolioBuilder') : 'Carteras', href: '/portfolio-builder' });
    }
    if (hasBusinessesAccess) {
      top.push({ label: t ? t('sidebar.businesses') : 'Negocios', href: '/businesses' });
    }
  }
  if (hasConga) {
    top.push({ label: t ? t('sidebar.cleaning') : 'Limpieza', href: '/conga' });
  }

  const mobile = hasFinance
    ? [
        { label: 'Resumen', href: '/', icon: LayoutDashboard },
        { label: 'Cuentas', href: '/accounts', icon: Wallet },
        { label: 'Cartera', href: '/investments', icon: TrendingUp },
        ...(hasFinancesAccess ? [{ label: 'Movs', href: '/finances', icon: PiggyBank }] : []),
        { label: 'Deudas', href: '/debts', icon: AlertCircle },
      ]
    : [];

  return { top, mobile };
}

export function normalizeDashboardData({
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
}) {
  const totalBalance = Number(stats?.totalBalance) || 0;
  const totalInvestments = Number(stats?.totalInvestments) || 0;
  const totalCash = Number(stats?.totalCashSavings) || 0;
  const totalAssets = totalInvestments + totalCash;
  const investedPct = totalAssets > 0 ? (totalInvestments / totalAssets) * 100 : 0;
  const cashPct = totalAssets > 0 ? (totalCash / totalAssets) * 100 : 0;

  const totalDebts = Number(stats?.totalDebts) || 0;
  const totalGoodDebts = Number(stats?.totalGoodDebts) || 0;
  const totalBadDebts = Number(stats?.totalBadDebts) || 0;
  const monthlyDebt = Number(stats?.totalMonthlyDebtPayments) || 0;
  const contributed =
    contributedCapital ?? stats?.capitalAportadoIncluyeEfectivo ?? stats?.netInvestedCapital ?? null;
  const netInvested = stats?.netInvestedCapital ?? contributed;

  const accRet = accumulatedReturn ?? performance?.accumulatedReturn ?? stats?.accumulatedReturn ?? 0;
  const accRetPct =
    accumulatedReturnPercent ??
    performance?.accumulatedReturnPercent ??
    stats?.accumulatedReturnPercent ??
    0;

  const balanceSeries = (balanceChart || []).map((p) => ({
    date: p.date,
    value: Number(p.balance ?? p.totalBalance ?? p.value ?? 0),
  }));

  const investSeries = (investmentsEvolution || []).map((p) => ({
    date: p.date,
    value: Number(p.totalValue ?? p.value ?? 0),
  }));

  const mapDist = (list) => {
    const clean = (list || [])
      .map((item) => ({
        id: item.id || item.name,
        name: item.name,
        value: Number(item.value) || 0,
        semantic: resolveSemanticClass(item),
      }))
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value);
    const sum = clean.reduce((acc, i) => acc + i.value, 0);
    return clean.map((i) => ({ ...i, pct: sum > 0 ? (i.value / sum) * 100 : 0 }));
  };

  const rawPos = investmentsDetailed || [];
  const totalPosVal = rawPos.reduce((acc, inv) => acc + (Number(inv.value) || 0), 0);
  const positions = rawPos.map((inv) => {
    const value = Number(inv.value) || 0;
    const cost = Number(inv.investedCapital) || 0;
    const ret = inv.totalReturn != null ? Number(inv.totalReturn) : value - cost;
    const retPct =
      inv.totalReturnPercent != null
        ? Number(inv.totalReturnPercent)
        : cost > 0
          ? ((value - cost) / cost) * 100
          : 0;
    return {
      raw: inv,
      id: inv._id || inv.name,
      name: inv.name,
      symbol: inv.symbol || '',
      type: ASSET_TYPE_LABELS[inv.type] || inv.type || '',
      semantic: resolveSemanticClass(inv),
      value,
      cost,
      ret,
      retPct,
      weight: totalPosVal > 0 ? (value / totalPosVal) * 100 : 0,
    };
  });

  const banksSorted = [...(distributionByBank || [])]
    .map((b) => ({
      bankName: b.bankName,
      total: Number(b.total) || 0,
      subAccounts: [...(b.subAccounts || [])]
        .map((s) => ({ ...s, value: Number(s.value) || 0 }))
        .sort((a, b2) => b2.value - a.value),
    }))
    .filter((b) => b.total > 0)
    .sort((a, b) => b.total - a.total);
  const totalBanks = banksSorted.reduce((acc, b) => acc + b.total, 0);
  const banks = banksSorted.map((b) => ({
    ...b,
    pct: totalBanks > 0 ? (b.total / totalBanks) * 100 : 0,
  }));

  const periodReturns = performance
    ? [
        { key: 'daily', label: 'Diaria', amount: performance.dailyReturn ?? 0, pct: performance.dailyReturnPercent ?? 0 },
        { key: 'monthly', label: 'Mensual', amount: performance.monthlyReturn ?? 0, pct: performance.monthlyReturnPercent ?? 0 },
        { key: 'quarterly', label: 'Trimestral', amount: performance.quarterlyReturn ?? 0, pct: performance.quarterlyReturnPercent ?? 0 },
        { key: 'annual', label: 'Anual', amount: performance.annualReturn ?? 0, pct: performance.annualReturnPercent ?? 0 },
      ]
    : [];

  const history = [...(performance?.historicalReturns || [])]
    .map((h) => ({
      year: h.year,
      start: Number(h.startValue) || 0,
      end: Number(h.endValue) || 0,
      contributed: Number(h.contributed) || 0,
      withdrawn: Number(h.withdrawn) || 0,
      result: Number(h.totalChange) || 0,
      pct: Number(h.changePercent) || 0,
    }))
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  return {
    totalBalance,
    totalInvestments,
    totalCash,
    investedPct,
    cashPct,
    totalDebts,
    totalGoodDebts,
    totalBadDebts,
    monthlyDebt,
    contributed,
    netInvested,
    accRet,
    accRetPct,
    annualizedPct: performance?.annualizedReturn ?? null,
    years: performance?.years ?? null,
    sp500: performance?.sp500Comparison ?? null,
    balanceSeries,
    investSeries,
    distByClass: mapDist(distributionByAssetClass),
    distByType: mapDist(distributionByAssetType),
    positions,
    totalPosVal,
    banks,
    totalBanks,
    periodReturns,
    history,
  };
}
