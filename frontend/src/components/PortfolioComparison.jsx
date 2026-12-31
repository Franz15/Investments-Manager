import { useState } from 'react';
import { ChevronDown, ChevronRight, Scale } from 'lucide-react';
import { compareWithPlan } from '../utils/portfolioPlan';
import { formatDecimal, numberFormat } from '../utils/format';

const euros = (value) =>
  numberFormat({ style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
const percent = (value) => `${formatDecimal(value, 1)} %`;

/**
 * Compara los pesos de la calculadora con las inversiones reales.
 * holdings: inversiones ya resueltas (parts, isin, source); null mientras cargan.
 * planFunds: fondos del plan por categoría de la calculadora.
 */
const PortfolioComparison = ({
  t: translate,
  categories,
  weightSum,
  holdings,
  totals,
  loadError,
  linkError,
  links,
  planFunds,
  catalogue,
  categoryLabel,
  onLink,
}) => {
  const t = (key, params) => translate(`portfolioBuilder.comparison.${key}`, params);
  const [expanded, setExpanded] = useState(true);
  const [showLinks, setShowLinks] = useState(false);
  const Chevron = expanded ? ChevronDown : ChevronRight;

  const renderDiff = (diff) => {
    if (Math.abs(diff) < 1) return <span className="text-gray-500">{t('onTarget')}</span>;
    return diff > 0 ? (
      <span className="text-amber-700 dark:text-amber-400">
        {t('over', { amount: euros(diff) })}
      </span>
    ) : (
      <span style={{ color: 'var(--tc-text-1)' }}>{t('under', { amount: euros(-diff) })}</span>
    );
  };

  const renderLinkSelect = (investment) => {
    const link = links[investment._id] || '';
    const inPlan = Object.values(planFunds).some((funds) =>
      funds.some((f) => `fund:${f.isin}` === link)
    );
    return (
      <select
        value={link}
        onChange={(e) => onLink(investment, e.target.value || null)}
        aria-label={t('linkLabel', { name: investment.name })}
        className="input-field sm:w-72 shrink-0"
      >
        <option value="">{t('automatic')}</option>
        <option value="none">{t('ignore')}</option>
        <optgroup label={t('toCategory')}>
          {categories.map(({ name }) => (
            <option key={name} value={`cat:${name}`}>
              {categoryLabel(name)}
            </option>
          ))}
        </optgroup>
        {/* El fondo emparejado puede haber salido del plan después */}
        {link.startsWith('fund:') && !inPlan && (
          <option value={link}>
            {catalogue.find((f) => f.isin?.trim() === link.slice(5))?.name || link.slice(5)}
          </option>
        )}
        {categories
          .filter(({ name }) => planFunds[name]?.some((f) => f.isin))
          .map(({ name }) => (
            <optgroup key={name} label={t('toFund', { category: categoryLabel(name) })}>
              {planFunds[name]
                .filter((f) => f.isin)
                .map((f) => (
                  <option key={f.isin} value={`fund:${f.isin}`}>
                    {f.name}
                  </option>
                ))}
            </optgroup>
          ))}
      </select>
    );
  };

  const renderBody = () => {
    if (loadError) {
      return (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {t('loadError')}
        </p>
      );
    }
    if (!holdings) return <p className="text-sm text-gray-500">{t('loading')}</p>;
    if (holdings.length === 0) return <p className="text-sm text-gray-500">{t('empty')}</p>;

    return (
      <>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200 dark:border-gray-700">
                <th className="py-2 pr-3 font-medium">{t('category')}</th>
                <th className="py-2 px-3 font-medium text-right">{t('target')}</th>
                <th className="py-2 px-3 font-medium text-right">{t('have')}</th>
                <th className="py-2 pl-3 font-medium text-right">{t('difference')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700 tabular-nums">
              {compareWithPlan(categories, totals).map((row) => (
                <tr key={row.name} className="text-gray-900 dark:text-gray-100">
                  <th scope="row" className="py-3 pr-3 text-left font-semibold">
                    {categoryLabel(row.name)}
                  </th>
                  <td className="py-3 px-3 text-right">
                    {percent(row.weight)}
                    <span className="block text-xs text-gray-500">{euros(row.target)}</span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {percent(row.havePct)}
                    <span className="block text-xs text-gray-500">{euros(row.have)}</span>
                  </td>
                  <td className="py-3 pl-3 text-right font-medium">{renderDiff(row.diff)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {weightSum !== 100 && (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
            {t('weightSumWarning', { sum: percent(weightSum) })}
          </p>
        )}

        <button
          type="button"
          onClick={() => setShowLinks(!showLinks)}
          aria-expanded={showLinks}
          className="mt-4 flex items-center gap-1 text-sm font-semibold text-gray-900 dark:text-gray-100"
        >
          {showLinks ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {t('links', { count: holdings.length })}
        </button>
        {linkError && (
          <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
            {linkError}
          </p>
        )}
        {showLinks && (
          <ul className="mt-2 divide-y divide-gray-200 dark:divide-gray-700">
            {holdings.map((investment) => (
              <li
                key={investment._id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {investment.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {euros(investment.value)}
                    {' · '}
                    {investment.source === 'none'
                      ? t('source.none')
                      : t(`source.${investment.source}`, {
                          category: investment.parts
                            .map((p) => categoryLabel(p.category))
                            .join(' + '),
                        })}
                  </p>
                </div>
                {renderLinkSelect(investment)}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  };

  return (
    <div className="card">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-label={t('title')}
          className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
        >
          <Chevron className="h-5 w-5 text-gray-800 dark:text-[#e5e5e5]" />
        </button>
        <Scale className="h-6 w-6 shrink-0" style={{ color: 'var(--user-color-600)' }} />
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {totals.total > 0 ? t('subtitle', { amount: euros(totals.total) }) : t('subtitleEmpty')}
          </p>
        </div>
      </div>
      {expanded && <div className="mt-6">{renderBody()}</div>}
    </div>
  );
};

export default PortfolioComparison;
