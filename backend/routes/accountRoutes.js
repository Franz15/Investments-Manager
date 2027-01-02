import express from 'express';
import Account from '../models/Account.js';
import SubAccount from '../models/SubAccount.js';
import Investment from '../models/Investment.js';
import Transaction from '../models/Transaction.js';
import InvestmentHistory from '../models/InvestmentHistory.js';
import DailyVariation from '../models/DailyVariation.js';
import RecurringTransaction from '../models/RecurringTransaction.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { accountScope, cleanMembers } from '../services/sharedAccountService.js';

const router = express.Router();

// Aplicar middleware de autenticación a todas las rutas
router.use(authenticateToken);

// GET todas las cuentas con sus subcuentas
router.get('/', async (req, res) => {
  try {
    const { business } = req.query;
    const query = accountScope(req.userId);

    // Filtro por negocio
    if (business !== undefined) {
      if (business === 'null' || business === '') {
        query.business = null;
      } else {
        query.business = business;
      }
    }

    const accounts = await Account.find(query)
      .sort({ createdAt: -1 })
      .populate('business', 'name color')
      .populate({
        path: 'subAccounts',
        select: 'name type balance currency',
      });
    res.json(accounts);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET cuenta por ID con subcuentas
router.get('/:id', async (req, res) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      ...accountScope(req.userId),
    }).populate('subAccounts');
    if (!account) {
      return res.status(404).json({ message: 'Cuenta no encontrada' });
    }
    res.json(account);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST crear nueva cuenta
router.post('/', async (req, res) => {
  try {
    const { initialBalance, ...accountData } = req.body;

    // Crear la cuenta principal con userId
    const account = new Account({
      ...accountData,
      user: req.userId,
      members: await cleanMembers(accountData.members, req.userId),
    });
    const savedAccount = await account.save();

    // Crear automáticamente la subcuenta de efectivo "Efectivo"
    const startingBalance = initialBalance !== undefined ? Number(initialBalance) || 0 : 0;
    const subAccount = new SubAccount({
      user: req.userId,
      account: savedAccount._id,
      name: 'Efectivo',
      type: 'cash',
      balance: startingBalance,
      currency: savedAccount.currency,
      description: 'Subcuenta de efectivo de la cuenta',
    });
    await subAccount.save();

    // Retornar la cuenta con sus subcuentas
    const populatedAccount = await Account.findById(savedAccount._id).populate({
      path: 'subAccounts',
      match: { user: req.userId },
    });

    res.status(201).json(populatedAccount);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT actualizar cuenta
router.put('/:id', async (req, res) => {
  try {
    delete req.body.user;
    if (req.body.members !== undefined) {
      req.body.members = await cleanMembers(req.body.members, req.userId);
    }
    const account = await Account.findOneAndUpdate(
      { _id: req.params.id, user: req.userId },
      req.body,
      {
        new: true,
        runValidators: true,
      }
    );
    if (!account) {
      return res.status(404).json({ message: 'Cuenta no encontrada' });
    }
    // Quien deja de ser titular no sigue generando movimientos periódicos en la cuenta
    if (req.body.members !== undefined) {
      await RecurringTransaction.updateMany(
        {
          subAccount: { $in: await SubAccount.distinct('_id', { account: account._id }) },
          user: { $nin: [account.user, ...account.members] },
        },
        { isActive: false }
      );
    }
    res.json(account);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// DELETE eliminar cuenta (eliminación real)
router.delete('/:id', async (req, res) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      user: req.userId,
    });
    if (!account) {
      return res.status(404).json({ message: 'Cuenta no encontrada' });
    }

    const subAccounts = await SubAccount.find({
      account: req.params.id,
      user: req.userId,
    }).select('_id');
    const subAccountIds = subAccounts.map((sub) => sub._id);

    const investments = await Investment.find({
      user: req.userId,
      $or: [
        { account: req.params.id },
        ...(subAccountIds.length > 0 ? [{ subAccount: { $in: subAccountIds } }] : []),
      ],
    }).select('_id');
    const investmentIds = investments.map((inv) => inv._id);

    if (investmentIds.length > 0) {
      await InvestmentHistory.deleteMany({
        user: req.userId,
        investment: { $in: investmentIds },
      });
      await DailyVariation.deleteMany({
        user: req.userId,
        investment: { $in: investmentIds },
      });
      await Investment.deleteMany({ _id: { $in: investmentIds } });
    }

    if (subAccountIds.length > 0) {
      // Sin filtro de usuario: incluye los movimientos y periódicos de los cotitulares
      await Transaction.deleteMany({ subAccount: { $in: subAccountIds } });
      await RecurringTransaction.updateMany(
        { subAccount: { $in: subAccountIds } },
        { isActive: false }
      );
      await SubAccount.deleteMany({
        account: req.params.id,
        user: req.userId,
      });
    }

    // Eliminar la cuenta
    await Account.findByIdAndDelete(req.params.id);

    res.json({ message: 'Cuenta y todas sus subcuentas eliminadas' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
