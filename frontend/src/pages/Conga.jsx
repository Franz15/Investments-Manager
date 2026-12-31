import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Edit,
  History,
  Home,
  Map as MapIcon,
  MapPin,
  Maximize,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SquareDashed,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import api from '../services/api';
import { openCongaStream } from '../services/congaStream';
import { MapCanvas } from '../utils/congaMap';
import { numberFormat } from '../utils/format';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from '../contexts/TranslationContext';
import ToggleChip from '../components/ToggleChip';

// Avisos del robot: falta la mopa o el depósito de agua, o están mal puestos
const NO_MOP_FAULTS = [521, 522, 529, 564, 566];
const CONSUMABLES = ['main_brush', 'side_brush', 'filter', 'dishcloth'];
const FAN = ['Off', 'Eco', 'Normal', 'Turbo'];
const WATER = ['Off', 'Bajo', 'Medio', 'Alto'];
const WATER_BY_VAL = { 0: 'Off', 10: 'Off', 11: 'Bajo', 12: 'Medio', 13: 'Alto' };
// De lunes a domingo; en el robot el bit 0 es el domingo
const DAYS = [
  ['lun', 2],
  ['mar', 4],
  ['mie', 8],
  ['jue', 16],
  ['vie', 32],
  ['sab', 64],
  ['dom', 1],
];
const TABS = [
  ['map', MapIcon],
  ['orders', Calendar],
  ['consumables', Wrench],
  ['history', History],
];
const LABEL = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';
const MUTED = 'text-sm text-gray-500 dark:text-gray-400';

const formatArea = (m2) => `${numberFormat({ maximumFractionDigits: 1 }).format(m2 ?? 0)} m²`;
const toTime = (min = 0) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// Horario del robot → formato que espera la acción save_order
const toPlan = (order, defaultName) => ({
  orderid: order.orderid,
  name: order.order_name || defaultName,
  time: toTime(order.day_time),
  days: DAYS.filter(([, bit]) => order.weekday & bit).map(([key]) => key),
  enable: Boolean(order.enable),
  rooms: (order.roomPer || []).map((r) => ({
    room: r.room_id,
    fan: FAN[r.windpower] || 'Normal',
    water: WATER_BY_VAL[r.waterlevel] || 'Off',
    mop: 'Off',
    twice: Boolean(r.twiceclean),
  })),
});

// Mismo control que las pestañas de Finanzas
const TRACK = 'flex items-center gap-0.5 bg-gray-100 dark:bg-gray-800 rounded p-1';
const segment = (active) =>
  `flex flex-1 justify-center items-center gap-1.5 px-2 py-2 sm:py-1.5 rounded text-sm font-medium transition-all ${
    active
      ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm'
      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
  }`;

