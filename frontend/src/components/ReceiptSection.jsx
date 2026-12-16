// FEAT-40: ticket copiado a mano. Cada línea lleva su categoría; al guardar,
// el backend agrupa las líneas por categoría y las convierte en las partes del movimiento.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import api from '../services/api';
import { useTranslation } from '../contexts/TranslationContext';

const toCents = (v) => Math.round((parseFloat(String(v).replace(',', '.')) || 0) * 100);
const SKIP = /^(sub)?total|^iva\b|^base\b|^entregado|^cambio|^tarjeta|^efectivo/i;

// "LECHE ENTERA   1,20" -> { description: 'LECHE ENTERA', amount: '1.20' }
export const parseReceiptText = (text, category) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim().match(/^(.*?)\s+(-?\d+[.,]\d{2})\s*(?:€|EUR)?\s*[A-Z]?$/i))
    .filter((m) => m && m[1].trim() && !SKIP.test(m[1].trim()))
    .map((m) => ({ description: m[1].trim(), amount: m[2].replace(',', '.'), category }));

const ReceiptSection = ({ transaction, categories, fmtMoney, onSaved }) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null); // null = editor cerrado
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const items = transaction.receipt?.items || [];
  const defaultCategory = transaction.splits?.[0]?.category || transaction.category || '';

  const open = () => {
    setError('');
    setText(transaction.receipt?.text || '');
    setRows(items.map((i) => ({ ...i, amount: String(i.amount) })));
  };
  const update = (idx, field, value) =>
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));

  const save = async (payload) => {
    setSaving(true);
    setError('');
    try {
      await api.put(`/transactions/${transaction._id}/receipt`, payload);
      setRows(null);
      onSaved();
    } catch (e) {
      setError(e.response?.data?.message || 'Error al guardar el ticket');
    } finally {
      setSaving(false);
    }
  };

  if (transaction.type !== 'expense') return null;

  if (!rows) {
    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('transactions.receipt')}
          </label>
          <button
            type="button"
            onClick={open}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            {items.length ? t('transactions.receiptEdit') : t('transactions.receiptCopy')}
          </button>
        </div>
        {items.length > 0 && (
          <ul className="space-y-1 text-sm">
            {items.map((i, idx) => (
              <li key={idx} className="flex items-center gap-2 text-gray-900 dark:text-gray-100">
                <span className="truncate">{i.description}</span>
                <span className="text-xs text-gray-500">{i.category}</span>
                <span className="ml-auto tabular-nums">{fmtMoney(i.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const remaining = toCents(transaction.amount) - rows.reduce((s, r) => s + toCents(r.amount), 0);
  const canSave =
    rows.length > 0 &&
    remaining === 0 &&
    rows.every((r) => r.description.trim() && r.category && toCents(r.amount) !== 0);

  return (
    <div className="space-y-2 p-3 rounded-lg border border-gray-200 dark:border-gray-700">
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
        {t('transactions.receipt')}
      </p>
      <textarea
        className="input-field w-full font-mono text-xs"
        rows={5}
        placeholder={t('transactions.receiptPlaceholder')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        type="button"
        className="btn-secondary text-sm"
        onClick={() => setRows(parseReceiptText(text, defaultCategory))}
      >
        {t('transactions.receiptRead')}
      </button>
      {rows.map((r, idx) => (
        <div key={idx} className="flex flex-wrap gap-2 items-center">
          <input
            type="text"
            className="input-field flex-1 min-w-[140px]"
            value={r.description}
            onChange={(e) => update(idx, 'description', e.target.value)}
          />
          <input
            type="number"
            step="0.01"
            className="input-field w-24"
            value={r.amount}
            onChange={(e) => update(idx, 'amount', e.target.value)}
          />
          <select
            className="input-field flex-1 min-w-[140px]"
            value={r.category}
            onChange={(e) => update(idx, 'category', e.target.value)}
          >
            <option value="">{t('transactions.selectCategory')}</option>
            {r.category && !categories.some((c) => c.name === r.category) && (
              <option value={r.category}>{r.category}</option>
            )}
            {categories.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setRows((rs) => rs.filter((_, i) => i !== idx))}
            className="p-1 text-gray-400 hover:text-red-500"
            title={t('common.delete')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() =>
            setRows((rs) => [...rs, { description: '', amount: '', category: defaultCategory }])
          }
          className="flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:underline"
        >
          <Plus className="h-4 w-4" />
          {t('transactions.receiptAddLine')}
        </button>
        <span
          className={`text-sm font-medium tabular-nums ${remaining === 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
        >
          {t('transactions.remaining', { amount: fmtMoney(remaining / 100) })}
        </span>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          className="btn-primary"
          disabled={saving || !canSave}
          onClick={() =>
            save({
              text,
              items: rows.map((r) => ({
                description: r.description,
                amount: toCents(r.amount) / 100,
                category: r.category,
              })),
            })
          }
        >
          {saving ? t('common.saving') : t('common.save')}
        </button>
        {items.length > 0 && (
          <button
            type="button"
            className="btn-secondary"
            disabled={saving}
            onClick={() => save({ items: [] })}
          >
            {t('transactions.receiptDelete')}
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={() => setRows(null)}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
};

export default ReceiptSection;
