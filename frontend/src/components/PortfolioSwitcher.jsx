import { useState } from 'react';
import { FolderOpen, Plus } from 'lucide-react';
import { parseAllocation } from '../utils/portfolioPlan';
import { formatDecimal, numberFormat } from '../utils/format';

const euros = (value) =>
  numberFormat({ style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
const percent = (value, digits = 1) => `${formatDecimal(value, digits)} %`;

const linkButton = 'text-sm font-medium hover:underline disabled:opacity-50';
const dangerLink = `${linkButton} text-red-600 dark:text-red-400`;

/**
 * Lista y compara las carteras. `current` son los valores en pantalla de la abierta.
 * onCreate, onOpen, onRename y onDelete devuelven una promesa con si ha ido bien.
 */
const PortfolioSwitcher = ({
  t: translate,
  name,
  saved,
  current,
  unsaved,
  error,
  categoryLabel,
  onCreate,
  onOpen,
  onRename,
  onDelete,
}) => {
  const t = (key, params) => translate(`portfolioBuilder.portfolios.${key}`, params);
  const [pending, setPending] = useState(null); // { action: 'create'|'rename'|'open'|'delete', name }
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const portfolios = [
    { name, isOpen: true, ...current },
    ...saved.map((p) => ({ name: p.name, ...parseAllocation(p.allocation) })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const categories = current.categories.map((c) => c.name);

  const run = async (request) => {
    setBusy(true);
    if (await request) setPending(null);
    setBusy(false);
  };

  const startNaming = (action, initial) => {
    setDraft(initial);
    setPending({ action });
  };

  const cancel = (
    <button type="button" onClick={() => setPending(null)} className={linkButton}>
      {t('cancel')}
    </button>
  );

  const renderNameForm = (label, submitLabel, onSubmit) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(onSubmit(draft.trim()));
      }}
      className="flex flex-wrap items-center gap-3"
    >
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label={label}
        placeholder={label}
        maxLength={40}
        autoFocus
        className="input-field sm:w-72"
      />
      <button
        type="submit"
        disabled={busy || !draft.trim()}
        className="btn-primary disabled:opacity-50"
      >
        {submitLabel}
      </button>
      {cancel}
    </form>
  );

  const renderPending = () => {
    if (pending?.action === 'create') {
      return (
        <>
          {renderNameForm(t('newName'), t('create'), onCreate)}
          <p className="mt-2 text-xs text-gray-500">{t('createHint', { name })}</p>
        </>
      );
    }
    if (pending?.action === 'rename') return renderNameForm(t('name'), t('saveName'), onRename);
    if (pending?.action === 'delete') {
      return (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{t('confirmDelete', { name: pending.name })}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onDelete(pending.name))}
            className={dangerLink}
          >
            {t('confirmDeleteYes')}
          </button>
          {cancel}
        </div>
      );
    }
    if (pending?.action === 'open') {
      return (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{t('confirmOpen', { name })}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onOpen(pending.name, { save: true }))}
            className="btn-primary disabled:opacity-50"
          >
            {t('saveAndOpen')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onOpen(pending.name, { save: false }))}
            className={linkButton}
          >
            {t('openWithoutSaving')}
          </button>
          {cancel}
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => startNaming('create', '')}
        className="btn-secondary flex items-center"
      >
        <Plus className="h-4 w-4 mr-2" />
        {t('saveAs')}
      </button>
    );
  };

  const head = 'py-2 px-2 font-medium text-right';
  const cell = 'py-3 px-2 text-right';

  return (
    <div className="card">
      <div className="flex items-center gap-3 mb-4">
        <FolderOpen className="h-6 w-6 shrink-0" style={{ color: 'var(--user-color-600)' }} />
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('subtitle')}</p>
        </div>
      </div>

      <table className="w-full border-collapse text-sm text-gray-900 dark:text-gray-100">
        <thead>
          <tr className="text-gray-500 border-b border-gray-200 dark:border-gray-700">
            <th className="py-2 pr-2 font-medium text-left">{t('name')}</th>
            <th className={head}>{t('amount')}</th>
            <th className={head}>{t('return')}</th>
            {categories.map((category) => (
              <th key={category} className={`${head} hidden lg:table-cell`}>
                {categoryLabel(category)}
              </th>
            ))}
          </tr>
        </thead>
        {portfolios.map((p) => (
          <tbody
            key={p.name}
            className="border-b border-gray-200 dark:border-gray-700 last:border-0 tabular-nums"
          >
            <tr>
              <th scope="row" className="py-3 pr-2 text-left font-semibold">
                <span className="flex flex-wrap items-center gap-x-2 break-words">
                  {p.name}
                  {p.isOpen && <span className="tag font-normal">{t('opened')}</span>}
                </span>
                {p.isOpen && unsaved && (
                  <span className="block text-xs font-normal text-amber-700 dark:text-amber-400">
                    {t('unsaved')}
                  </span>
                )}
                <span className="mt-1 flex gap-4">
                  {p.isOpen ? (
                    <button
                      type="button"
                      onClick={() => startNaming('rename', name)}
                      className={linkButton}
                      style={{ color: 'var(--tc-text-2)' }}
                    >
                      {t('rename')}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          unsaved
                            ? setPending({ action: 'open', name: p.name })
                            : run(onOpen(p.name, { save: false }))
                        }
                        className={linkButton}
                        style={{ color: 'var(--tc-gold)' }}
                      >
                        {t('open')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPending({ action: 'delete', name: p.name })}
                        className={dangerLink}
                      >
                        {t('delete')}
                      </button>
                    </>
                  )}
                </span>
              </th>
              <td className={cell}>{euros(p.totalAmount)}</td>
              <td className={cell}>{percent(p.totalReturn)}</td>
              {categories.map((category) => (
                <td key={category} className={`${cell} hidden lg:table-cell`}>
                  {percent(p.categories.find((c) => c.name === category)?.weight || 0)}
                </td>
              ))}
            </tr>
            {/* Sin sitio para las columnas, los pesos van en una línea */}
            <tr className="lg:hidden">
              <td colSpan={3} className="pb-3 text-xs text-gray-500">
                {p.categories
                  .filter((c) => c.weight > 0)
                  .map((c) => `${categoryLabel(c.name)} ${percent(c.weight)}`)
                  .join(' · ')}
              </td>
            </tr>
          </tbody>
        ))}
      </table>

      <div className="mt-4">{renderPending()}</div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
};

export default PortfolioSwitcher;
