import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Transaction from '../models/Transaction.js';
import SubAccount from '../models/SubAccount.js';
import Account from '../models/Account.js';
import Debt from '../models/Debt.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import {
  normalizeSplits,
  categoryParts,
  categoryMatch,
  receiptToSplits,
} from '../services/transactionSplits.js';
import {
  accountScope,
  findAccessibleSubAccount,
  findProratedTxs,
  subAccountShares,
  txScope,
} from '../services/sharedAccountService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, '..', 'uploads', 'transactions');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Solo se permiten imágenes o PDFs'));
  },
});

// Reduce debt.remainingAmount by amount. Marks as paid if reaches 0.
async function applyDebtPayment(debtId, userId, amount) {
  const debt = await Debt.findOne({ _id: debtId, user: userId });
  if (!debt || debt.status === 'paid') return;
  debt.remainingAmount = Math.max(0, debt.remainingAmount - amount);
  if (debt.remainingAmount <= 0) debt.status = 'paid';
  await debt.save();
}

// Reverse a previously applied debt payment.
async function reverseDebtPayment(debtId, userId, amount) {
  const debt = await Debt.findOne({ _id: debtId, user: userId });
  if (!debt) return;
  debt.remainingAmount = Math.min(debt.totalAmount, debt.remainingAmount + amount);
  if (debt.status === 'paid' && debt.remainingAmount > 0) debt.status = 'active';
  await debt.save();
}

const router = express.Router();

// Aplicar middleware de autenticaci?n a todas las rutas
router.use(authenticateToken);

