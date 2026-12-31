import { useState } from 'react';
import { HandCoins } from 'lucide-react';
import { planContribution } from '../utils/portfolioPlan';
import { formatDecimal, numberFormat } from '../utils/format';

const euros = (value) =>
  numberFormat({ style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
const percent = (value) => `${formatDecimal(value, 1)} %`;

/** Dice cuánto poner en cada fondo del plan para acercarse a los objetivos sin vender */
const ContributionSplit = ({
  t: translate,
  categories,
  weightSum,
  totals, // null si las inversiones no se han cargado: sin ellas el reparto saldría mal
  planFunds,
  categoryLabel,
}) => {
  const t = (key, params) => translate(`portfolioBuilder.contribution.${key}`, params);
  const [amount, setAmount] = useState('');

  const renderResult = () => {
    if (!totals) return <p className="text-sm text-gray-500">{t('noHoldings')}</p>;
    if (weightSum !== 100) {
      return (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t('weightSumWarning', { sum: percent(weightSum) })}
        </p>
      );
    }
    if (!(amount > 0)) return null;

    return (
      <ul className="divide-y divide-gray-200 dark:divide-gray-700 tabular-nums">
        {planContribution(amount, categories, totals, planFunds)
          .filter((row) => row.amount > 0)
          .map((row) => (
            <li key={row.name} className="py-3 text-sm text-gray-900 dark:text-gray-100">
              <div className="flex justify-between gap-4 font-semibold">
                <span>{categoryLabel(row.name)}</span>
                <span className="whitespace-nowrap">{euros(row.amount)}</span>
              </div>
              <p className="text-xs text-gray-500">
                {t('progress', {
                  before: percent(row.beforePct),
                  after: percent(row.afterPct),
                  target: percent(row.weight),
                })}
              </p>
              {row.funds.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {row.funds.map((f) => (
                    <li key={f.isin || f.name} className="flex justify-between gap-4 pl-4">
                      <span className="min-w-0 text-gray-600 dark:text-gray-400">{f.name}</span>
                      <span className="whitespace-nowrap">{euros(f.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 pl-4 text-xs text-amber-700 dark:text-amber-400">
                  {t('noFunds')}
                </p>
              )}
            </li>
          ))}
      </ul>
    );
  };

  return (
    <div className="card">
      <div className="flex items-center gap-3 mb-6">
        <HandCoins className="h-6 w-6 shrink-0" style={{ color: 'var(--user-color-600)' }} />
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('subtitle')}</p>
        </div>
      </div>
      <label
        htmlFor="contribution-amount"
        className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-2"
      >
        {t('amount')}
      </label>
      <input
        id="contribution-amount"
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        value={amount}
        onChange={(e) =>
          setAmount(e.target.value && Math.max(0, Math.trunc(parseFloat(e.target.value) || 0)))
        }
        placeholder="1000"
        className="input-field sm:w-72 mb-4"
      />
      <div aria-live="polite">{renderResult()}</div>
    </div>
  );
};

export default ContributionSplit;
