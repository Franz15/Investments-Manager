import { describe, it, expect, vi, beforeEach } from 'vitest';

// Modelos simulados: los tests no tocan Mongo.
const db = vi.hoisted(() => ({ config: null, funds: [] }));

vi.mock('../models/PortfolioBuilderConfig.js', () => ({
  default: { findOne: vi.fn(async () => db.config) },
}));
vi.mock('../models/Fund.js', () => ({
  default: { find: vi.fn(() => ({ sort: () => ({ lean: async () => db.funds }) })) },
}));
vi.mock('../models/User.js', () => ({ default: {} }));

const { default: router } = await import('../routes/portfolioBuilderRoutes.js');

const call = async (method, path, { body = {}, query = {} } = {}) => {
  const { route } = router.stack.find((l) => l.route?.path === path && l.route.methods[method]);
  let data;
  const res = { status: () => res, json: (d) => (data = d) };
  await route.stack.at(-1).handle({ userId: 'demo', body, query }, res);
  return data;
};
const fund = { category: 'Monetarios', isin: 'FR0000989626' };
const visible = async () => (await call('get', '/config')).funds[0].showInSection;

describe('fondos de Portfolio Builder', () => {
  beforeEach(() => {
    db.config = { save: async () => {} };
    db.funds = [{ ...fund, name: 'Groupama', tags: ['recomendado'] }];
  });

  it('un recomendado quitado, añadido y vuelto a quitar no reaparece', async () => {
    expect(await visible()).toBe(true);
    await call('delete', '/config/extra-fund', { query: fund });
    expect(await visible()).toBe(false);
    await call('post', '/config/extra-fund', { body: fund });
    expect(await visible()).toBe(true);
    await call('delete', '/config/extra-fund', { query: fund });
    expect(await visible()).toBe(false);
  });

  it('añadir dos veces el mismo fondo no lo repite', async () => {
    await call('post', '/config/extra-fund', { body: fund });
    const { extraFundIsinsByCategory } = await call('post', '/config/extra-fund', { body: fund });
    expect(extraFundIsinsByCategory.Monetarios).toEqual([fund.isin]);
  });
});
