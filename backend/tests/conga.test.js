import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import WebSocket from 'ws';
import User from '../models/User.js';

// La app real, sin Mongo: connect nunca resuelve y los usuarios son de mentira.
process.env.JWT_SECRET ??= 'test-secret';
vi.spyOn(mongoose, 'connect').mockReturnValue(new Promise(() => {}));
const users = {
  robot: { id: 'robot', role: 'user', modules: ['conga'] },
  legacy: { id: 'legacy', role: 'user' },
  boss: { id: 'boss', role: 'admin', modules: [] },
};
// Sirve igual para `await findOne()` y para `findOne().select().lean()`
vi.spyOn(User, 'findOne').mockImplementation(({ id }) => ({
  select: () => ({ lean: async () => users[id] ?? null }),
  then: (resolve) => resolve(users[id] ?? null),
}));
vi.spyOn(User, 'exists').mockImplementation(async ({ id }) => id in users);
const create = vi.spyOn(User, 'create').mockImplementation(async (data) => data);

const { default: app } = await import('../server.js');
const { attachCongaAgent, sendAction, getState, AGENT_PATH } =
  await import('../services/congaBridge.js');
process.env.CONGA_AGENT_TOKEN = 'agent-token';

let server;
let base;
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  attachCongaAgent(server);
  await once(server, 'listening');
  base = `127.0.0.1:${server.address().port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const call = (user, path, options = {}) =>
  fetch(`http://${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(user && {
        Authorization: `Bearer ${jwt.sign({ userId: user }, process.env.JWT_SECRET)}`,
      }),
    },
  });
const act = (user, body) =>
  call(user, '/api/conga/action', { method: 'POST', body: JSON.stringify(body) });

