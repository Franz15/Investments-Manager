import { describe, it, expect } from 'vitest';
import {
  applySplit,
  describeCorrection,
  hasLaterHistoryEntry,
} from '../services/investmentOperations.js';

const amper = () => ({
  quantity: 16000,
  purchasePrice: 0.15,
  averagePurchasePrice: 0.158285,
  currentPrice: 0.18,
  allocations: [{ quantity: 16000, averagePurchasePrice: 0.158285, amount: 2532.56 }],
});

describe('applySplit', () => {
  it('contrasplit 25:1 divide títulos y multiplica precios sin tocar lo invertido', () => {
    const inv = amper();
    const r = applySplit(inv, 25, 1);
    expect(inv.quantity).toBe(640);
    expect(inv.averagePurchasePrice).toBeCloseTo(3.957125, 6);
    expect(inv.currentPrice).toBeCloseTo(4.5, 6);
    expect(inv.allocations[0]).toMatchObject({ quantity: 640, amount: 2532.56 });
    expect(inv.quantity * inv.averagePurchasePrice).toBeCloseTo(16000 * 0.158285, 4);
    expect(r.label).toBe('Contrasplit 25:1: 16000 → 640 títulos');
  });

  it('split 1:2 duplica títulos', () => {
    const inv = { quantity: 10, averagePurchasePrice: 100, currentPrice: 120, allocations: [] };
    expect(applySplit(inv, 1, 2).label).toBe('Split 1:2: 10 → 20 títulos');
    expect(inv).toMatchObject({ quantity: 20, averagePurchasePrice: 50, currentPrice: 60 });
  });

  it('rechaza proporciones inválidas y carteras automatizadas', () => {
    expect(() => applySplit(amper(), 0, 1)).toThrow();
    expect(() => applySplit(amper(), 3, 3)).toThrow();
    expect(() => applySplit({ ...amper(), isAutomatedPortfolio: true }, 25, 1)).toThrow();
  });
});

describe('describeCorrection', () => {
  const old = { quantity: 135, purchasePrice: 4.63, averagePurchasePrice: 4.63 };

  it('anota el cambio de títulos y precio medio', () => {
    expect(describeCorrection(old, { quantity: 180, averagePurchasePrice: 4.69 })).toBe(
      'Corrección manual: títulos 135 → 180, precio medio 4.63 → 4.69'
    );
  });

  it('no anota nada si no cambian títulos ni precio', () => {
    expect(describeCorrection(old, { name: 'Amper', quantity: 135, notes: 'x' })).toBeNull();
  });
});

describe('hasLaterHistoryEntry', () => {
  const fakeHistory = (entries) => ({
    exists: async (q) =>
      entries.find(
        (e) =>
          e.investment === q.investment && e.date > q.date.$gt && (!q._id || e._id !== q._id.$ne)
      ) || null,
  });
  const entries = [
    { _id: 'a', investment: 'amp', date: new Date('2026-03-23') },
    { _id: 'b', investment: 'amp', date: new Date('2026-11-16') },
  ];

  it('un apunte con fecha pasada tiene apuntes posteriores', async () => {
    const r = await hasLaterHistoryEntry(fakeHistory(entries), {
      investment: 'amp',
      date: '2026-07-20',
      excludeId: 'new',
    });
    expect(r).toBe(true);
  });

  it('el apunte más reciente no tiene posteriores', async () => {
    const r = await hasLaterHistoryEntry(fakeHistory(entries), {
      investment: 'amp',
      date: '2026-11-16',
      excludeId: 'b',
    });
    expect(r).toBe(false);
  });
});
