import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Edit,
  Home,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanLine,
  SquareDashed,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';
import { openCongaStream } from '../services/congaStream';
import { MapCanvas } from '../utils/congaMap';
import { numberFormat } from '../utils/format';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from '../contexts/TranslationContext';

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
const RECENT = 5;
const LABEL = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';
const MUTED = 'text-sm text-gray-500 dark:text-gray-400';
const LINES = 'divide-y divide-gray-200 dark:divide-[#2a2e33]';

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

/** Ajuste en una línea: nombre a la izquierda, valor a la derecha. */
const Setting = ({ label, options, labels, value, onChange }) => {
  const { t } = useTranslation();
  return (
    <label className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-sm">{label}</span>
      <span className="relative">
        {/* 16px en móvil: por debajo, iOS amplía la página al abrirlo */}
        <select
          value={value ?? options[0]}
          onChange={(e) => onChange(e.target.value)}
          className="appearance-none bg-transparent pr-6 text-right text-base sm:text-sm font-medium cursor-pointer disabled:cursor-default"
        >
          {options.map((option) => (
            <option key={option} value={option} className="bg-white dark:bg-[#191c1f]">
              {t(`${labels}.${option}`)}
            </option>
          ))}
        </select>
        <ChevronDown className="absolute right-0 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none text-gray-500 dark:text-gray-400" />
      </span>
    </label>
  );
};

const Check = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
    <span className="text-sm">{label}</span>
    <input
      type="checkbox"
      className="h-4 w-4"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  </label>
);

const RoomChecks = ({ rooms, selected, onToggle, className = '' }) => {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('conga.rooms')}
      className={`grid grid-cols-2 gap-x-6 ${className}`}
    >
      {rooms.map((r) => (
        <label key={r.id} className="flex items-center gap-2.5 py-1.5 min-w-0 cursor-pointer">
          <input
            type="checkbox"
            className="h-4 w-4 flex-shrink-0"
            checked={selected.includes(r.id)}
            onChange={() => onToggle(r.id)}
          />
          <span className="text-sm truncate">{r.name}</span>
        </label>
      ))}
    </div>
  );
};

const List = ({ title, action, empty, children }) => (
  <section className="p-5 min-w-0">
    <div className="flex items-center justify-between h-8 mb-1">
      <h2 className="text-base font-semibold">{title}</h2>
      {action}
    </div>
    {children?.length ? <ul className={LINES}>{children}</ul> : <p className={MUTED}>{empty}</p>}
  </section>
);

