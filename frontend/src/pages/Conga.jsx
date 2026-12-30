import { useCallback, useEffect, useRef, useState } from 'react';
import { BatteryMedium, Home, Maximize, MapPin, SquareDashed } from 'lucide-react';
import api from '../services/api';
import { openCongaStream } from '../services/congaStream';
import { MapCanvas } from '../utils/congaMap';
import { useTheme } from '../contexts/ThemeContext';
import ToggleChip from '../components/ToggleChip';

// shortcut: textos solo en castellano (como el add-on); pasar a translations/ si alguien la usa en catalán.
const STATE_LABELS = {
  docked: 'En la base',
  cleaning: 'Limpiando',
  mapping: 'Mapeando',
  paused: 'En pausa',
  returning: 'Volviendo a la base',
  idle: 'En espera',
  error: 'Requiere atención',
  unknown: 'Conectando...',
};
const CONSUMABLES = {
  main_brush: 'Cepillo central',
  side_brush: 'Cepillo lateral',
  filter: 'Filtro HEPA',
  dishcloth: 'Mopa',
};
const FAN = ['Off', 'Eco', 'Normal', 'Turbo'];
const WATER = ['Off', 'Bajo', 'Medio', 'Alto'];
const WATER_BY_VAL = { 0: 'Off', 10: 'Off', 11: 'Bajo', 12: 'Medio', 13: 'Alto' };
// Bit 0 = domingo; se muestran de lunes a domingo
const DAYS = [
  ['lun', 'L', 2],
  ['mar', 'M', 4],
  ['mie', 'X', 8],
  ['jue', 'J', 16],
  ['vie', 'V', 32],
  ['sab', 'S', 64],
  ['dom', 'D', 1],
];
const TABS = [
  ['map', 'Mapa'],
  ['orders', 'Horarios'],
  ['consumables', 'Consumibles'],
  ['history', 'Historial'],
];
const dateFmt = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

const toTime = (min = 0) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const daysOf = (mask = 0) => DAYS.filter(([, , bit]) => mask & bit).map(([key]) => key);

// Horario del robot → formato que espera la acción save_order
const toPlan = (order) => ({
  orderid: order.orderid,
  name: order.order_name || 'Horario',
  time: toTime(order.day_time),
  days: daysOf(order.weekday),
  enable: Boolean(order.enable),
  rooms: (order.roomPer || []).map((r) => ({
    room: r.room_id,
    fan: FAN[r.windpower] || 'Normal',
    water: WATER_BY_VAL[r.waterlevel] || 'Off',
    mop: 'Off',
    twice: Boolean(r.twiceclean),
  })),
});

const Segmented = ({ label, options, value, onChange }) => (
  <div>
    <p className="text-sm mb-1.5" style={{ color: 'var(--tc-text-2)' }}>
      {label}
    </p>
    <div className="grid grid-cols-4 gap-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={value === option ? 'btn-primary !px-1' : 'btn-secondary !px-1'}
        >
          {option}
        </button>
      ))}
    </div>
  </div>
);

const Empty = ({ children }) => (
  <p className="card text-sm" style={{ color: 'var(--tc-text-2)' }}>
    {children}
  </p>
);

