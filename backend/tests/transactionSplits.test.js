import { describe, it, expect, vi, beforeEach } from 'vitest';

// Modelos y servicios externos simulados: los tests no tocan Mongo ni el banco.
const db = vi.hoisted(() => ({ txs: [], subAccount: null }));

// Query de Mongoose simulada: encadena populate() y se resuelve con `value`.
const query = vi.hoisted(() => (value) => {
  const q = {
    populate: () => q,
    select: () => q,
    lean: () => q,
    then: (ok, ko) => Promise.resolve(value).then(ok, ko),
  };
  return q;
});

vi.mock('../models/Transaction.js', () => ({
  default: {
    find: vi.fn(() => query(db.txs)),
    distinct: vi.fn(async () => []),
    findOne: vi.fn(async (q) => db.txs.find((t) => t._id === q._id) || null),
    findOneAndUpdate: vi.fn((q, update) => {
      const t = db.txs.find((x) => x._id === q._id);
      Object.assign(t, update);
      return query(t);
    }),
    // Simula el índice único parcial { user, externalId }
    insertMany: vi.fn(async (docs) => {
      const inserted = [];
      const writeErrors = [];
      for (const d of docs) {
        const dup = db.txs.some((t) => t.user === d.user && t.externalId === d.externalId);
        if (dup) writeErrors.push({ code: 11000 });
        else {
          db.txs.push(d);
          inserted.push(d);
        }
      }
      if (writeErrors.length) {
        throw Object.assign(new Error('E11000'), {
          code: 11000,
          writeErrors,
          insertedDocs: inserted,
        });
      }
      return inserted;
    }),
  },
}));
vi.mock('../models/SubAccount.js', () => ({
  default: {
    find: vi.fn(() => query([])),
    findOne: vi.fn(() => query(db.subAccount)),
    distinct: vi.fn(async () => []),
    updateOne: vi.fn(),
  },
}));
vi.mock('../models/Account.js', () => ({
  default: { find: vi.fn(() => query([])), findOne: vi.fn() },
}));
vi.mock('../models/Debt.js', () => ({ default: { findOne: vi.fn() } }));
vi.mock('../models/User.js', () => ({ default: {} }));
vi.mock('../models/Category.js', () => ({ default: {} }));
vi.mock('../models/BankConnection.js', () => ({ default: {} }));
vi.mock('../models/Budget.js', () => ({
  default: {
    findOne: vi.fn(() =>
      query({
        amount: 50,
        category: { name: 'Burn' },
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-31'),
        toObject: () => ({}),
      })
    ),
  },
}));
vi.mock('../services/enableBankingService.js', () => ({
  decryptSecret: vi.fn(),
  getTransactions: vi.fn(),
  getBalances: vi.fn(async () => ({ balances: [] })),
}));

const { normalizeSplits, receiptToSplits } = await import('../services/transactionSplits.js');
const { default: transactionRouter } = await import('../routes/transactionRoutes.js');
const { default: budgetRouter } = await import('../routes/budgetRoutes.js');
const { syncConnection, buildExternalId } = await import('../services/bankSyncService.js');
const { getTransactions } = await import('../services/enableBankingService.js');
const { default: SubAccount } = await import('../models/SubAccount.js');

const handler = (router, method, path) =>
  router.stack.find((l) => l.route?.path === path && l.route.methods[method]).route.stack[0].handle;

