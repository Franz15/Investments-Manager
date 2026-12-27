import { describe, it, expect, vi, beforeEach } from 'vitest';

// Modelos simulados: los tests no tocan Mongo.
const db = vi.hoisted(() => ({ config: null, funds: [], investments: [], updates: [] }));

vi.mock('../models/PortfolioBuilderConfig.js', () => ({
  default: {
    findOne: vi.fn(async () => db.config),
    updateOne: vi.fn(async (query, update) => {
      db.updates.push(update);
      return { matchedCount: db.config ? 1 : 0 };
    }),
  },
}));
vi.mock('../models/Fund.js', () => ({
  default: {
    find: vi.fn(() => ({
      sort: () => ({ lean: async () => db.funds }),
      lean: async () => db.funds,
    })),
    exists: vi.fn(async ({ isin }) => db.funds.some((f) => f.isin === isin)),
  },
}));
vi.mock('../models/Investment.js', () => ({
  default: {
    find: vi.fn(({ user }) => ({
      select: () => ({ lean: async () => db.investments.filter((i) => i.user === user) }),
    })),
    exists: vi.fn(async ({ _id, user }) =>
      db.investments.some((i) => i._id === _id && i.user === user)
    ),
  },
}));
vi.mock('../models/User.js', () => ({ default: {} }));

const { default: router } = await import('../routes/portfolioBuilderRoutes.js');

