import { describe, it, expect, vi, afterEach } from 'vitest';
import Account from '../models/Account.js';
import SubAccount from '../models/SubAccount.js';
import Transaction from '../models/Transaction.js';
import User from '../models/User.js';
import {
  shareOf,
  prorate,
  prorateTxs,
  txScope,
  cleanMembers,
  findAccessibleSubAccount,
} from '../services/sharedAccountService.js';

afterEach(() => vi.restoreAllMocks());

describe('prorrateo de cuentas conjuntas', () => {
  it('cuenta conjunta de dos titulares → 50%, cuenta normal → 100%', () => {
    expect(shareOf({ members: ['ana'] })).toBe(0.5);
    expect(shareOf({ members: [] })).toBe(1);
    expect(shareOf({})).toBe(1);
  });

  it('prorratea solo las subcuentas conjuntas', () => {
    const shares = new Map([['joint', 0.5]]);
    const subs = [
      { _id: 'joint', balance: 1000 },
      { _id: 'mine', balance: 300 },
    ];
    expect(prorate(subs, shares, 'balance').map((s) => s.balance)).toEqual([500, 300]);
    const txs = [{ subAccount: 'joint', amount: 80 }];
    expect(prorate(txs, shares, 'amount', 'subAccount')[0].amount).toBe(40);
  });

  it('prorratea también las partes de un movimiento dividido', () => {
    const tx = { subAccount: 'joint', amount: 80, splits: [{ amount: 50 }, { amount: 30 }] };
    const [half] = prorateTxs([tx], new Map([['joint', 0.5]]));
    expect([half.amount, ...half.splits.map((s) => s.amount)]).toEqual([40, 25, 15]);
  });
});

describe('acceso compartido', () => {
  it('txScope: propios y de subcuentas visibles, sin las que ya no comparte', async () => {
    vi.spyOn(Transaction, 'distinct').mockResolvedValue(['mine', 'exjoint']);
    vi.spyOn(SubAccount, 'distinct').mockResolvedValue(['exjoint']);
    const scope = await txScope('javier', new Map([['joint', 0.5]]));
    // En $and: un $or añadido después no puede abrir el filtro a otros usuarios
    expect({ ...scope, $or: [{ tag: 1 }] }.$and).toEqual([
      {
        $or: [
          { user: 'javier', subAccount: { $nin: ['exjoint'] } },
          { subAccount: { $in: ['joint'] } },
        ],
      },
    ]);
  });

  it('cleanMembers: sin dueño ni repetidos, normaliza espacios/mayúsculas y avisa si no existe', async () => {
    const distinct = vi.spyOn(User, 'distinct').mockResolvedValue(['ana']);
    expect(await cleanMembers([' Ana ', 'ana', '', null, 'javier'], 'javier')).toEqual(['ana']);
    expect(await cleanMembers([], 'javier')).toEqual([]);
    expect(distinct).toHaveBeenCalledTimes(1);
    await expect(cleanMembers(['ana', 'nadie'], 'javier')).rejects.toThrow('nadie');
  });

  it('findAccessibleSubAccount: dueño y cotitular sí, ajeno no', async () => {
    const sub = { _id: 's1', user: 'javier', account: 'a1' };
    vi.spyOn(SubAccount, 'findById').mockResolvedValue(sub);
    const exists = vi
      .spyOn(Account, 'exists')
      .mockImplementation(async (q) => q.$and[0].$or.some((c) => c.members === 'ana'));

    expect(await findAccessibleSubAccount('javier', 's1')).toBe(sub);
    expect(await findAccessibleSubAccount('ana', 's1')).toBe(sub);
    expect(await findAccessibleSubAccount('intruso', 's1')).toBeNull();
    expect(exists).toHaveBeenLastCalledWith({
      _id: 'a1',
      $and: [{ $or: [{ user: 'intruso' }, { members: 'intruso' }] }],
    });
  });
});