const Levels = ({ label, options, labels, value, onChange }) => {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label}>
      <p className={LABEL}>{label}</p>
      <div className={TRACK}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={`${segment(value === option)} !flex-auto !px-1.5`}
          >
            {t(`${labels}.${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
};

const Alert = ({ children }) => (
  <div
    role="alert"
    className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-300"
  >
    {children}
  </div>
);

const Empty = ({ children }) => (
  <div className="card text-center py-12 text-gray-500 dark:text-gray-400">{children}</div>
);

const OrderModal = ({ order, rooms, prefs, saving, onClose, onSave }) => {
  const { t, language } = useTranslation();
  const first = order.rooms?.[0];
  const [form, setForm] = useState({
    name: order.name ?? t('conga.orders.defaultName'),
    time: order.time ?? '10:00',
    days: order.days ?? ['lun', 'mar', 'mie', 'jue', 'vie'],
    rooms: order.rooms?.map((r) => r.room) ?? rooms.map((r) => r.id),
    fan: first?.fan ?? prefs.fan ?? 'Normal',
    water: first?.water ?? prefs.water ?? 'Off',
    twice: first?.twice ?? false,
  });
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const flip = (key, item) =>
    set(key, form[key].includes(item) ? form[key].filter((x) => x !== item) : [...form[key], item]);
  // El 1-1-2024 fue lunes
  const dayName = (i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(language === 'cat' ? 'ca-ES' : 'es-ES', {
      weekday: 'long',
    });

  const submit = (e) => {
    e.preventDefault();
    onSave({
      ...(order.orderid && { orderid: order.orderid }),
      name: form.name.trim() || t('conga.orders.defaultName'),
      time: form.time,
      days: form.days,
      enable: order.enable ?? true,
      rooms: form.rooms.map((room) => ({
        room,
        fan: form.fan,
        water: form.water,
        mop: 'Off',
        twice: form.twice,
      })),
    });
  };

  const title = t(order.orderid ? 'conga.orders.edit' : 'conga.orders.new');
  return createPortal(
    <div className="modal-overlay p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="modal-content w-full">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">{title}</h2>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_8rem] gap-4">
            <div>
              <label htmlFor="order-name" className={LABEL}>
                {t('conga.orders.name')}
              </label>
              <input
                id="order-name"
                className="input-field"
                maxLength={24}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="order-time" className={LABEL}>
                {t('conga.orders.time')}
              </label>
              <input
                id="order-time"
                type="time"
                required
                className="input-field"
                value={form.time}
                onChange={(e) => set('time', e.target.value)}
              />
            </div>
          </div>

          <div role="group" aria-label={t('conga.orders.days')}>
            <p className={LABEL}>{t('conga.orders.days')}</p>
            <div className={TRACK}>
              {DAYS.map(([key], i) => (
                <button
                  key={key}
                  type="button"
                  aria-label={dayName(i)}
                  aria-pressed={form.days.includes(key)}
                  onClick={() => flip('days', key)}
                  className={segment(form.days.includes(key))}
                >
                  {t('conga.days')[i]}
                </button>
              ))}
            </div>
          </div>

          {rooms.length > 0 && (
            <div role="group" aria-label={t('conga.rooms')}>
              <p className={LABEL}>{t('conga.rooms')}</p>
              <div className="flex flex-wrap gap-2">
                {rooms.map((r) => (
                  <ToggleChip
                    key={r.id}
                    label={r.name}
                    checked={form.rooms.includes(r.id)}
                    onChange={() => flip('rooms', r.id)}
                  />
                ))}
              </div>
            </div>
          )}

          <Levels
            label={t('conga.fan')}
            options={FAN}
            labels="conga.fanLevels"
            value={form.fan}
            onChange={(v) => set('fan', v)}
          />
          <Levels
            label={t('conga.water')}
            options={WATER}
            labels="conga.waterLevels"
            value={form.water}
            onChange={(v) => set('water', v)}
          />
          <ToggleChip
            label={t('conga.twice')}
            checked={form.twice}
            onChange={(v) => set('twice', v)}
          />

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" data-modal-close className="btn-secondary" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={saving || !form.days.length || (rooms.length > 0 && !form.rooms.length)}
            >
              {t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

const Conga = () => {
  const { t, language } = useTranslation();
  const { isDark } = useTheme();
  const canvasRef = useRef(null);
  const mapRef = useRef(null);
  const [snap, setSnap] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [linked, setLinked] = useState(true);
  const [tab, setTab] = useState('map');
  const [selected, setSelected] = useState([]);
  const [zoneTool, setZoneTool] = useState(false);
  const [zone, setZone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { text, error }
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    const map = new MapCanvas(canvasRef.current, {
      onSelectionChange: (ids) => setSelected([...ids]),
      onZoneDraftChange: setZone,
    });
    mapRef.current = map;
    const close = openCongaStream((event, data) => {
      if (event === 'state') setSnap(data);
      else if (event === 'map') {
        map.setMap(data.map, data.pose, data.trail);
        setMapData(data);
        setSelected([...map.selectedRooms]);
      } else if (event === 'pose') map.setPose(data.robot, data.trail);
      else setSnap((s) => ({ ...s, [event]: data })); // orders | history
    }, setLinked);
    return () => {
      close();
      map.destroy();
    };
  }, []);

  const st = snap?.state ?? {};
  const prefs = snap?.prefs ?? {};
  const running = st.state === 'cleaning' || st.state === 'mapping';

  // El add-on manda los avisos en castellano; en catalán se traducen por su código
  const faultKey = `conga.faults.${st.fault}`;
  const warning = t(faultKey) === faultKey ? st.warning : t(faultKey);
  const inProgress = running || st.state === 'paused';
  // El robot no dice por dónde ha fregado: se deduce de los ajustes y de si avisa de que falta la mopa.
  // shortcut: un horario con otra agua se pinta con el ajuste general, hasta que el add-on lo mande.
  const mopping =
    Boolean(prefs.water) && prefs.water !== 'Off' && !NO_MOP_FAULTS.includes(st.fault);
  const cleaningKind = !mopping ? 'vacuum' : prefs.fan === 'Off' ? 'mop' : 'both';

  useEffect(() => {
    mapRef.current.setPose(undefined, undefined, running);
  }, [running]);
  useEffect(() => {
    mapRef.current.setMopping(mopping);
  }, [mopping]);
  useEffect(() => {
    if (!inProgress) mapRef.current.setActiveZone(null);
  }, [inProgress]);

  // El tema se aplica al <html> en otro efecto: esperar un frame
  useEffect(() => {
    const frame = requestAnimationFrame(() => mapRef.current.refresh());
    return () => cancelAnimationFrame(frame);
  }, [isDark]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback(
    async (action, payload = {}, done = null) => {
      setBusy(true);
      try {
        await api.post('/conga/action', { action, payload });
        setNotice(done && { text: t(done) });
        return true;
      } catch (err) {
        const reason = { 503: 'offline', 504: 'timeout' }[err.response?.status] ?? 'error';
        setNotice({ text: t(`conga.notices.${reason}`), error: true });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [t]
  );

  const rooms = mapData?.map?.rooms?.filter((r) => r.named !== false) ?? [];
  const offline = !linked
    ? 'server'
    : snap && !snap.relay_online
      ? 'relay'
      : snap && !st.online
        ? 'robot'
        : null;
  const ready = Boolean(snap) && !offline;
  const locked = ready ? '' : 'opacity-60';

  const setTool = (on) => {
    setZoneTool(on);
    setZone(null);
    // Zona y habitaciones se excluyen
    mapRef.current.clearSelection();
    setSelected([]);
    mapRef.current.setTool(on ? 'zone' : null);
  };

  // Al arrancar se quita la selección, que taparía lo ya limpio
  const launch = async (action, payload, target = null) => {
    if (!(await send(action, payload, 'conga.notices.sent'))) return;
    setTool(false);
    mapRef.current.setActiveZone(target);
  };
  const main = running
    ? { label: t('conga.actions.pause'), icon: Pause, run: () => send('pause') }
    : st.state === 'paused'
      ? { label: t('conga.actions.resume'), icon: Play, run: () => send('resume') }
      : zoneTool
        ? {
            label: t('conga.actions.zone'),
            icon: Play,
            run: () => launch('clean_zone', { points: zone }, zone),
            disabled: !zone,
          }
        : selected.length
          ? {
              label:
                selected.length === 1
                  ? t('conga.actions.one')
                  : t('conga.actions.many', { count: selected.length }),
              icon: Play,
              run: () => launch('clean_rooms', { room_ids: selected }),
            }
          : {
              label: t('conga.actions.all'),
              icon: Play,
              run: () => launch('start'),
            };
  const MainIcon = main.icon;

  const formatDate = (ts, options) =>
    new Date((ts || 0) * 1000).toLocaleString(language === 'cat' ? 'ca-ES' : 'es-ES', options);
  const last = snap?.history?.[0];
  const status = offline
    ? t(`conga.offline.${offline}`)
    : st.state === 'cleaning' && st.current_room_name
      ? t('conga.states.cleaningRoom', { room: st.current_room_name })
      : t(`conga.states.${st.state || 'unknown'}`);
  const summary = [
    [t('conga.status'), status],
    [
      t('conga.battery'),
      offline || st.battery == null ? '-' : `${st.battery}%`,
      st.charging && !offline && t('conga.charging'),
    ],
    inProgress
      ? [t('conga.current'), formatArea(st.area), `${st.clean_time ?? 0} min`]
      : [
          t('conga.last'),
          last ? formatArea(last.area_m2) : t('conga.none'),
          last &&
            `${last.duration_min ?? 0} min · ${formatDate(last.ts, { day: 'numeric', month: 'short' })}`,
        ],
  ];

  const orderDays = (order) => {
    const on = DAYS.map(([, bit]) => Boolean(order.weekday & bit));
    if (on.every(Boolean)) return t('conga.orders.daily');
    if (on.every((active, i) => active === i < 5)) return t('conga.orders.weekdays');
    return (
      t('conga.days')
        .filter((_, i) => on[i])
        .join(' ') || t('conga.orders.once')
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
        {t('conga.title')}
      </h1>

      {!offline && st.warning && <Alert>{warning}</Alert>}
      {!offline && st.pending_map && (
        <div
          role="status"
          className="card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <p className="font-medium">{t('conga.newMap.title')}</p>
          <div className="flex flex-shrink-0 gap-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              disabled={busy}
              onClick={() => {
                if (window.confirm(t('conga.newMap.discardConfirm'))) {
                  send('save_map', { save: false }, 'conga.notices.sent');
                }
              }}
            >
              {t('conga.newMap.discard')}
            </button>
            <button
              type="button"
              className="btn-primary flex-1"
              disabled={busy}
              onClick={() => send('save_map', { save: true }, 'conga.notices.sent')}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      )}

      <dl className="card grid grid-cols-[2fr_1fr] sm:grid-cols-3 gap-4 tabular-nums">
        {summary.map(([label, value, detail], i) => (
          <div key={label} className={i === 2 ? 'hidden sm:block' : undefined}>
            <dt className="text-sm text-gray-600 dark:text-gray-400 mb-1">{label}</dt>
            <dd
              aria-live={i === 0 ? 'polite' : undefined}
              className="text-lg sm:text-2xl font-semibold text-gray-900 dark:text-gray-100"
            >
              {value}
              {detail && <span className={`${MUTED} font-normal ml-2`}>{detail}</span>}
              {i === 0 && inProgress && !offline && (
                <span className={`${MUTED} font-normal block sm:hidden`}>
                  {formatArea(st.area)} · {st.clean_time ?? 0} min
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className={`${TRACK} w-full sm:w-auto`}>
          {TABS.map(([key, Icon]) => (
            <button
              key={key}
              type="button"
              aria-label={t(`conga.tabs.${key}`)}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className={`${segment(tab === key)} sm:px-3`}
            >
              <Icon
                className="h-3.5 w-3.5"
                style={tab === key ? { color: 'var(--user-color-600)' } : undefined}
              />
              <span className={tab === key ? 'inline' : 'hidden sm:inline'}>
                {t(`conga.tabs.${key}`)}
              </span>
            </button>
          ))}
        </div>
        {tab === 'orders' && (
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            disabled={!ready || !st.map_head_id}
            title={st.map_head_id ? undefined : t('conga.map.noActive')}
            onClick={() => setEditing({})}
          >
            <Plus className="h-4 w-4" />
            {t('conga.orders.new')}
          </button>
        )}
      </div>

      {/* El mapa sigue montado en las otras pestañas para no perder zoom ni selección */}
      <div className={tab === 'map' ? 'grid lg:grid-cols-3 gap-6 items-start' : 'hidden'}>
        <div className="card !p-0 relative overflow-hidden lg:col-span-2">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={t('conga.map.label')}
            className="block w-full h-[32vh] lg:h-[calc(100vh-19rem)] lg:min-h-[420px]"
            style={{ touchAction: 'none' }}
          />
          {!mapData?.map && (
            <p
              className={`absolute inset-0 flex items-center justify-center p-6 text-center pointer-events-none ${MUTED}`}
            >
              {t(mapData?.map_empty ? 'conga.map.empty' : 'conga.map.waiting')}
            </p>
          )}
          {mapData?.map && (
            <div className="absolute top-3 right-3 flex gap-2">
              {!inProgress && (
                <button
                  type="button"
                  aria-pressed={zoneTool}
                  disabled={!st.map_head_id}
                  title={st.map_head_id ? undefined : t('conga.map.noActive')}
                  className="btn-secondary disabled:opacity-50"
                  onClick={() => setTool(!zoneTool)}
                >
                  {zoneTool ? <X className="h-4 w-4" /> : <SquareDashed className="h-4 w-4" />}
                  {t(zoneTool ? 'conga.map.zoneCancel' : 'conga.map.zone')}
                </button>
              )}
              <button
                type="button"
                aria-label={t('conga.map.fit')}
                title={t('conga.map.fit')}
                className="btn-secondary !px-2.5"
                onClick={() => mapRef.current.fit()}
              >
                <Maximize className="h-4 w-4" />
              </button>
            </div>
          )}
          {inProgress && ready && (
            <p className="absolute bottom-3 left-3 pointer-events-none">
              <span className="tag !text-sm !px-3 !py-1 gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ background: mopping ? 'var(--tc-info)' : 'var(--user-color-600)' }}
                />
                {t(`conga.kinds.${cleaningKind}`)}
              </span>
            </p>
          )}
          {zoneTool && !zone && (
            <p className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
              <span className="tag !text-sm !px-3 !py-1">{t('conga.map.zoneHint')}</span>
            </p>
          )}
        </div>

        <fieldset disabled={!ready} className={`card flex flex-col gap-5 min-w-0 ${locked}`}>
          {/* En móvil el botón va antes: las habitaciones ya se tocan en el mapa */}
          {rooms.length > 0 && !zoneTool && !inProgress && (
            <div role="group" aria-label={t('conga.rooms')} className="order-1 lg:order-none">
              <p className={LABEL}>{t('conga.rooms')}</p>
              <div className="flex flex-wrap gap-2">
                {rooms.map((r) => (
                  <ToggleChip
                    key={r.id}
                    label={r.name}
                    checked={selected.includes(r.id)}
                    onChange={() => mapRef.current.toggleRoom(r.id)}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              className="btn-primary w-full !py-2.5"
              disabled={busy || main.disabled}
              onClick={main.run}
            >
              <MainIcon className="h-4 w-4" />
              {main.label}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-secondary disabled:opacity-50"
                disabled={st.state === 'docked' || st.state === 'returning'}
                onClick={() => send('home', {}, 'conga.notices.sent')}
              >
                <Home className="h-4 w-4" />
                {t('conga.actions.home')}
              </button>
              <button
                type="button"
                className="btn-secondary disabled:opacity-50"
                onClick={() => send('locate', {}, 'conga.notices.sent')}
              >
                <MapPin className="h-4 w-4" />
                {t('conga.actions.locate')}
              </button>
            </div>
          </div>

          <div className="order-2 lg:order-none space-y-5">
            <Levels
              label={t('conga.fan')}
              options={FAN}
              labels="conga.fanLevels"
              value={prefs.fan}
              onChange={(level) => send('set_fan', { level })}
            />
            <Levels
              label={t('conga.water')}
              options={WATER}
              labels="conga.waterLevels"
              value={prefs.water}
              onChange={(level) => send('set_water', { level })}
            />
            <ToggleChip
              label={t('conga.twice')}
              checked={Boolean(prefs.twice)}
              onChange={(on) => send('set_twice', { on })}
            />
          </div>
        </fieldset>
      </div>

      {tab === 'orders' &&
        (snap?.orders?.length ? (
          <fieldset disabled={!ready} className={`card !py-1 min-w-0 ${locked}`}>
            <ul className="divide-y divide-gray-200 dark:divide-gray-700">
              {snap.orders.map((order) => {
                const plan = toPlan(order, t('conga.orders.defaultName'));
                return (
                  <li key={order.orderid} className="flex items-center gap-3 sm:gap-5 py-3">
                    <input
                      type="checkbox"
                      aria-label={t('conga.orders.enable', { name: plan.name })}
                      className="h-5 w-5 flex-shrink-0"
                      checked={plan.enable}
                      onChange={(e) =>
                        send('save_order', { order: { ...plan, enable: e.target.checked } })
                      }
                    />
                    <span
                      className={`text-lg font-semibold tabular-nums ${plan.enable ? '' : 'opacity-50'}`}
                    >
                      {plan.time}
                    </span>
                    <div className={`flex-1 min-w-0 ${plan.enable ? '' : 'opacity-50'}`}>
                      <p className="font-medium truncate">{plan.name}</p>
                      <p className={MUTED}>
                        {orderDays(order)} ·{' '}
                        {(order.roomPer || [])
                          .map((r) => r.room_name || `#${r.room_id}`)
                          .join(', ') || t('conga.orders.wholeHouse')}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0">
                      <button
                        type="button"
                        aria-label={t('common.edit')}
                        title={t('common.edit')}
                        className="btn-icon"
                        onClick={() => setEditing(plan)}
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('common.delete')}
                        title={t('common.delete')}
                        className="btn-icon btn-icon-danger"
                        onClick={() => {
                          if (window.confirm(t('conga.orders.deleteConfirm'))) {
                            send(
                              'delete_order',
                              { orderid: order.orderid },
                              'conga.notices.deleted'
                            );
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ) : (
          <Empty>{t('conga.orders.empty')}</Empty>
        ))}

      {tab === 'consumables' &&
        (st.consumables_pct ? (
          <fieldset
            disabled={!ready}
            className={`grid sm:grid-cols-2 xl:grid-cols-4 gap-6 min-w-0 ${locked}`}
          >
            {CONSUMABLES.filter((key) => st.consumables_pct[key]).map((key) => {
              const { pct, used_h: used, life_h: total } = st.consumables_pct[key];
              const name = t(`conga.consumables.${key}`);
              const low = pct <= 15;
              return (
                <div key={key} className="card">
                  <div className="flex items-baseline justify-between gap-3 mb-2">
                    <h2 className="text-base font-semibold">{name}</h2>
                    <span
                      className={`text-lg font-semibold tabular-nums ${low ? 'text-red-600 dark:text-red-400' : ''}`}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={name}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2"
                  >
                    <div
                      className="h-2 rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        background: low ? 'var(--tc-danger)' : 'var(--user-color-600)',
                      }}
                    />
                  </div>
                  <p className={MUTED}>
                    {t('conga.consumables.left', {
                      left: Math.max(0, Math.round(total - used)),
                    })}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary w-full mt-4"
                    onClick={() => {
                      if (window.confirm(t('conga.consumables.resetConfirm', { name }))) {
                        send('reset_consumable', { which: key }, 'conga.notices.sent');
                      }
                    }}
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t('conga.consumables.reset')}
                  </button>
                </div>
              );
            })}
          </fieldset>
        ) : (
          <Empty>{t('conga.consumables.empty')}</Empty>
        ))}

      {tab === 'history' &&
        (snap?.history?.length ? (
          <div className="card !py-1">
            <ul className="divide-y divide-gray-200 dark:divide-gray-700 tabular-nums">
              {snap.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-3">
                  <span>{formatDate(h.ts, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  <span className="text-right">
                    <span className="font-semibold">{formatArea(h.area_m2)}</span>
                    <span className={`${MUTED} ml-3`}>{h.duration_min ?? 0} min</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty>{t('conga.history.empty')}</Empty>
        ))}

      {editing && (
        <OrderModal
          order={editing}
          rooms={rooms}
          prefs={prefs}
          saving={busy}
          onClose={() => setEditing(null)}
          onSave={async (order) => {
            if (await send('save_order', { order }, 'conga.notices.saved')) setEditing(null);
          }}
        />
      )}

      {notice &&
        createPortal(
          <p
            role="status"
            className={`card !py-3 fixed left-4 right-4 bottom-24 sm:left-auto lg:bottom-6 lg:right-6 z-[10000] text-sm shadow-lg ${
              notice.error ? 'text-red-600 dark:text-red-400' : ''
            }`}
          >
            {notice.text}
          </p>,
          document.body
        )}
    </div>
  );
};

export default Conga;