const call = async (method, path, { body = {}, query = {}, params = {} } = {}) => {
  const { route } = router.stack.find((l) => l.route?.path === path && l.route.methods[method]);
  let data;
  call.status = 200;
  const res = {
    status: (code) => {
      call.status = code;
      return res;
    },
    json: (d) => (data = d),
  };
  await route.stack.at(-1).handle({ userId: 'demo', body, query, params }, res);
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

describe('inversiones reales en Portfolio Builder', () => {
  const linkPath = '/holdings/:investmentId/link';
  const link = (investmentId, body) => call('put', linkPath, { params: { investmentId }, body });

  beforeEach(() => {
    db.config = {};
    db.updates = [];
    db.funds = [{ ...fund }];
    db.investments = [
      { _id: 'a', user: 'demo', name: 'Fondo', quantity: 10, currentPrice: 12.5 },
      {
        _id: 'b',
        user: 'demo',
        name: 'Indexa',
        isAutomatedPortfolio: true,
        quantity: 900,
        currentPrice: 1000,
      },
      { _id: 'c', user: 'demo', name: 'Vacía', quantity: 0, currentPrice: 50 },
      { _id: 'd', user: 'demo', name: 'Sin precio', quantity: 3 },
      { _id: 'e', user: 'otro', name: 'Ajena', quantity: 1, currentPrice: 99 },
    ];
  });

  it('da el valor de cada una, de mayor a menor, sin vacías ni ajenas', async () => {
    const holdings = await call('get', '/holdings');
    expect(holdings.map((h) => [h._id, h.value])).toEqual([
      ['b', 1000],
      ['a', 125],
    ]);
  });

  it('empareja con una categoría, un fondo o nada, y vuelve al automático', async () => {
    await link('a', { link: 'cat:RF Corto' });
    await link('a', { link: `fund:${fund.isin}` });
    await link('a', { link: 'none' });
    await link('a', { link: null });
    expect(db.updates).toEqual([
      { $set: { 'investmentLinks.a': 'cat:RF Corto' } },
      { $set: { 'investmentLinks.a': `fund:${fund.isin}` } },
      { $set: { 'investmentLinks.a': 'none' } },
      { $unset: { 'investmentLinks.a': 1 } },
    ]);
  });

  it.each(['cat:Otra', 'cat:', 'fund:NOEXISTE', 'RV', '', ['cat:RV'], { $gt: '' }, 5])(
    'rechaza el emparejamiento %j',
    async (value) => {
      await link('a', { link: value });
      expect(call.status).toBe(400);
      expect(db.updates).toEqual([]);
    }
  );

  it('no empareja inversiones de otro usuario ni sin configuración', async () => {
    await link('e', { link: 'none' });
    expect(call.status).toBe(404);
    expect(db.updates).toEqual([]);
    db.config = null;
    await link('a', { link: 'none' });
    expect(call.status).toBe(404);
  });
});

describe('varias carteras en Portfolio Builder', async () => {
  // Documento de Mongoose de verdad, con el esquema y sus validaciones, pero sin base de datos
  const { default: Config } = await vi.importActual('../models/PortfolioBuilderConfig.js');
  const allocation = (total, weight) => ({
    totalAmountCalculated: total,
    totalReturn: '9%',
    categories: [{ name: 'RV', expectedReturn: '9%', weight: `${weight}%` }],
  });
  const create = (name, extra) => call('post', '/portfolios', { body: { name, ...extra } });
  const open = (name) => call('post', '/portfolios/open', { body: { name } });
  const rename = (name) => call('put', '/portfolios/name', { body: { name } });
  const remove = (name) => call('delete', '/portfolios', { query: { name } });
  const names = () => [db.config.name, ...db.config.savedPortfolios.map((p) => p.name)];

  beforeEach(() => {
    // Como los que ya hay guardados: sin name ni savedPortfolios
    db.config = Config.hydrate({
      _id: '0'.repeat(24),
      user: 'demo',
      allocation: allocation(1000, 40),
      rvDistribution: [{ percentage: '100%', name: 'A', isin: 'AAA' }],
      extraFundIsinsByCategory: { Monetarios: ['X'] },
      investmentLinks: { inv: 'none' },
    });
    db.config.save = vi.fn(async () => db.config.validate());
    db.funds = [];
  });

  it('una configuración anterior aparece como "Principal", sin perder nada', async () => {
    const config = await call('get', '/config');
    expect([config.name, config.savedPortfolios]).toEqual(['Principal', []]);
    expect(config.extraFundIsinsByCategory).toEqual({ Monetarios: ['X'] });
  });

  it('crear copia la abierta con los pesos en pantalla y deja la original como estaba', async () => {
    const res = await create('  Agresiva ', { allocation: allocation(2000, 90) });
    expect(names()).toEqual(['Agresiva', 'Principal']);
    expect(res.allocation).toMatchObject(allocation(2000, 90));
    expect(res.rvDistribution).toHaveLength(1);
    expect(res.savedPortfolios[0].allocation.totalAmountCalculated).toBe(1000);
  });

  it('ir y volver conserva cada cartera y comparte los emparejamientos', async () => {
    await create('Agresiva', { allocation: allocation(2000, 90) });
    db.config.rvDistribution = [{ percentage: '100%', name: 'B', isin: 'BBB' }];
    db.config.extraFundIsinsByCategory = {};
    db.config.esgOnly = true;

    const principal = await open('Principal');
    expect(principal).toMatchObject({
      name: 'Principal',
      esgOnly: false,
      extraFundIsinsByCategory: { Monetarios: ['X'] },
      rvDistribution: [{ isin: 'AAA' }],
      allocation: { totalAmountCalculated: 1000 },
    });
    const agresiva = await open('agresiva');
    expect(agresiva).toMatchObject({
      name: 'Agresiva',
      esgOnly: true,
      extraFundIsinsByCategory: {},
      rvDistribution: [{ isin: 'BBB' }],
      allocation: { totalAmountCalculated: 2000 },
    });
    expect(names()).toEqual(['Agresiva', 'Principal']);
    expect(db.config.investmentLinks).toEqual({ inv: 'none' });
  });

  it('abrir la que ya está abierta no cambia nada', async () => {
    await create('Agresiva');
    await open('Agresiva');
    expect([call.status, names()]).toEqual([200, ['Agresiva', 'Principal']]);
  });

  it('cambia el nombre, también solo las mayúsculas', async () => {
    await rename('Tranquila');
    await rename('TRANQUILA');
    expect([call.status, names()]).toEqual([200, ['TRANQUILA']]);
  });

  it('borra una guardada y nunca la abierta', async () => {
    await create('Agresiva');
    await remove('Agresiva');
    expect([call.status, names()]).toEqual([400, ['Agresiva', 'Principal']]);
    await remove('Principal');
    expect([call.status, names()]).toEqual([200, ['Agresiva']]);
  });

  it('rechaza nombres repetidos, vacíos, largos o que no son texto', async () => {
    await create('Agresiva');
    db.config.save.mockClear();
    for (const name of [
      'Principal',
      ' AGRESIVA ',
      '',
      '   ',
      'x'.repeat(41),
      { $ne: '' },
      7,
      null,
    ]) {
      await create(name);
      expect(call.status).toBe(400);
    }
    await rename('principal');
    expect(call.status).toBe(400);
    await open('No existe');
    expect(call.status).toBe(400);
    expect(names()).toEqual(['Agresiva', 'Principal']);
    expect(db.config.save).not.toHaveBeenCalled();
  });

  it('resetear solo afecta a la abierta', async () => {
    await create('Agresiva', { allocation: allocation(2000, 90) });
    await call('post', '/config/reset');
    expect(db.config.allocation.totalAmountCalculated).toBe(120000);
    expect(names()).toEqual(['Agresiva', 'Principal']);
    expect(db.config.savedPortfolios[0].allocation.totalAmountCalculated).toBe(1000);
  });
});