const OrderDialog = ({ order, rooms, prefs, onClose, onSave }) => {
  const first = order.rooms?.[0];
  const [form, setForm] = useState({
    name: order.name ?? 'Limpieza',
    time: order.time ?? '10:00',
    days: order.days ?? ['lun', 'mar', 'mie', 'jue', 'vie'],
    rooms: order.rooms?.map((r) => r.room) ?? [],
    fan: first?.fan ?? prefs.fan ?? 'Normal',
    water: first?.water ?? prefs.water ?? 'Off',
    twice: first?.twice ?? false,
  });
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const flip = (key, item) =>
    set(key, form[key].includes(item) ? form[key].filter((x) => x !== item) : [...form[key], item]);

  const submit = (e) => {
    e.preventDefault();
    const ids = form.rooms.length ? form.rooms : rooms.map((r) => r.id);
    onSave({
      ...(order.orderid && { orderid: order.orderid }),
      name: form.name.trim() || 'Limpieza',
      time: form.time,
      days: form.days,
      enable: order.enable ?? true,
      rooms: ids.map((room) => ({
        room,
        fan: form.fan,
        water: form.water,
        mop: 'Off',
        twice: form.twice,
      })),
    });
  };

  return (
    <div className="modal-overlay p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Horario"
        className="modal-content max-w-sm w-full max-h-full overflow-y-auto space-y-3"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h2 className="text-base font-semibold">
          {order.orderid ? 'Editar horario' : 'Nuevo horario'}
        </h2>
        <input
          aria-label="Nombre"
          className="input-field !text-base"
          maxLength={24}
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
        />
        <input
          aria-label="Hora"
          type="time"
          required
          className="input-field !text-base"
          value={form.time}
          onChange={(e) => set('time', e.target.value)}
        />
        <div className="grid grid-cols-7 gap-1">
          {DAYS.map(([key, short]) => (
            <button
              key={key}
              type="button"
              aria-label={key}
              aria-pressed={form.days.includes(key)}
              onClick={() => flip('days', key)}
              className={`${form.days.includes(key) ? 'btn-primary' : 'btn-secondary'} !px-0`}
            >
              {short}
            </button>
          ))}
        </div>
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
        <p className="text-xs" style={{ color: 'var(--tc-text-3)' }}>
          Sin ninguna marcada, limpia toda la casa.
        </p>
        <Segmented label="Succión" options={FAN} value={form.fan} onChange={(v) => set('fan', v)} />
        <Segmented
          label="Agua"
          options={WATER}
          value={form.water}
          onChange={(v) => set('water', v)}
        />
        <ToggleChip label="Dos pasadas" checked={form.twice} onChange={(v) => set('twice', v)} />
        <div className="flex gap-2 justify-end">
          <button type="button" data-modal-close className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={!form.days.length}>
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
};

const Conga = () => {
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
  const [notice, setNotice] = useState('');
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

  useEffect(() => {
    mapRef.current.setPose(undefined, undefined, running);
  }, [running]);

  // El tema se aplica al <html> en otro efecto: esperar un frame
  useEffect(() => {
    const frame = requestAnimationFrame(() => mapRef.current.refresh());
    return () => cancelAnimationFrame(frame);
  }, [isDark]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback(async (action, payload = {}, done = '') => {
    setBusy(true);
    try {
      await api.post('/conga/action', { action, payload });
      setNotice(done);
      return true;
    } catch (err) {
      const data = err.response?.data;
      setNotice(data?.error || data?.result?.error || 'No se pudo enviar la orden');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const rooms = mapData?.map?.rooms?.filter((r) => r.named !== false) ?? [];
  const ready = linked && snap?.relay_online && st.online;

  const setTool = (on) => {
    setZoneTool(on);
    setZone(null);
    mapRef.current.setTool(on ? 'zone' : null);
  };

  const main = running
    ? { label: 'Pausar', run: () => send('pause') }
    : st.state === 'paused'
      ? { label: 'Reanudar', run: () => send('resume') }
      : zoneTool
        ? {
            label: 'Limpiar zona',
            disabled: !zone,
            run: async () => {
              if (await send('clean_zone', { points: zone }, 'Limpiando zona')) setTool(false);
            },
          }
        : selected.length
          ? {
              label: `Limpiar ${selected.length} ${selected.length === 1 ? 'habitación' : 'habitaciones'}`,
              run: () => send('clean_rooms', { room_ids: selected }, 'Orden enviada'),
            }
          : { label: 'Limpiar todo', run: () => send('start', {}, 'Orden enviada') };

  const status = !linked
    ? 'Sin conexión con el servidor'
    : !snap
      ? 'Conectando...'
      : !snap.relay_online
        ? 'La Raspberry no está conectada'
        : !st.online
          ? 'Conga desconectada'
          : STATE_LABELS[st.state] || st.state;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Conga</h1>
          <p className="text-sm" role="status" style={{ color: 'var(--tc-text-2)' }}>
            {status}
            {ready && st.current_room_name && running && ` · ${st.current_room_name}`}
            {ready && (running || st.state === 'paused') && st.area != null && ` · ${st.area} m²`}
            {ready &&
              (running || st.state === 'paused') &&
              st.clean_time != null &&
              ` · ${st.clean_time} min`}
          </p>
        </div>
        {st.battery != null && (
          <span className="flex items-center gap-1 text-sm tabular-nums">
            <BatteryMedium size={18} aria-hidden="true" />
            {st.battery}%{st.charging ? ' cargando' : ''}
          </span>
        )}
      </div>

      {st.warning && (
        <p role="alert" className="card text-sm text-red-600 dark:text-red-400">
          {st.warning}
        </p>
      )}

      <div role="tablist" className="grid grid-cols-4 gap-1">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`${tab === key ? 'btn-primary' : 'btn-secondary'} !px-1`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* El mapa sigue montado en las otras pestañas para no perder zoom ni selección */}
      <div className={tab === 'map' ? 'space-y-4' : 'hidden'}>
        <div className="card !p-0 relative overflow-hidden">
          <canvas
            ref={canvasRef}
            aria-label="Mapa de la casa. Las habitaciones también se eligen en los botones de abajo."
            className="block w-full h-[52vh] lg:h-[62vh]"
            style={{ touchAction: 'none' }}
          />
          {!mapData?.map && (
            <p
              className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm pointer-events-none"
              style={{ color: 'var(--tc-text-2)' }}
            >
              {mapData?.map_empty ? 'La Conga no tiene ningún mapa guardado.' : 'Esperando mapa...'}
            </p>
          )}
          <div className="absolute top-2 right-2 flex flex-col gap-2">
            <button
              type="button"
              aria-label="Centrar mapa"
              className="btn-secondary !p-2"
              onClick={() => mapRef.current.fit()}
            >
              <Maximize size={18} />
            </button>
            <button
              type="button"
              aria-label="Marcar zona"
              aria-pressed={zoneTool}
              className={`${zoneTool ? 'btn-primary' : 'btn-secondary'} !p-2`}
              onClick={() => setTool(!zoneTool)}
            >
              <SquareDashed size={18} />
            </button>
          </div>
        </div>

        {zoneTool && (
          <p className="text-sm" style={{ color: 'var(--tc-text-2)' }}>
            Arrastra un rectángulo sobre el mapa.
          </p>
        )}

        {rooms.length > 0 && (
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
        )}

        <fieldset disabled={!ready || busy} className="space-y-4 disabled:opacity-60">
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary flex-1 !py-3"
              disabled={main.disabled}
              onClick={main.run}
            >
              {main.label}
            </button>
            <button
              type="button"
              aria-label="Volver a la base"
              className="btn-secondary !px-4"
              onClick={() => send('home', {}, 'Volviendo a la base')}
            >
              <Home size={20} />
            </button>
            <button
              type="button"
              aria-label="Localizar el robot"
              className="btn-secondary !px-4"
              onClick={() => send('locate')}
            >
              <MapPin size={20} />
            </button>
          </div>
          <Segmented
            label="Succión"
            options={FAN}
            value={prefs.fan}
            onChange={(level) => send('set_fan', { level })}
          />
          <Segmented
            label="Agua"
            options={WATER}
            value={prefs.water}
            onChange={(level) => send('set_water', { level })}
          />
          <ToggleChip
            label="Dos pasadas (x2)"
            checked={Boolean(prefs.twice)}
            onChange={(on) => send('set_twice', { on })}
          />
        </fieldset>
      </div>

      {tab === 'orders' && (
        <fieldset disabled={!ready || busy} className="space-y-3 disabled:opacity-60">
          {!snap?.orders?.length && <Empty>No hay horarios guardados.</Empty>}
          {snap?.orders?.map((order) => (
            <div key={order.orderid} className="card space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold tabular-nums">
                    {toTime(order.day_time)} · {order.order_name || 'Horario'}
                  </p>
                  <p className="text-sm" style={{ color: 'var(--tc-text-2)' }}>
                    {DAYS.filter(([, , bit]) => order.weekday & bit)
                      .map(([, short]) => short)
                      .join(' ') || 'Una vez'}
                    {' · '}
                    {(order.roomPer || []).map((r) => r.room_name || `#${r.room_id}`).join(', ') ||
                      'Toda la casa'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  aria-label={`Activar ${order.order_name || 'horario'}`}
                  className="h-5 w-5"
                  checked={Boolean(order.enable)}
                  onChange={(e) =>
                    send('save_order', {
                      order: { ...toPlan(order), enable: e.target.checked },
                    })
                  }
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditing(toPlan(order))}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="btn-secondary text-red-600 dark:text-red-400"
                  onClick={() => {
                    if (window.confirm('¿Borrar este horario de la Conga?')) {
                      send('delete_order', { orderid: order.orderid }, 'Horario borrado');
                    }
                  }}
                >
                  Borrar
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="btn-primary w-full" onClick={() => setEditing({})}>
            Nuevo horario
          </button>
        </fieldset>
      )}

      {tab === 'consumables' && (
        <fieldset disabled={!ready || busy} className="space-y-3 disabled:opacity-60">
          {!st.consumables_pct && <Empty>Todavía no hay datos de consumibles.</Empty>}
          {Object.entries(CONSUMABLES).map(([key, label]) => {
            const info = st.consumables_pct?.[key];
            if (!info) return null;
            return (
              <div key={key} className="card space-y-2">
                <div className="flex justify-between gap-3">
                  <span className="font-semibold">{label}</span>
                  <span className="text-sm tabular-nums" style={{ color: 'var(--tc-text-2)' }}>
                    {info.pct}% ({info.used_h}/{info.life_h} h)
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={label}
                  aria-valuenow={info.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 rounded-full overflow-hidden"
                  style={{ background: 'var(--tc-surface-2)' }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: `${info.pct}%`,
                      background: info.pct <= 15 ? '#ef4444' : 'var(--user-color-600)',
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    if (window.confirm(`¿Reiniciar el contador de ${label}?`)) {
                      send('reset_consumable', { which: key }, `${label} reiniciado`);
                    }
                  }}
                >
                  Reiniciar contador
                </button>
              </div>
            );
          })}
        </fieldset>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          {!snap?.history?.length && <Empty>Todavía no hay limpiezas registradas.</Empty>}
          {snap?.history?.map((h) => (
            <div key={h.id} className="card flex justify-between gap-3">
              <span>{dateFmt.format(new Date((h.ts || 0) * 1000))}</span>
              <span className="text-sm tabular-nums" style={{ color: 'var(--tc-text-2)' }}>
                {h.area_m2 ?? 0} m² · {h.duration_min ?? 0} min
              </span>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <OrderDialog
          order={editing}
          rooms={rooms}
          prefs={prefs}
          onClose={() => setEditing(null)}
          onSave={async (order) => {
            if (await send('save_order', { order }, 'Horario guardado')) setEditing(null);
          }}
        />
      )}

      {notice && (
        <p
          role="alert"
          className="card fixed left-4 right-4 bottom-24 lg:left-auto lg:bottom-6 z-[10000] text-sm"
        >
          {notice}
        </p>
      )}
    </div>
  );
};

export default Conga;
