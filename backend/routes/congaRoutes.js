import express from 'express';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { requireModule } from '../middleware/moduleMiddleware.js';
import { bus, getMap, getState, sendAction } from '../services/congaBridge.js';

const router = express.Router();
router.use(authenticateToken, requireModule('conga'));

router.get('/state', (req, res) => res.json(getState()));
router.get('/map', (req, res) => res.json(getMap()));

router.get('/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  const send = (event, data) => {
    // Un cliente que no lee se corta y ya reconectará.
    if (res.writableLength > 8 * 1024 * 1024) return res.destroy();
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  send('state', getState());
  send('map', getMap());
  bus.on('event', send);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  res.on('close', () => {
    clearInterval(ping);
    bus.off('event', send);
  });
});

router.post('/action', async (req, res) => {
  const { action, payload = {} } = req.body ?? {};
  if (typeof action !== 'string' || !action || typeof payload !== 'object' || !payload) {
    return res.status(400).json({ ok: false, error: 'Acción inválida' });
  }
  const { status, body } = await sendAction(action, payload);
  res.status(status).json(body);
});

export default router;