const OrderModal = ({ order, rooms, prefs, saving, onClose, onSave }) => {
  const { t, language } = useTranslation();
  const first = order.rooms?.[0];
  const known = (id) => !rooms.length || rooms.some((r) => r.id === id);
  const [form, setForm] = useState({
    name: order.name ?? t('conga.orders.defaultName'),
    time: order.time ?? '10:00',
    days: order.days ?? ['lun', 'mar', 'mie', 'jue', 'vie'],
    rooms: order.rooms?.map((r) => r.room).filter(known) ?? rooms.map((r) => r.id),
    fan: first?.fan ?? prefs.fan ?? 'Normal',
    water: first?.water ?? prefs.water ?? 'Off',
    twice: first?.twice ?? false,
    changed: {}, // succión, agua o pasadas tocadas aquí
  });
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setMode = (key, value) =>
    setForm((f) => ({ ...f, [key]: value, changed: { ...f.changed, [key]: value } }));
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
      // Cada habitación conserva sus ajustes salvo los que se cambien aquí
      rooms: form.rooms.map((room) => ({
        fan: form.fan,
        water: form.water,
        mop: 'Off',
        twice: form.twice,
        ...order.rooms?.find((r) => r.room === room),
        ...form.changed,
        room,
      })),
    });
  };

  const title = t(order.orderid ? 'conga.orders.edit' : 'conga.orders.new');
  return createPortal(
    <div className="modal-overlay p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="modal-content w-full !max-w-md"
      >
        <h2 className="text-xl font-semibold mb-4">{title}</h2>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_8rem] gap-4">
            <div>
              <label htmlFor="order-name" className={LABEL}>
                {t('conga.orders.name')}
              </label>
              <input
                id="order-name"
                className="input-field !text-base sm:!text-sm"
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
                className="input-field !text-base sm:!text-sm"
                value={form.time}
                onChange={(e) => set('time', e.target.value)}
              />
            </div>
          </div>

          <div role="group" aria-label={t('conga.orders.days')}>
            <p className={LABEL}>{t('conga.orders.days')}</p>
            <div className="grid grid-cols-7 rounded-md border border-[color:var(--tc-border)] divide-x divide-[color:var(--tc-border)] overflow-hidden">
              {DAYS.map(([key], i) => (
                <button
                  key={key}
                  type="button"
                  aria-label={dayName(i)}
                  aria-pressed={form.days.includes(key)}
                  onClick={() => flip('days', key)}
                  className={`py-2 text-sm font-medium ${
                    form.days.includes(key)
                      ? 'bg-[color:rgba(var(--user-color-600-rgb),0.2)]'
                      : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {t('conga.days')[i]}
                </button>
              ))}
            </div>
          </div>

          {rooms.length > 0 && (
            <div>
              <p className={LABEL}>{t('conga.rooms')}</p>
              <RoomChecks
                rooms={rooms}
                selected={form.rooms}
                onToggle={(id) => flip('rooms', id)}
              />
            </div>
          )}

          <div className={LINES}>
            <Setting
              label={t('conga.fan')}
              options={FAN}
              labels="conga.fanLevels"
              value={form.fan}
              onChange={(v) => setMode('fan', v)}
            />
            <Setting
              label={t('conga.water')}
              options={WATER}
              labels="conga.waterLevels"
              value={form.water}
              onChange={(v) => setMode('water', v)}
            />
            <Check
              label={t('conga.twice')}
              checked={form.twice}
              onChange={(v) => setMode('twice', v)}
            />
          </div>

          <div className="flex justify-end gap-3">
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
  const [selected, setSelected] = useState([]);
  const [zoneTool, setZoneTool] = useState(false);
  const [zone, setZone] = useState(null);
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { text, error }
  const [editing, setEditing] = useState(null);
  const [allHistory, setAllHistory] = useState(false);

  useEffect(() => {
    const map = new MapCanvas(canvasRef.current, {
      onSelectionChange: setSelected,
      onZoneChange: setZone,
      onMove: setMoved,
    });
    mapRef.current = map;
    const close = openCongaStream((event, data) => {
      if (event === 'state') setSnap(data);
      else if (event === 'map') {
        map.setMap(data.map, data.pose, data.trail, data.strokes);
        setMapData(data);
        setSelected(map.selectedRooms);
      } else if (event === 'pose') map.setPose(data.robot, data.trail, data.strokes);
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
  const inProgress = running || st.state === 'paused';
  const returning = st.state === 'returning';
  const free = !inProgress && !returning; // se puede elegir qué limpiar
  // El add-on manda los avisos en castellano; en catalán se traducen por su código
  const faultKey = `conga.faults.${st.fault}`;
  const warning = t(faultKey) === faultKey ? st.warning : t(faultKey);
  // Lo decide el servidor: ajuste de agua y si el robot avisa de que falta la mopa
  const water = snap?.water_in_use ?? null;
  const cleaningKind = !water ? 'vacuum' : prefs.fan === 'Off' ? 'mop' : 'both';

  useEffect(() => {
    mapRef.current.setMode({ cleaning: running, water });
  }, [running, water]);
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

  const send = async (action, payload = {}, done = 'sent') => {
    setBusy(true);
    try {
      await api.post('/conga/action', { action, payload });
      setNotice({ text: t(`conga.notices.${done}`) });
      return true;
    } catch (err) {
      const reason = { 503: 'offline', 504: 'timeout' }[err.response?.status] ?? 'error';
      setNotice({ text: t(`conga.notices.${reason}`), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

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
    if (!(await send(action, payload))) return;
    setTool(false);
    mapRef.current.setActiveZone(target);
  };

  const rooms = mapData?.map?.rooms?.filter((r) => r.named !== false) ?? [];
  const offline = !linked
    ? 'server'
    : snap && !snap.relay_online
      ? 'relay'
      : snap && !st.online
        ? 'robot'
        : null;
  const ready = Boolean(snap) && !offline;
  const locked = ready ? '' : 'opacity-50';

  const main = running
    ? { label: t('conga.actions.pause'), icon: Pause, run: () => send('pause') }
    : st.state === 'paused'
      ? { label: t('conga.actions.resume'), icon: Play, run: () => send('resume') }
      : returning
        ? { label: t('conga.actions.stop'), icon: Pause, run: () => send('cancel_home') }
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
                    ? t('conga.actions.one', {
                        name: rooms.find((r) => r.id === selected[0])?.name,
                      })
                    : t('conga.actions.many', { count: selected.length }),
                icon: Play,
                run: () => launch('clean_rooms', { room_ids: selected }),
              }
            : { label: t('conga.actions.all'), icon: Play, run: () => launch('start') };
  const MainIcon = main.icon;

  // Si arranca por su cuenta (horario, botón del robot) o se corta, la herramienta de zona sobra
  const canPick = ready && free;
  useEffect(() => {
    if (!canPick && zoneTool) setTool(false);
  }, [canPick, zoneTool]);

  const status = offline
    ? t(`conga.offline.${offline}`)
    : st.state === 'cleaning'
      ? `${t(`conga.cleaning.${cleaningKind}`)}${st.current_room_name ? ` · ${st.current_room_name}` : ''}`
      : t(`conga.states.${st.state || 'unknown'}`);
  const details = offline
    ? []
    : [
        inProgress && snap.second_pass && t('conga.secondPass'),
        inProgress && `${formatArea(st.area)} en ${st.clean_time ?? 0} min`,
        st.battery != null &&
          `${st.battery} %${st.charging && st.battery < 100 ? ` ${t('conga.charging')}` : ''}`,
      ].filter(Boolean);

  const formatDate = (ts, options) =>
    new Date((ts || 0) * 1000).toLocaleString(language === 'cat' ? 'ca-ES' : 'es-ES', options);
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
  const orderRooms = (order) => {
    const names = (order.roomPer || []).map((r) => r.room_name || `#${r.room_id}`);
    return !names.length || (rooms.length > 1 && names.length === rooms.length)
      ? t('conga.orders.wholeHouse')
      : names.join(', ');
  };
  const history = snap?.history ?? [];
  // Las limpiezas anteriores a la 0.3.0 del add-on no traen detalles
  const historyDetails = (h) => {
    const water = (h.water ?? []).filter((level) => level !== 'Off');
    const names = (levels, labels) =>
      levels.map((level) => t(`${labels}.${level}`).toLowerCase()).join(' / ');
    return [
      h.rooms?.length > 1 && h.rooms.length === rooms.length
        ? t('conga.orders.wholeHouse')
        : h.rooms?.join(', '),
      h.fan?.length > 0 && `${t('conga.fan')} ${names(h.fan, 'conga.fanLevels')}`,
      water.length > 0 && `${t('conga.water')} ${names(water, 'conga.waterLevels')}`,
      h.passes === 2 && t('conga.twice'),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
        {t('conga.title')}
      </h1>

      {/* En móvil las habitaciones se tocan en el plano; su lista queda para lectores de pantalla. */}
      {/* En móvil: estado, plano y mandos. En escritorio, el plano ocupa la izquierda entera. */}
      <div className="card !p-0 overflow-hidden grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
        <div className="p-5 pb-4 lg:col-start-2 lg:border-l border-[color:var(--tc-border)]">
          <p
            aria-live="polite"
            className={`text-xl font-semibold leading-tight ${
              offline ? 'text-amber-600 dark:text-amber-400' : ''
            }`}
          >
            {status}
          </p>
          {details.length > 0 && (
            <p className={`${MUTED} mt-1 tabular-nums`}>{details.join(' · ')}</p>
          )}
          {!offline && st.warning && (
            <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
              {warning}
            </p>
          )}
          {/* Fuera de la base el robot ignora la respuesta */}
          {!offline && free && st.pending_map && (
            <div className="mt-3 pt-3 border-t border-[color:var(--tc-border)] flex flex-wrap items-center justify-between gap-2 text-sm">
              {t('conga.newMap')}
              <span className="flex gap-4 font-medium">
                <button
                  type="button"
                  disabled={busy}
                  className="text-gray-500 dark:text-gray-400 hover:underline"
                  onClick={() => {
                    if (window.confirm(t('conga.discardMap'))) send('save_map', { save: false });
                  }}
                >
                  {t('conga.discard')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="text-user-accent hover:underline"
                  onClick={() => send('save_map', { save: true }, 'saved')}
                >
                  {t('common.save')}
                </button>
              </span>
            </div>
          )}
        </div>

        <div className="relative border-y lg:border-0 border-[color:var(--tc-border)] lg:col-start-1 lg:row-start-1 lg:row-span-2">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={t('conga.map.label')}
            className="block w-full h-[clamp(14rem,40vh,22rem)] lg:h-[62vh] lg:min-h-[30rem]"
            // Sin zona ni zoom, el dedo sigue pudiendo bajar la página
            style={{ touchAction: zoneTool || moved ? 'none' : 'pan-y' }}
          />
          {!mapData?.map?.cells_b64 && (
            <p
              className={`absolute inset-0 flex items-center justify-center pointer-events-none ${MUTED}`}
            >
              {t(mapData?.map_empty ? 'conga.map.empty' : 'conga.map.waiting')}
            </p>
          )}
          <div className="absolute bottom-2 inset-x-3 flex items-center justify-between gap-3">
            <span className="flex gap-1">
              {canPick && st.map_head_id && (
                <button
                  type="button"
                  aria-pressed={zoneTool}
                  className="btn-ghost !px-2 !bg-[color:var(--tc-surface)]"
                  onClick={() => setTool(!zoneTool)}
                >
                  {zoneTool ? <X className="h-4 w-4" /> : <SquareDashed className="h-4 w-4" />}
                  {t(zoneTool ? 'conga.map.zoneCancel' : 'conga.map.zone')}
                </button>
              )}
              {canPick && !zoneTool && !st.pending_map && (
                <button
                  type="button"
                  disabled={busy}
                  className="btn-ghost !px-2 !bg-[color:var(--tc-surface)]"
                  onClick={() => {
                    if (window.confirm(t('conga.map.createConfirm'))) launch('start_new_map');
                  }}
                >
                  <ScanLine className="h-4 w-4" />
                  {t('conga.map.create')}
                </button>
              )}
            </span>
            {zoneTool && !zone && !moved && (
              <span className={`${MUTED} pointer-events-none`}>{t('conga.map.zoneHint')}</span>
            )}
            {mapData?.map?.cells_b64 && (
              <span className="flex items-center rounded-md bg-[color:var(--tc-surface)]">
                {moved && (
                  <button
                    type="button"
                    className="btn-ghost !px-2"
                    onClick={() => mapRef.current.fit()}
                  >
                    {t('conga.map.fit')}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t('conga.map.zoomOut')}
                  title={t('conga.map.zoomOut')}
                  className="btn-icon !p-2.5 sm:!p-2"
                  disabled={!moved}
                  onClick={() => mapRef.current.zoomBy(1 / 1.4)}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={t('conga.map.zoomIn')}
                  title={t('conga.map.zoomIn')}
                  className="btn-icon !p-2.5 sm:!p-2"
                  onClick={() => mapRef.current.zoomBy(1.4)}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </span>
            )}
          </div>
        </div>

        <fieldset
          disabled={!ready}
          className={`px-5 pb-3 pt-4 lg:pt-0 min-w-0 lg:col-start-2 lg:border-l border-[color:var(--tc-border)] ${locked}`}
        >
          <button
            type="button"
            className="btn-primary w-full !py-3 !text-base"
            disabled={busy || main.disabled}
            onClick={main.run}
          >
            <MainIcon className="h-4 w-4" />
            <span className="truncate">{main.label}</span>
          </button>
          <div className="flex justify-between -mx-2 mt-1 mb-2">
            <button
              type="button"
              className="btn-ghost !px-2 disabled:opacity-40"
              disabled={st.state === 'docked' || returning}
              onClick={() => send('home')}
            >
              <Home className="h-4 w-4" />
              {t('conga.actions.home')}
            </button>
            <button
              type="button"
              className="btn-ghost !px-2 disabled:opacity-40"
              onClick={() => send('locate')}
            >
              <MapPin className="h-4 w-4" />
              {t('conga.actions.locate')}
            </button>
          </div>

          <div className={`${LINES} border-t border-[color:var(--tc-border)]`}>
            <Setting
              label={t('conga.fan')}
              options={FAN}
              labels="conga.fanLevels"
              value={prefs.fan}
              onChange={(level) => send('set_fan', { level })}
            />
            <Setting
              label={t('conga.water')}
              options={WATER}
              labels="conga.waterLevels"
              value={prefs.water}
              onChange={(level) => send('set_water', { level })}
            />
            <Check
              label={t('conga.twice')}
              checked={Boolean(prefs.twice)}
              onChange={(on) => send('set_twice', { on })}
            />
          </div>

          {rooms.length > 0 && !zoneTool && free && (
            <RoomChecks
              rooms={rooms}
              selected={selected}
              onToggle={(id) => mapRef.current.toggleRoom(id)}
              className="sr-only lg:not-sr-only lg:!grid lg:!pt-2 lg:!mt-2 border-t border-[color:var(--tc-border)]"
            />
          )}
        </fieldset>
      </div>

      <div className="card !p-0 grid lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[color:var(--tc-border)] tabular-nums">
        <List
          title={t('conga.orders.title')}
          empty={t('conga.orders.empty')}
          action={
            ready &&
            st.map_head_id && (
              <button
                type="button"
                className="btn-icon -mr-2"
                aria-label={t('conga.orders.new')}
                title={t('conga.orders.new')}
                onClick={() => setEditing({})}
              >
                <Plus className="h-4 w-4" />
              </button>
            )
          }
        >
          {snap?.orders?.map((order) => {
            const plan = toPlan(order, t('conga.orders.defaultName'));
            return (
              <li key={order.orderid} className="flex items-center gap-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label={t('conga.orders.enable', { name: plan.name })}
                  className="h-4 w-4 flex-shrink-0"
                  disabled={!ready}
                  checked={plan.enable}
                  onChange={(e) =>
                    send('save_order', { order: { ...plan, enable: e.target.checked } }, 'saved')
                  }
                />
                <div className={`flex-1 min-w-0 ${plan.enable ? '' : 'opacity-50'}`}>
                  <p className="text-sm truncate">
                    <span className="font-semibold">{plan.time}</span> {plan.name}
                  </p>
                  <p className={`${MUTED} truncate`}>
                    {orderDays(order)}, {orderRooms(order)}
                  </p>
                </div>
                <div className="flex gap-1 sm:gap-0 -mr-2">
                  <button
                    type="button"
                    aria-label={t('common.edit')}
                    title={t('common.edit')}
                    className="btn-icon !p-2.5 sm:!p-2"
                    disabled={!ready}
                    onClick={() => setEditing(plan)}
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('common.delete')}
                    title={t('common.delete')}
                    className="btn-icon btn-icon-danger !p-2.5 sm:!p-2"
                    disabled={!ready}
                    onClick={() => {
                      if (window.confirm(t('conga.orders.deleteConfirm'))) {
                        send('delete_order', { orderid: order.orderid }, 'deleted');
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </List>

        <List title={t('conga.consumables.title')} empty={t('conga.consumables.empty')}>
          {CONSUMABLES.filter((key) => st.consumables_pct?.[key]).map((key) => {
            const { pct, used_h: used, life_h: total } = st.consumables_pct[key];
            const name = t(`conga.consumables.${key}`);
            return (
              <li key={key} className="flex items-center gap-3 py-1 text-sm">
                <span className="flex-1 truncate">{name}</span>
                <span className={pct <= 15 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                  {Math.max(0, Math.round(total - used))} h
                </span>
                <button
                  type="button"
                  aria-label={`${t('conga.consumables.reset')}: ${name}`}
                  title={t('conga.consumables.reset')}
                  className="btn-icon -mr-2"
                  disabled={!ready}
                  onClick={() => {
                    if (window.confirm(t('conga.consumables.resetConfirm', { name }))) {
                      send('reset_consumable', { which: key });
                    }
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </List>

        <List
          title={t('conga.history.title')}
          empty={t('conga.history.empty')}
          action={
            history.length > RECENT &&
            !allHistory && (
              <button
                type="button"
                className="btn-ghost !px-2 -mr-2"
                onClick={() => setAllHistory(true)}
              >
                {t('conga.history.all')}
              </button>
            )
          }
        >
          {(allHistory ? history : history.slice(0, RECENT)).map((h) => (
            <li key={h.id} className="grid grid-cols-[1fr_auto_4rem] gap-3 py-2.5 text-sm">
              <span className="truncate">
                {formatDate(h.ts, {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span>{formatArea(h.area_m2)}</span>
              <span className="text-right text-gray-500 dark:text-gray-400">
                {h.duration_min ?? 0} min
              </span>
              {historyDetails(h) && (
                <span className={`${MUTED} col-span-3 -mt-2`}>{historyDetails(h)}</span>
              )}
            </li>
          ))}
        </List>
      </div>

      {editing && (
        <OrderModal
          order={editing}
          rooms={rooms}
          prefs={prefs}
          saving={busy}
          onClose={() => setEditing(null)}
          onSave={async (order) => {
            if (await send('save_order', { order }, 'saved')) setEditing(null);
          }}
        />
      )}

      {notice &&
        createPortal(
          <p
            role="status"
            className={`card !py-2.5 !px-4 fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 z-[10000] text-sm shadow-lg ${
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