const call = async (router, method, path, req) => {
  const res = {
    statusCode: 200,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
  await handler(router, method, path)({ userId: 'u1', query: {}, body: {}, ...req }, res);
  return res;
};

// Ticket del súper de 8,76 € dividido en 4,89 Supermercado + 3,87 Burn
const SPLITS = [
  { category: 'Supermercado', amount: 4.89, tags: ['recurrente'] },
  { category: 'Burn', amount: 3.87, tags: ['puntual'] },
];
const ticket = (extra = {}) => ({
  _id: 't1',
  user: 'u1',
  type: 'expense',
  category: 'Sin categorizar',
  amount: 8.76,
  tags: [],
  splits: [],
  subAccount: 'sub1',
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.txs = [ticket()];
  db.subAccount = { _id: 'sub1', balance: 100, account: { business: null } };
});

describe('normalizeSplits', () => {
  it('acepta partes que suman el importe al céntimo', () => {
    expect(normalizeSplits(SPLITS, 8.76).splits).toHaveLength(2);
    expect(
      normalizeSplits(
        [
          { category: 'A', amount: 0.1 },
          { category: 'B', amount: 0.2 },
        ],
        0.3
      ).error
    ).toBeUndefined();
  });
  it('rechaza si la suma no cuadra', () => {
    const r = normalizeSplits([SPLITS[0], { ...SPLITS[1], amount: 3.86 }], 8.76);
    expect(r.error).toMatch(/suman 8.75/);
  });
  it('rechaza una sola parte, más de 2 decimales, importes no positivos o sin categoría', () => {
    expect(normalizeSplits([{ category: 'A', amount: 8.76 }], 8.76).error).toBeTruthy();
    expect(
      normalizeSplits(
        [
          { category: 'A', amount: 4.885 },
          { category: 'B', amount: 3.875 },
        ],
        8.76
      ).error
    ).toBeTruthy();
    expect(
      normalizeSplits(
        [
          { category: 'A', amount: 9.76 },
          { category: 'B', amount: -1 },
        ],
        8.76
      ).error
    ).toBeTruthy();
    expect(normalizeSplits([{ category: ' ', amount: 4.89 }, SPLITS[1]], 8.76).error).toBeTruthy();
  });
  it('[] desdivide', () => {
    expect(normalizeSplits([], 8.76)).toEqual({ splits: [] });
  });
});

describe('PUT /transactions/:id/splits', () => {
  it('divide sin tocar el balance de la subcuenta ni el importe', async () => {
    const res = await call(transactionRouter, 'put', '/:id/splits', {
      params: { id: 't1' },
      body: { splits: SPLITS },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.splits.map((s) => s.category)).toEqual(['Supermercado', 'Burn']);
    expect(res.body.amount).toBe(8.76);
    expect(SubAccount.findOne).not.toHaveBeenCalled();
    expect(db.subAccount.balance).toBe(100);

    const undo = await call(transactionRouter, 'put', '/:id/splits', {
      params: { id: 't1' },
      body: { splits: [] },
    });
    expect(undo.body.splits).toEqual([]);
    expect(SubAccount.findOne).not.toHaveBeenCalled();
    expect(db.subAccount.balance).toBe(100);
  });

  it('rechaza partes que no suman y no guarda nada', async () => {
    const res = await call(transactionRouter, 'put', '/:id/splits', {
      params: { id: 't1' },
      body: { splits: [SPLITS[0], { category: 'Burn', amount: 3 }] },
    });
    expect(res.statusCode).toBe(400);
    expect(db.txs[0].splits).toEqual([]);
  });

  it('PUT /:id no cambia el importe de un movimiento dividido', async () => {
    db.txs = [ticket({ splits: SPLITS })];
    const res = await call(transactionRouter, 'put', '/:id', {
      params: { id: 't1' },
      body: { amount: 10 },
    });
    expect(res.statusCode).toBe(400);
    expect(SubAccount.findOne).not.toHaveBeenCalled();
  });
});

describe('agregación por categoría con movimientos divididos', () => {
  beforeEach(() => {
    db.txs = [
      ticket({ splits: SPLITS }),
      ticket({ _id: 't2', category: 'Burn', amount: 10, splits: [], tags: ['puntual'] }),
    ];
  });

  it('by-category cuenta cada parte en su categoría', async () => {
    const res = await call(transactionRouter, 'get', '/statistics/by-category', {});
    const byCat = Object.fromEntries(res.body.map((c) => [c.category, c.expenses]));
    expect(Object.keys(byCat).sort()).toEqual(['Burn', 'Supermercado']);
    expect(byCat.Burn).toBeCloseTo(13.87);
    expect(byCat.Supermercado).toBeCloseTo(4.89);
  });

  it('summary reparte el desglose y mantiene el total', async () => {
    const res = await call(transactionRouter, 'get', '/statistics/summary', {});
    expect(res.body.totalExpenses).toBeCloseTo(18.76);
    const byCat = Object.fromEntries(
      res.body.categoryBreakdown.map((c) => [c.category, c.expense])
    );
    expect(byCat.Supermercado).toBeCloseTo(4.89);
    expect(byCat.Burn).toBeCloseTo(13.87);
  });

  it('by-tag usa las tags de cada parte', async () => {
    const res = await call(transactionRouter, 'get', '/statistics/by-tag', {});
    const byTag = Object.fromEntries(res.body.map((c) => [c.tag, c.expenses]));
    expect(byTag.recurrente).toBeCloseTo(4.89);
    expect(byTag.puntual).toBeCloseTo(13.87);
  });

  it('presupuesto solo suma la parte de su categoría', async () => {
    const res = await call(budgetRouter, 'get', '/:id', { params: { id: 'b1' } });
    expect(res.body.statistics.spent).toBeCloseTo(13.87);
  });
});

describe('sync bancario tras dividir', () => {
  it('no vuelve a importar el movimiento dividido', async () => {
    const ebTx = {
      entry_reference: 'REF-1',
      transaction_amount: { amount: '-8.76', currency: 'EUR' },
      credit_debit_indicator: 'DBIT',
      status: 'BOOK',
      booking_date: '2026-12-15',
      remittance_information: ['MERCADONA'],
    };
    db.txs = [
      ticket({ externalId: buildExternalId('HASH', ebTx), source: 'bank', splits: SPLITS }),
    ];
    getTransactions.mockResolvedValue({ transactions: [ebTx] });
    const connection = {
      user: 'u1',
      sessionIdEncrypted: 'x',
      accounts: [{ uid: 'acc1', identificationHash: 'HASH', subAccount: 'sub1' }],
      save: vi.fn(),
    };

    const created = await syncConnection(connection);

    expect(created).toBe(0);
    expect(db.txs).toHaveLength(1);
    expect(db.txs[0].splits).toEqual(SPLITS);
  });
});

// FEAT-40: ticket copiado a mano (8,76 €): dos líneas de súper, un Burn y un descuento
const ITEMS = [
  { description: 'Leche', amount: 1.2, category: 'Supermercado' },
  { description: 'Pan', amount: 4.19, category: 'Supermercado' },
  { description: 'Descuento pan', amount: -0.5, category: 'Supermercado' },
  { description: 'Burn', amount: 3.87, category: 'Burn' },
];

describe('receiptToSplits', () => {
  it('agrupa las líneas por categoría, con descuentos', () => {
    const r = receiptToSplits(ITEMS, 8.76);
    expect(r.error).toBeUndefined();
    expect(r.items).toHaveLength(4);
    expect(r.splits).toEqual([
      { category: 'Supermercado', amount: 4.89, tags: [] },
      { category: 'Burn', amount: 3.87, tags: [] },
    ]);
  });
  it('una sola categoría: sin partes, cambia la categoría', () => {
    const r = receiptToSplits(
      ITEMS.slice(0, 3).concat({ description: 'Agua', amount: 3.87, category: 'Supermercado' }),
      8.76
    );
    expect(r.splits).toEqual([]);
    expect(r.category).toBe('Supermercado');
  });
  it('rechaza suma que no cuadra, línea sin categoría o categoría en negativo', () => {
    expect(receiptToSplits(ITEMS, 9).error).toMatch(/suman 8.76/);
    expect(
      receiptToSplits([{ ...ITEMS[0], category: '' }, ...ITEMS.slice(1)], 8.76).error
    ).toBeTruthy();
    expect(
      receiptToSplits(
        [
          { description: 'A', amount: 9.76, category: 'Supermercado' },
          { description: 'Descuento', amount: -1, category: 'Burn' },
        ],
        8.76
      ).error
    ).toMatch(/Burn/);
    expect(receiptToSplits([], 8.76).error).toBeTruthy();
  });
});

describe('PUT /transactions/:id/receipt', () => {
  it('guarda el ticket y las partes sin tocar el balance', async () => {
    const res = await call(transactionRouter, 'put', '/:id/receipt', {
      params: { id: 't1' },
      body: { text: 'CONSUM\nLeche 1,20', items: ITEMS },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.receipt.items).toHaveLength(4);
    expect(res.body.splits.map((s) => s.category)).toEqual(['Supermercado', 'Burn']);
    expect(res.body.amount).toBe(8.76);
    expect(db.subAccount.balance).toBe(100);
  });
  it('rechaza un ticket que no cuadra y no guarda nada', async () => {
    const res = await call(transactionRouter, 'put', '/:id/receipt', {
      params: { id: 't1' },
      body: { items: ITEMS.slice(0, 2) },
    });
    expect(res.statusCode).toBe(400);
    expect(db.txs[0].receipt).toBeUndefined();
  });
  it('items: [] borra el ticket', async () => {
    db.txs = [ticket({ receipt: { text: 'x', items: ITEMS }, splits: SPLITS })];
    const res = await call(transactionRouter, 'put', '/:id/receipt', {
      params: { id: 't1' },
      body: { items: [] },
    });
    expect(res.body.receipt).toEqual({ text: '', items: [] });
    expect(res.body.splits).toEqual(SPLITS);
  });
  it('PUT /:id/splits se rechaza si hay ticket', async () => {
    db.txs = [ticket({ receipt: { text: '', items: ITEMS } })];
    const res = await call(transactionRouter, 'put', '/:id/splits', {
      params: { id: 't1' },
      body: { splits: SPLITS },
    });
    expect(res.statusCode).toBe(400);
  });
  it('PUT /:id no cambia el importe de un movimiento con ticket', async () => {
    db.txs = [ticket({ receipt: { text: '', items: ITEMS } })];
    const res = await call(transactionRouter, 'put', '/:id', {
      params: { id: 't1' },
      body: { amount: 10 },
    });
    expect(res.statusCode).toBe(400);
  });
});