const connectAgent = async (token = 'agent-token') => {
  const ws = new WebSocket(`ws://${base}${AGENT_PATH}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await once(ws, 'open');
  return ws;
};
const until = (check) => vi.waitFor(() => expect(check()).toBe(true));

describe('permisos por módulo', () => {
  const finance = [
    'accounts',
    'subaccounts',
    'transactions',
    'investments',
    'investment-history',
    'debts',
    'dashboard',
    'portfolio-funds',
    'portfolio-builder',
    'categories',
    'budgets',
    'forecasts',
    'businesses',
    'recurring-transactions',
    'manual-assets',
    'bank-connections',
  ].map((name) => `/api/${name}`);

  it('un usuario solo-Conga recibe 403 en todas las rutas de finanzas', async () => {
    for (const path of [...finance, '/API/Accounts', '/uploads/ticket.jpg']) {
      expect((await call('robot', path)).status, path).toBe(403);
    }
  });

  it('sin campo modules se conserva finanzas y no hay Conga', async () => {
    expect((await call('legacy', '/api/no-existe')).status).toBe(404);
    expect((await call('legacy', '/api/conga/state')).status).toBe(403);
  });

  it('admin tiene todo; sin token, nada', async () => {
    expect((await call('boss', '/api/conga/state')).status).toBe(200);
    expect((await call(null, '/api/conga/state')).status).toBe(401);
    expect((await call(null, '/api/accounts')).status).toBe(401);
  });
});

describe('alta de usuarios', () => {
  const add = (user, body) =>
    call(user, '/api/users', { method: 'POST', body: JSON.stringify(body) });
  const guest = { id: 'invitado', name: 'Invitado', password: 'x'.repeat(8), modules: ['conga'] };

  it('solo un admin, con datos válidos y sin pisar a otro', async () => {
    expect((await add('robot', guest)).status).toBe(403);
    for (const bad of [{ password: 'corta' }, { modules: ['otro'] }, { id: 'Con Espacios' }]) {
      expect((await add('boss', { ...guest, ...bad })).status).toBe(400);
    }
    expect((await add('boss', { ...guest, id: 'robot' })).status).toBe(409);
    expect(create).not.toHaveBeenCalled();

    expect((await add('boss', { ...guest, role: 'admin' })).status).toBe(201);
    const [saved] = create.mock.calls[0];
    expect(saved).toMatchObject({ id: 'invitado', modules: ['conga'] });
    expect(saved.password).not.toBe(guest.password);
    expect(saved.role).toBeUndefined();
  });
});

describe('puente WebSocket', () => {
  it('rechaza un token de agente incorrecto', async () => {
    await expect(connectAgent('otro')).rejects.toThrow('401');
  });

  it('sin agente, las acciones devuelven 503', async () => {
    const res = await act('robot', { action: 'start' });
    expect(res.status).toBe(503);
    expect((await (await call('robot', '/api/conga/state')).json()).relay_online).toBe(false);
  });

  it('refleja estado y mapa, y empuja los cambios por SSE', async () => {
    const ws = await connectAgent();
    ws.send(JSON.stringify({ type: 'hello', state: { orders: [] }, map: { map: { name: 'a' } } }));
    await until(() => Array.isArray(getState().orders));

    const events = await call('robot', '/api/conga/events');
    const reader = events.body.getReader();
    let text = '';
    const readUntil = async (needle) => {
      while (!text.includes(needle)) text += new TextDecoder().decode((await reader.read()).value);
    };
    await readUntil('event: map');

    ws.send(JSON.stringify({ type: 'event', event: 'pose', data: { robot: { x: 1 }, trail: [] } }));
    await readUntil('event: pose');
    const map = await (await call('robot', '/api/conga/map')).json();
    expect(map).toMatchObject({ map: { name: 'a' }, pose: { x: 1 } });

    await reader.cancel();
    ws.close();
    await until(() => !getState().relay_online);
  });

  it('apunta por dónde va la segunda pasada y la olvida al empezar otra limpieza', async () => {
    const ws = await connectAgent();
    const event = (name, data) => ws.send(JSON.stringify({ type: 'event', event: name, data }));
    const cleaning = (repeat) =>
      event('state', { state: { state: 'cleaning', repeat_clean: repeat } });
    const pose = (...point) => event('pose', { robot: {}, trail: [point] });
    const map = async () => (await call('robot', '/api/conga/map')).json();

    cleaning(0);
    pose(1, 1);
    cleaning(1);
    pose(2, 2);
    pose(2, 2.01); // casi parado: no suma
    event('state', { state: { state: 'paused', repeat_clean: 1 } });
    cleaning(1);
    pose(3, 3);
    await vi.waitFor(async () =>
      expect((await map()).second).toEqual([
        [2, 2],
        [3, 3],
      ])
    );

    // El aviso de segunda pasada se queda puesto hasta que el robot manda el siguiente estado
    event('state', { state: { state: 'docked', repeat_clean: 1 } });
    cleaning(1);
    pose(4, 4);
    await vi.waitFor(async () => expect((await map()).trail).toEqual([[4, 4]]));
    expect((await map()).second).toEqual([]);
    expect(getState().second_pass).toBe(false);
    ws.close();
    await until(() => !getState().relay_online);
  });

  it('reenvía acciones y devuelve el action_result', async () => {
    const ws = await connectAgent();
    ws.on('message', (raw) => {
      const { id, action, payload } = JSON.parse(raw);
      const ok = action === 'clean_rooms';
      ws.send(JSON.stringify({ type: 'action_result', id, ok, result: payload, error: 'no' }));
    });

    const good = await act('robot', { action: 'clean_rooms', payload: { room_ids: [2] } });
    expect(good.status).toBe(200);
    expect(await good.json()).toMatchObject({ ok: true, result: { room_ids: [2] } });
    expect((await act('robot', { action: 'nope' })).status).toBe(422);
    expect((await act('robot', { payload: {} })).status).toBe(400);
    ws.close();
    await until(() => !getState().relay_online);
  });

  it('da 504 si el agente no contesta y 503 si se cae a medias', async () => {
    const ws = await connectAgent();
    await until(() => getState().relay_online);
    expect((await sendAction('start', {}, 50)).status).toBe(504);
    const inFlight = sendAction('start');
    ws.close();
    expect((await inFlight).status).toBe(503);
  });
});
