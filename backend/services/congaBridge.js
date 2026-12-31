// Puente con el add-on conga6090-ha (la Pi se conecta por WebSocket saliente).
// shortcut: estado en memoria y un solo agente; con varias instancias o varios robots, mover a Redis.
import { WebSocketServer } from 'ws';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';

export const AGENT_PATH = '/api/conga/agent';
const PING_MS = 30_000;
const EMPTY_MAP = { map: null, pose: null, trail: [], map_empty: false };
const MAX_SECOND = 2000;

export const bus = new EventEmitter().setMaxListeners(0);

let agent = null;
let snapshot = null;
let mapPayload = EMPTY_MAP;
let second = []; // puntos (en metros) por los que ha dado la segunda pasada
let firstPassSeen = true;
let secondPass = false;
const pending = new Map(); // id → { resolve, timer }

export const getState = () => ({
  ...snapshot,
  second_pass: secondPass,
  relay_online: agent !== null,
});
export const getMap = () => ({ ...mapPayload, second });

const publish = (event, data) => bus.emit('event', event, data);

const settle = (id, status, body) => {
  const request = pending.get(id);
  if (!request) return;
  pending.delete(id);
  clearTimeout(request.timer);
  request.resolve({ status, body });
};

const failPending = () => {
  for (const id of pending.keys()) {
    settle(id, 503, { ok: false, error: 'Se perdió la conexión con la Conga' });
  }
};

export const sendAction = (action, payload = {}, timeoutMs = 10_000) =>
  new Promise((resolve) => {
    if (!agent) {
      return resolve({ status: 503, body: { ok: false, error: 'La Conga no está conectada' } });
    }
    const id = randomUUID();
    const timer = setTimeout(
      () => settle(id, 504, { ok: false, error: 'La Conga no ha respondido a tiempo' }),
      timeoutMs
    );
    pending.set(id, { resolve, timer });
    agent.send(JSON.stringify({ type: 'action', id, action, payload }));
  });

const setSnapshot = (next) => {
  const before = snapshot?.state?.state;
  const { state, repeat_clean: repeat } = next?.state ?? {};
  const active = state === 'cleaning' || state === 'paused';
  if (state === 'cleaning' && before !== 'cleaning' && before !== 'paused') {
    second = [];
    // El robot puede arrancar con el aviso de la limpieza anterior: no vale hasta ver una primera
    firstPassSeen = before === undefined;
  }
  if (active && repeat !== 1) firstPassSeen = true;
  secondPass = active && repeat === 1 && firstPassSeen;
  snapshot = next;
};

const trackSecondPass = (trail) => {
  const point = trail?.at(-1);
  if (!secondPass || snapshot.state.state !== 'cleaning' || !point) return;
  const last = second.at(-1);
  if (last && Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) < 0.08) return;
  second.push(point);
  if (second.length > MAX_SECOND) second = second.filter((_, i) => i % 2 === 0);
};

const handleMessage = (msg) => {
  if (msg?.type === 'hello') {
    setSnapshot(msg.state ?? null);
    mapPayload = msg.map ?? EMPTY_MAP;
    publish('state', getState());
    publish('map', getMap());
  } else if (msg?.type === 'action_result') {
    const ok = msg.ok === true;
    settle(msg.id, ok ? 200 : 422, { ok, result: msg.result, error: msg.error });
  } else if (msg?.type === 'event' && msg.data != null) {
    const { event, data } = msg;
    if (event === 'state') {
      setSnapshot(data);
      publish('state', getState());
    } else if (event === 'map') {
      mapPayload = data;
      publish('map', getMap());
    } else if (event === 'pose') {
      mapPayload = { ...mapPayload, pose: data.robot, trail: data.trail };
      trackSecondPass(data.trail);
      publish('pose', { ...data, second });
    } else if (event === 'orders' || event === 'history') {
      if (snapshot) snapshot = { ...snapshot, [event]: data };
      publish(event, data);
    }
  }
};

const connect = (ws) => {
  failPending();
  agent?.close(4000, 'replaced');
  agent = ws;

  let alive = true;
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, PING_MS);

  ws.on('pong', () => (alive = true));
  ws.on('message', (raw) => {
    if (ws !== agent) return;
    alive = true;
    try {
      handleMessage(JSON.parse(raw));
    } catch (error) {
      console.error('Conga: mensaje inválido del agente:', error.message);
    }
  });
  ws.on('error', (error) => console.error('Conga: error en el WebSocket:', error.message));
  ws.on('close', () => {
    clearInterval(heartbeat);
    if (ws !== agent) return;
    agent = null;
    failPending();
    publish('state', getState());
  });
  publish('state', getState());
};

// Sin CONGA_AGENT_TOKEN no entra nadie.
const authorized = (header) => {
  const token = process.env.CONGA_AGENT_TOKEN;
  if (!token) return false;
  const hash = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(header ?? ''), hash(`Bearer ${token}`));
};

export const attachCongaAgent = (server) => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (req.url.split('?')[0] !== AGENT_PATH) return socket.destroy();
    if (!authorized(req.headers.authorization)) {
      return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    }
    wss.handleUpgrade(req, socket, head, connect);
  });
};