// GET todas las transacciones
router.get('/', async (req, res) => {
  try {
    const { subAccountId, accountId, startDate, endDate, type, category, business, debt } =
      req.query;
    const shares = await subAccountShares(req.userId);
    const query = await txScope(req.userId, shares);

    if (subAccountId) {
      query.subAccount = subAccountId;
    } else if (accountId) {
      // Si se busca por accountId, buscar transacciones directas de la cuenta o de sus subcuentas
      const subAccounts = await SubAccount.find({ account: accountId });
      query.$and.push({
        $or: [{ account: accountId }, { subAccount: { $in: subAccounts.map((sa) => sa._id) } }],
      });
    }

    if (type) {
      query.type = type;
    }

    if (category) {
      query.$and.push(categoryMatch(category));
    }

    // Filtro por negocio: "null" o "" = personal, ID = negocio específico
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    if (debt) {
      query.debt = debt;
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const transactions = await Transaction.find(query)
      .populate({ path: 'account', select: 'name bankName currency' })
      .populate({
        path: 'subAccount',
        select: 'name type balance currency',
        populate: { path: 'account', select: 'name bankName' },
      })
      .populate('business', 'name color')
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount',
        match: { user: req.userId },
      })
      .sort({ date: -1 });
    // `share`: parte del usuario en una cuenta conjunta, para que los totales cuadren
    res.json(
      transactions.map((t) => ({
        ...t.toJSON(),
        share: shares.get(String(t.subAccount?._id)) ?? 1,
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET fecha más antigua de transacciones
router.get('/oldest-date', async (req, res) => {
  try {
    const { business } = req.query;
    const query = await txScope(req.userId);

    // Filtro por negocio
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    // Obtener solo la fecha más antigua usando sort y limit
    const oldestTransaction = await Transaction.findOne(query)
      .sort({ date: 1 })
      .select('date')
      .limit(1);

    if (oldestTransaction && oldestTransaction.date) {
      res.json({ oldestDate: oldestTransaction.date });
    } else {
      // Si no hay transacciones, devolver null o una fecha por defecto
      res.json({ oldestDate: null });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET estadísticas de transacciones
router.get('/statistics/summary', async (req, res) => {
  try {
    const { startDate, endDate, type, business } = req.query;
    const query = {};

    if (type) {
      query.type = type;
    }

    // Filtro por negocio
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const transactions = await findProratedTxs(req.userId, query);

    const totalIncome = transactions
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalExpenses = transactions
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);

    const balance = totalIncome - totalExpenses;
    const transactionCount = transactions.length;

    // Agrupar por categoría
    const byCategory = {};
    transactions.forEach((t) => {
      if (t.type === 'expense' || t.type === 'income') {
        categoryParts(t).forEach((p) => {
          if (!byCategory[p.category]) {
            byCategory[p.category] = { income: 0, expense: 0 };
          }
          if (t.type === 'income') {
            byCategory[p.category].income += p.amount;
          } else {
            byCategory[p.category].expense += p.amount;
          }
        });
      }
    });

    const categoryBreakdown = Object.entries(byCategory).map(([category, amounts]) => ({
      category,
      income: amounts.income,
      expense: amounts.expense,
      net: amounts.income - amounts.expense,
    }));

    res.json({
      totalIncome,
      totalExpenses,
      balance,
      transactionCount,
      categoryBreakdown: categoryBreakdown.sort((a, b) => {
        const aTotal = Math.abs(a.expense || a.income);
        const bTotal = Math.abs(b.expense || b.income);
        return bTotal - aTotal;
      }),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET estadísticas agregadas por período
router.get('/statistics/by-period', async (req, res) => {
  try {
    const { period, startDate, endDate, business, compareWith } = req.query;
    const query = {};

    // Filtro por negocio
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    // Fechas base
    let baseStartDate, baseEndDate;
    if (startDate && endDate) {
      baseStartDate = new Date(startDate);
      baseEndDate = new Date(endDate);
    } else {
      // Por defecto, último año
      baseEndDate = new Date();
      baseStartDate = new Date();
      baseStartDate.setFullYear(baseEndDate.getFullYear() - 1);
    }

    // Período de comparación (si existe)
    let compareStartDate, compareEndDate;
    if (compareWith === 'previous') {
      const periodDays = Math.ceil((baseEndDate - baseStartDate) / (1000 * 60 * 60 * 24));
      compareEndDate = new Date(baseStartDate);
      compareEndDate.setDate(compareEndDate.getDate() - 1);
      compareStartDate = new Date(compareEndDate);
      compareStartDate.setDate(compareStartDate.getDate() - periodDays + 1);
    }

    // Función para agrupar por período
    const groupByPeriod = (transactions, periodType) => {
      const grouped = {};

      transactions.forEach((t) => {
        const date = new Date(t.date);
        let key;

        if (periodType === 'monthly') {
          key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        } else if (periodType === 'quarterly') {
          const quarter = Math.floor(date.getMonth() / 3) + 1;
          key = `${date.getFullYear()}-Q${quarter}`;
        } else if (periodType === 'yearly') {
          key = `${date.getFullYear()}`;
        }

        if (!grouped[key]) {
          grouped[key] = {
            period: key,
            income: 0,
            expenses: 0,
            balance: 0,
            transactionCount: 0,
          };
        }

        if (t.type === 'income') {
          grouped[key].income += t.amount;
        } else if (t.type === 'expense') {
          grouped[key].expenses += t.amount;
        }
        grouped[key].balance = grouped[key].income - grouped[key].expenses;
        grouped[key].transactionCount += 1;
      });

      return Object.values(grouped).sort((a, b) => a.period.localeCompare(b.period));
    };

    // Obtener transacciones del período base
    query.date = {
      $gte: baseStartDate,
      $lte: baseEndDate,
    };
    const baseTransactions = await findProratedTxs(req.userId, query);

    const baseData = groupByPeriod(baseTransactions, period || 'monthly');

    // Obtener transacciones del período de comparación (si existe)
    let compareData = [];
    if (compareWith === 'previous' && compareStartDate && compareEndDate) {
      const compareQuery = { ...query };
      compareQuery.date = {
        $gte: compareStartDate,
        $lte: compareEndDate,
      };
      const compareTransactions = await findProratedTxs(req.userId, compareQuery);
      compareData = groupByPeriod(compareTransactions, period || 'monthly');
    }

    res.json({
      period: period || 'monthly',
      basePeriod: {
        startDate: baseStartDate.toISOString(),
        endDate: baseEndDate.toISOString(),
        data: baseData,
      },
      comparePeriod:
        compareWith === 'previous' && compareData.length > 0
          ? {
              startDate: compareStartDate.toISOString(),
              endDate: compareEndDate.toISOString(),
              data: compareData,
            }
          : null,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET estadísticas por categoría
router.get('/statistics/by-category', async (req, res) => {
  try {
    const { startDate, endDate, type, business } = req.query;
    const query = {};

    if (type) {
      query.type = type;
    }

    // Filtro por negocio
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const transactions = await findProratedTxs(req.userId, query);

    const categoryStats = {};
    transactions.forEach((t) => {
      categoryParts(t).forEach((p) => {
        if (!categoryStats[p.category]) {
          categoryStats[p.category] = {
            category: p.category,
            income: 0,
            expenses: 0,
            count: 0,
          };
        }
        if (t.type === 'income') {
          categoryStats[p.category].income += p.amount;
        } else if (t.type === 'expense') {
          categoryStats[p.category].expenses += p.amount;
        }
        categoryStats[p.category].count += 1;
      });
    });

    const result = Object.values(categoryStats).map((stat) => ({
      ...stat,
      balance: stat.income - stat.expenses,
    }));

    res.json(
      result.sort((a, b) => {
        const totalA = a.income + a.expenses;
        const totalB = b.income + b.expenses;
        return totalB - totalA;
      })
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET estadísticas por tag
router.get('/statistics/by-tag', async (req, res) => {
  try {
    const { startDate, endDate, type, business } = req.query;
    const query = {};

    if (type) query.type = type;

    if (business !== undefined) {
      query.business = business === 'null' || business === '' ? null : business;
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    // Only load transactions that have at least one tag (own or in a split part)
    const transactions = await findProratedTxs(req.userId, {
      ...query,
      $or: [{ 'tags.0': { $exists: true } }, { 'splits.tags.0': { $exists: true } }],
    });

    const tagStats = {};
    transactions.forEach((t) => {
      const amountByTag = {};
      categoryParts(t).forEach((p) => {
        p.tags.forEach((tag) => {
          amountByTag[tag] = (amountByTag[tag] || 0) + p.amount;
        });
      });
      Object.entries(amountByTag).forEach(([tag, amount]) => {
        if (!tagStats[tag]) tagStats[tag] = { tag, income: 0, expenses: 0, count: 0 };
        if (t.type === 'income') tagStats[tag].income += amount;
        else if (t.type === 'expense') tagStats[tag].expenses += amount;
        tagStats[tag].count += 1;
      });
    });

    const result = Object.values(tagStats).map((s) => ({
      ...s,
      balance: s.income - s.expenses,
    }));

    res.json(result.sort((a, b) => b.income + b.expenses - (a.income + a.expenses)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET transacción por ID
router.get('/:id', async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    })
      .populate('account')
      .populate({ path: 'subAccount', populate: { path: 'account' } })
      .populate('business', 'name color')
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount monthlyPayment',
        match: { user: req.userId },
      });
    if (!transaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    res.json(transaction);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST crear nueva transacci?n
router.post('/', async (req, res) => {
  try {
    // FEAT-39: partes opcionales al crear, mismas reglas que PUT /:id/splits
    if (req.body.splits !== undefined) {
      const { splits, error } = normalizeSplits(req.body.splits, req.body.amount);
      if (error) return res.status(400).json({ message: error });
      req.body.splits = splits;
    }

    let targetSubAccount = null;

    // Si se proporciona subAccount, usarla directamente
    if (req.body.subAccount) {
      targetSubAccount = await findAccessibleSubAccount(req.userId, req.body.subAccount);
      if (!targetSubAccount) {
        return res.status(404).json({ message: 'Subcuenta no encontrada' });
      }
    }
    // Si se proporciona account pero no subAccount, buscar o crear una subcuenta de tipo cash
    else if (req.body.account) {
      const account = await Account.findOne({
        _id: req.body.account,
        ...accountScope(req.userId),
      });
      if (!account) {
        return res.status(404).json({ message: 'Cuenta no encontrada' });
      }

      // Buscar una subcuenta de tipo cash en esta cuenta
      targetSubAccount = await SubAccount.findOne({
        account: req.body.account,
        type: 'cash',
      });

      // Si no existe, crear una autom?ticamente (del dueño de la cuenta)
      if (!targetSubAccount) {
        targetSubAccount = new SubAccount({
          user: account.user,
          account: req.body.account,
          name: 'Cuenta Principal',
          type: 'cash',
          balance: 0,
          currency: account.currency,
          description: 'Subcuenta creada automáticamente para movimientos',
        });
        await targetSubAccount.save();
      }
    } else {
      return res.status(400).json({
        message: 'Debe especificar una cuenta o subcuenta',
      });
    }

    // Crear la transacci?n con la subcuenta encontrada/creada
    const transaction = new Transaction({
      ...req.body,
      user: req.userId,
      account: targetSubAccount.account || req.body.account,
      subAccount: targetSubAccount._id,
    });
    const savedTransaction = await transaction.save();

    // Actualizar balance de la subcuenta
    if (req.body.type === 'income') {
      targetSubAccount.balance += req.body.amount;
    } else if (req.body.type === 'expense') {
      targetSubAccount.balance -= req.body.amount;
      // Validar que el balance no sea negativo
      if (targetSubAccount.balance < 0) {
        // Revertir el cambio
        targetSubAccount.balance += req.body.amount;
        await targetSubAccount.save();
        // Eliminar la transacci?n creada
        await Transaction.findByIdAndDelete(savedTransaction._id);
        return res.status(400).json({
          message: 'El balance de la subcuenta no puede ser negativo',
        });
      }
    }
    // Para transferencias, no actualizamos el balance aqu? (se maneja en el frontend con dos transacciones)
    await targetSubAccount.save();

    // Si la transacción está vinculada a una deuda, reducir el importe pendiente
    if (req.body.debt && req.body.type === 'expense') {
      await applyDebtPayment(req.body.debt, req.userId, parseFloat(req.body.amount));
    }

    const populatedTransaction = await Transaction.findById(savedTransaction._id)
      .populate({ path: 'account' })
      .populate({ path: 'subAccount', populate: { path: 'account' } })
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount monthlyPayment',
        match: { user: req.userId },
      });
    res.status(201).json(populatedTransaction);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT actualizar transacción
router.put('/:id', async (req, res) => {
  try {
    // Obtener la transacción original antes de actualizarla
    const oldTransaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });
    if (!oldTransaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    // FEAT-39: las partes solo se cambian en PUT /:id/splits
    if (req.body.splits !== undefined) {
      return res.status(400).json({ message: 'Usa PUT /transactions/:id/splits para dividir' });
    }
    if (req.body.receipt !== undefined) {
      return res.status(400).json({ message: 'Usa PUT /transactions/:id/receipt para el ticket' });
    }
    if (
      (oldTransaction.splits?.length || oldTransaction.receipt?.items?.length) &&
      req.body.amount !== undefined &&
      Math.round(parseFloat(req.body.amount) * 100) !== Math.round(oldTransaction.amount * 100)
    ) {
      return res
        .status(400)
        .json({ message: 'Quita el ticket o desdivide el movimiento antes de cambiar su importe' });
    }

    // La deuda es del autor: un cotitular ni la ve ni la cambia
    if (oldTransaction.user !== req.userId) delete req.body.debt;

    // Valores nuevos (o los antiguos si no se proporcionaron)
    const newType = req.body.type || oldTransaction.type;
    const newAmount = req.body.amount !== undefined ? req.body.amount : oldTransaction.amount;
    const newAccountId = req.body.account || oldTransaction.account;
    const newSubAccountId = req.body.subAccount || oldTransaction.subAccount;

    // Revertir el balance de la subcuenta original
    const oldSubAccount = await findAccessibleSubAccount(req.userId, oldTransaction.subAccount);
    if (oldSubAccount) {
      if (oldTransaction.type === 'income') {
        oldSubAccount.balance -= oldTransaction.amount;
      } else if (oldTransaction.type === 'expense') {
        oldSubAccount.balance += oldTransaction.amount;
      }
      await oldSubAccount.save();
    }

    // Obtener la nueva subcuenta
    let newSubAccount = null;
    if (newSubAccountId) {
      newSubAccount = await findAccessibleSubAccount(req.userId, newSubAccountId);
    } else if (newAccountId) {
      // Si se proporciona account pero no subAccount, buscar o crear una subcuenta de tipo cash
      const account = await Account.findOne({
        _id: newAccountId,
        ...accountScope(req.userId),
      });
      if (!account) {
        // Revertir el cambio en la subcuenta original
        if (oldSubAccount) {
          if (oldTransaction.type === 'income') {
            oldSubAccount.balance += oldTransaction.amount;
          } else if (oldTransaction.type === 'expense') {
            oldSubAccount.balance -= oldTransaction.amount;
          }
          await oldSubAccount.save();
        }
        return res.status(404).json({ message: 'Cuenta no encontrada' });
      }

      // Buscar una subcuenta de tipo cash en esta cuenta
      newSubAccount = await SubAccount.findOne({
        account: newAccountId,
        type: 'cash',
      });

      // Si no existe, crear una automáticamente (del dueño de la cuenta)
      if (!newSubAccount) {
        newSubAccount = new SubAccount({
          user: account.user,
          account: newAccountId,
          name: 'Cuenta Principal',
          type: 'cash',
          balance: 0,
          currency: account.currency,
          description: 'Subcuenta creada automáticamente para movimientos',
        });
        await newSubAccount.save();
      }
    }

    if (!newSubAccount) {
      // Revertir el cambio en la subcuenta original si la nueva no existe
      if (oldSubAccount) {
        if (oldTransaction.type === 'income') {
          oldSubAccount.balance += oldTransaction.amount;
        } else if (oldTransaction.type === 'expense') {
          oldSubAccount.balance -= oldTransaction.amount;
        }
        await oldSubAccount.save();
      }
      return res.status(404).json({ message: 'Subcuenta no encontrada' });
    }

    // Aplicar el nuevo balance
    if (newType === 'income') {
      newSubAccount.balance += newAmount;
    } else if (newType === 'expense') {
      newSubAccount.balance -= newAmount;
      // Validar que el balance no sea negativo (solo para expenses)
      if (newSubAccount.balance < 0) {
        // Revertir el cambio
        newSubAccount.balance += newAmount;
        await newSubAccount.save();
        // Revertir también el cambio en la subcuenta original
        if (oldSubAccount) {
          if (oldTransaction.type === 'income') {
            oldSubAccount.balance += oldTransaction.amount;
          } else if (oldTransaction.type === 'expense') {
            oldSubAccount.balance -= oldTransaction.amount;
          }
          await oldSubAccount.save();
        }
        return res.status(400).json({
          message: 'El balance de la subcuenta no puede ser negativo',
        });
      }
    }
    // Para transferencias, no actualizamos el balance aquí (se maneja en el frontend con dos transacciones)

    await newSubAccount.save();

    // Sincronizar deuda: revertir efecto de la deuda anterior, aplicar la nueva
    const oldDebtId = oldTransaction.debt?.toString?.() || oldTransaction.debt;
    const newDebtId = req.body.debt !== undefined ? req.body.debt || null : oldDebtId;
    const oldAmount = oldTransaction.amount;
    const newAmountVal = req.body.amount !== undefined ? parseFloat(req.body.amount) : oldAmount;

    // La deuda es del autor de la transacción (puede editarla un cotitular)
    if (oldDebtId && oldTransaction.type === 'expense') {
      await reverseDebtPayment(oldDebtId, oldTransaction.user, oldAmount);
    }
    if (newDebtId && (req.body.type || oldTransaction.type) === 'expense') {
      await applyDebtPayment(newDebtId, oldTransaction.user, newAmountVal);
    }

    // Actualizar la transacción (el autor no cambia)
    const updateData = {
      ...req.body,
      user: oldTransaction.user,
      account: newSubAccount.account || newAccountId || oldTransaction.account,
      subAccount: newSubAccount._id,
    };
    const transaction = await Transaction.findOneAndUpdate({ _id: req.params.id }, updateData, {
      new: true,
      runValidators: true,
    })
      .populate('account')
      .populate({ path: 'subAccount', populate: { path: 'account' } })
      .populate('business', 'name color')
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount monthlyPayment',
        match: { user: req.userId },
      });
    if (!transaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    res.json(transaction);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT ticket de un movimiento (FEAT-40): { text, items: [{ description, amount, category }] }.
// Las líneas deben sumar el importe; agrupadas por categoría pasan a ser las partes
// (o la categoría del movimiento si solo hay una). items: [] borra el ticket y no toca las partes.
router.put('/:id/receipt', async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });
    if (!transaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    const text = typeof req.body.text === 'string' ? req.body.text : '';
    let update;
    if (Array.isArray(req.body.items) && req.body.items.length === 0) {
      update = { receipt: { text: '', items: [] } };
    } else {
      const { items, splits, category, error } = receiptToSplits(
        req.body.items,
        transaction.amount
      );
      if (error) {
        return res.status(400).json({ message: error });
      }
      update = { receipt: { text, items }, splits };
      if (category) update.category = category;
    }

    const updated = await Transaction.findOneAndUpdate(
      { _id: req.params.id, ...(await txScope(req.userId)) },
      update,
      { new: true, runValidators: true }
    )
      .populate('account')
      .populate({ path: 'subAccount', populate: { path: 'account' } })
      .populate('business', 'name color')
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount monthlyPayment',
        match: { user: req.userId },
      });
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT dividir un movimiento en partes por categoría (FEAT-39). splits: [] desdivide.
// Solo cambia `splits`: ni balance de subcuenta, ni deuda, ni externalId.
router.put('/:id/splits', async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });
    if (!transaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    if (transaction.receipt?.items?.length) {
      return res
        .status(400)
        .json({ message: 'Tiene ticket: cambia las partes editando el ticket' });
    }
    const { splits, error } = normalizeSplits(req.body.splits, transaction.amount);
    if (error) {
      return res.status(400).json({ message: error });
    }

    const updated = await Transaction.findOneAndUpdate(
      { _id: req.params.id, ...(await txScope(req.userId)) },
      { splits },
      { new: true, runValidators: true }
    )
      .populate('account')
      .populate({ path: 'subAccount', populate: { path: 'account' } })
      .populate('business', 'name color')
      .populate({
        path: 'debt',
        select: 'name type remainingAmount totalAmount monthlyPayment',
        match: { user: req.userId },
      });
    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// DELETE eliminar transacci?n
router.delete('/:id', async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });

    if (!transaction) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    // Revertir balance de la subcuenta (verificar que pertenece al usuario)
    if (transaction.subAccount) {
      const subAccount = await findAccessibleSubAccount(req.userId, transaction.subAccount);
      if (subAccount) {
        if (transaction.type === 'income') {
          subAccount.balance -= transaction.amount;
        } else if (transaction.type === 'expense') {
          subAccount.balance += transaction.amount;
        }
        await subAccount.save();
      }
    }

    // Si la transacción estaba vinculada a una deuda, restaurar el importe pendiente
    if (transaction.debt && transaction.type === 'expense') {
      await reverseDebtPayment(transaction.debt, transaction.user, transaction.amount);
    }

    await Transaction.findByIdAndDelete(req.params.id);
    res.json({ message: 'Movimiento eliminado' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST subir imagen a una transacción
router.post('/:id/image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No se ha enviado ninguna imagen' });
    }

    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });
    if (!transaction) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    // Eliminar imagen anterior si existe
    if (transaction.imageUrl) {
      const oldPath = path.join(__dirname, '..', transaction.imageUrl.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    transaction.imageUrl = `/uploads/transactions/${req.file.filename}`;
    await transaction.save();

    res.json({ imageUrl: transaction.imageUrl });
  } catch (error) {
    if (req.file) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (_) {}
    }
    res.status(500).json({ message: error.message });
  }
});

// DELETE eliminar imagen de una transacción
router.delete('/:id/image', async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      ...(await txScope(req.userId)),
    });
    if (!transaction) return res.status(404).json({ message: 'Movimiento no encontrado' });

    if (transaction.imageUrl) {
      const filePath = path.join(__dirname, '..', transaction.imageUrl.replace(/^\//, ''));
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      transaction.imageUrl = null;
      await transaction.save();
    }

    res.json({ message: 'Imagen eliminada' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
