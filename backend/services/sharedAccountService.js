import Account from '../models/Account.js';
import SubAccount from '../models/SubAccount.js';
import Transaction from '../models/Transaction.js';
import User from '../models/User.js';

// Cuentas conjuntas (FEAT-50): el dueño sigue en `user`, los cotitulares en `members`.
// Los filtros van en $and para que añadir un $or a la consulta no los pise.
export const accountScope = (userId) => ({
  $and: [{ $or: [{ user: userId }, { members: userId }] }],
});

// Parte de cada titular en el patrimonio: 1 / (dueño + miembros). Cuenta normal → 1.
export const shareOf = (account) => 1 / (1 + (account.members?.length ?? 0));

// subAccountId → parte del usuario, para todas las subcuentas que puede ver
export async function subAccountShares(userId) {
  const accounts = await Account.find(accountScope(userId)).select('members').lean();
  const share = new Map(accounts.map((a) => [String(a._id), shareOf(a)]));
  const subs = await SubAccount.find({ account: { $in: accounts.map((a) => a._id) } })
    .select('account')
    .lean();
  return new Map(subs.map((s) => [String(s._id), share.get(String(s.account))]));
}

// Movimientos visibles: los de sus subcuentas, los escriba quien los escriba, y los propios
// salvo los de una cuenta conjunta de la que ya no es titular
export async function txScope(userId, shares) {
  shares ??= await subAccountShares(userId);
  const visible = [...shares.keys()];
  const used = await Transaction.distinct('subAccount', { user: userId });
  const lost = await SubAccount.distinct('_id', {
    _id: { $in: used, $nin: visible },
    user: { $ne: userId },
  });
  return {
    $and: [
      { $or: [{ user: userId, subAccount: { $nin: lost } }, { subAccount: { $in: visible } }] },
    ],
  };
}

// Copias lean con `field` multiplicado por la parte del usuario según la subcuenta en `key`
export const prorate = (docs, shares, field, key = '_id') =>
  docs.map((d) => ({ ...d, [field]: d[field] * (shares.get(String(d[key])) ?? 1) }));

// Movimientos lean con su importe y el de sus partes en la proporción del usuario
export const prorateTxs = (txs, shares) =>
  prorate(txs, shares, 'amount', 'subAccount').map((t) =>
    t.splits?.length
      ? {
          ...t,
          splits: t.splits.map((s) => ({
            ...s,
            amount: s.amount * (shares.get(String(t.subAccount)) ?? 1),
          })),
        }
      : t
  );

// Movimientos visibles que cumplen `filter`, con los importes que le tocan al usuario
export async function findProratedTxs(userId, filter = {}) {
  const shares = await subAccountShares(userId);
  const scope = await txScope(userId, shares);
  return prorateTxs(await Transaction.find({ $and: [scope, filter] }).lean(), shares);
}

// Subcuenta propia o de una cuenta conjunta del usuario; null si no tiene acceso
export async function findAccessibleSubAccount(userId, id) {
  const sub = await SubAccount.findById(id);
  if (!sub) return null;
  if (sub.user === userId) return sub;
  return (await Account.exists({ _id: sub.account, ...accountScope(userId) })) ? sub : null;
}

// Ids de cotitulares sin repetir ni incluir al dueño; falla si alguno no existe
export async function cleanMembers(members, ownerId) {
  const ids = [
    ...new Set(
      (Array.isArray(members) ? members : [])
        .map((m) =>
          String(m ?? '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    ),
  ].filter((id) => id !== ownerId);
  if (!ids.length) return [];
  const found = await User.distinct('id', { id: { $in: ids } });
  const unknown = ids.filter((id) => !found.includes(id));
  if (unknown.length) throw new Error(`No existe el usuario: ${unknown.join(', ')}`);
  return ids;
}
