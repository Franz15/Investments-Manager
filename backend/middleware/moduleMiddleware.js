import express from 'express';
import User from '../models/User.js';
import { authenticateToken } from './authMiddleware.js';

export const MODULES = ['finances', 'conga'];

// Los usuarios anteriores a los módulos no tienen el campo: son de finanzas.
export const hasModule = (user, name) =>
  user.role === 'admin' || user.id === 'javier' || (user.modules ?? ['finances']).includes(name);

export const requireModule = (name) => async (req, res, next) => {
  try {
    const user = await User.findOne({ id: req.userId }).select('id role modules').lean();
    if (!user || !hasModule(user, name)) {
      return res.status(403).json({ message: 'No tienes acceso a este módulo' });
    }
    next();
  } catch (error) {
    console.error('Error en requireModule:', error);
    res.status(500).json({ message: 'Error al verificar permisos' });
  }
};

// Denegar por defecto: todo lo que no esté en esta lista son datos de finanzas.
const OPEN = /^\/(auth|users|health|conga)(\/|$)/;
export const financeGate = express.Router().use(authenticateToken, requireModule('finances'));
export const moduleGate = (req, res, next) =>
  OPEN.test(req.path) ? next() : financeGate(req, res, next);
