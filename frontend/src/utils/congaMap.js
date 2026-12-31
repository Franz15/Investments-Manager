/**
 * Plano interactivo de la Conga 6090: convierte la rejilla del robot en polígonos y
 * gestiona selección al tocar, pan/zoom, recorrido en vivo y rectángulo de zona.
 * La lectura de la rejilla viene de conga6090-ha/conga6090/app/static/map.js.
 */

const WALL = 255;
const MAX_SCALE = 12;
const CLEANED = 50; // el firmware marca lo ya limpio como id de habitación + 50
const ROBOT_WIDTH = 0.33; // metros
const PAD = 24;
const PAD_BOTTOM = 52; // hueco de los botones

const isCleaned = (v) => v >= 60 && v !== WALL;
const roomOf = (v) => (isCleaned(v) ? v - CLEANED : v);

const cssVar = (name, fallback) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const mix = (from, to, amount) => {
  const channel = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return `rgb(${[1, 3, 5]
    .map((i) => Math.round(channel(from, i) * (1 - amount) + channel(to, i) * amount))
    .join(',')})`;
};
const LAR_GOLD = '#c9961a';
// Más agua, azul más profundo. La segunda pasada usa el mismo tono con más intensidad
const WATER = { Bajo: '#7cc8e8', Medio: '#4690ea', Alto: '#3560cf' };
const hueOf = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (range < 30) return null; // casi gris: no se confunde con un color
  const sector =
    max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  return (sector * 60 + 360) % 360;
};

/** Color de lo aspirado: el del perfil o, si se parece al azul de lo fregado, dorado. */
export const vacuumColor = (accent, mop) => {
  const [a, m] = [hueOf(accent), hueOf(mop)];
  if (a === null || m === null) return accent;
  const distance = Math.min(Math.abs(a - m), 360 - Math.abs(a - m));
  return distance < 50 ? LAR_GOLD : accent;
};

const readColors = () => {
  const surface = cssVar('--tc-surface', '#ffffff');
  const text = cssVar('--tc-text-1', '#16181b');
  const accent = cssVar('--user-color-600', '#b58717');
  return {
    surface,
    text,
    accent,
    vacuum: vacuumColor(accent, WATER.Medio),
    wall: mix(surface, text, 0.5),
    // Tres tonos para distinguir habitaciones contiguas sin puerta
    rooms: [0.08, 0.14, 0.2].map((amount) => mix(surface, text, amount)),
    selected: mix(surface, accent, 0.45),
  };
};

/** Douglas-Peucker: con √½ de tolerancia quita los escalones a 45° y respeta puertas de una celda. */
const simplify = (points, tolerance) => {
  const [ax, ay] = points[0];
  const [bx, by] = points.at(-1);
  const length = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const distance = length
      ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
      : Math.hypot(px - ax, py - ay);
    if (distance > far) [far, index] = [distance, i];
  }
  if (far <= tolerance) return [points[0], points.at(-1)];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
};

const areaOf = (loop) =>
  Math.abs(
    loop.reduce((sum, [x, y], i) => {
      const [nx, ny] = loop[(i + 1) % loop.length];
      return sum + (x * ny - nx * y) / 2;
    }, 0)
  );

/** Contornos (en celdas) de la región que cumple `inside`, huecos incluidos. Ignora motas. */
export const traceRegion = (width, height, inside, tolerance = 0.71) => {
  const has = (x, y) => x >= 0 && y >= 0 && x < width && y < height && inside(y * width + x);
  const row = width + 1;
  const next = new Map(); // vértice → vértices siguientes, con la región a la derecha
  const edge = (x0, y0, x1, y1) => {
    const key = y0 * row + x0;
    if (!next.has(key)) next.set(key, []);
    next.get(key).push(y1 * row + x1);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!has(x, y)) continue;
      if (!has(x, y - 1)) edge(x, y, x + 1, y);
      if (!has(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!has(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
      if (!has(x - 1, y)) edge(x, y + 1, x, y);
    }
  }
  const loops = [];
  for (const start of next.keys()) {
    while (next.get(start).length) {
      const loop = [];
      let key = start;
      let step = 0;
      do {
        const [x, y] = [key % row, Math.floor(key / row)];
        loop.push([x, y]);
        // Donde dos partes se tocan solo por la esquina hay dos salidas: girar a la derecha
        // las mantiene separadas
        const exits = next.get(key);
        const right = { 1: row, [row]: -1, [-1]: -row, [-row]: 1 }[step];
        const turn = exits.indexOf(key + right);
        const to = exits.splice(Math.max(0, turn), 1)[0];
        step = to - key;
        key = to;
      } while (key !== start);
      // Un anillo no tiene extremos: se parte en dos por el punto más alejado del primero
      const [sx, sy] = loop[0];
      let half = 0;
      loop.forEach(([x, y], i) => {
        const [hx, hy] = loop[half];
        if (Math.hypot(x - sx, y - sy) > Math.hypot(hx - sx, hy - sy)) half = i;
      });
      const ring = [
        ...simplify(loop.slice(0, half + 1), tolerance).slice(0, -1),
        ...simplify([...loop.slice(half), loop[0]], tolerance).slice(0, -1),
      ];
      // Lo muy fino (una pared en diagonal) se queda sin área al simplificar: se deja tal cual
      const shape = areaOf(ring) < areaOf(loop) / 2 ? loop : ring;
      if (areaOf(shape) >= 3) loops.push(shape);
    }
  }
  return loops;
};

/**
 * Tramos de un trazo que han limpiado: puntos [x, y, confirmado]. Fuera quedan los
 * desplazamientos. En el trazo en curso, `lag` deja pasar los últimos: el mapa que los confirma
 * puede llegar algo después que la posición.
 */
export const cleanedRuns = (points, lag = 0) => {
  const runs = [];
  let lastCleaned = -Infinity;
  let previous = -Infinity;
  points.forEach((point, i) => {
    if (point[2]) lastCleaned = i;
    else if (i < points.length - lag || i - lastCleaned > lag) return;
    if (previous === i - 1) runs.at(-1).push(point);
    else runs.push([point]);
    previous = i;
  });
  return runs;
};

const toPath = (loops) => {
  const path = new Path2D();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
  }
  return path;
};

export class MapCanvas {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.colors = readColors();

    this.map = null;
    this.grid = null;
    this.gw = 0;
    this.gh = 0;
    this.shapes = null; // { house, rooms: Map(id → Path2D), cleaned }
    this.pose = null;
    this.trail = [];
    this.strokes = []; // por dónde ha limpiado y cómo: { water, pass, points }
    this.layer = document.createElement('canvas');
    this.cleaning = false;
    this.water = null; // nivel de agua si friega ahora

    this.selectedRooms = [];
    this.tool = null; // null | "zone"
    this.draftRect = null; // {x0, y0, x1, y1} en celdas
    this.activeZone = null; // zona en limpieza: puntos en metros

    // pantalla = celda * scale + desplazamiento
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.moved = false; // el usuario ha movido o ampliado el plano

    this._pointers = new Map();
    this._drag = null;
    this._pinch = null;
    this._abort = new AbortController();
    this._bindEvents();
    this._observer = new ResizeObserver(() => (this.moved ? this.render() : this.fit()));
    this._observer.observe(canvas);
  }

  destroy() {
    this._abort.abort();
    this._observer.disconnect();
  }

  // Repintar tras cambiar de tema
  refresh() {
    this.colors = readColors();
    this.render();
  }

  setMap(mapData, pose, trail, strokes) {
    const before = this.map?.bbox;
    this.map = mapData;
    this.pose = pose;
    this.trail = trail || [];
    this.strokes = strokes || [];
    if (!mapData?.cells_b64 || !mapData.bbox) {
      this.grid = this.shapes = null;
      this.render();
      return;
    }
    this.grid = Uint8Array.from(atob(mapData.cells_b64), (char) => char.charCodeAt(0));
    [, , this.gw, this.gh] = mapData.bbox;

    const ids = new Set(this.rooms().map((r) => r.id));
    this.selectedRooms = this.selectedRooms.filter((id) => ids.has(id));

    const { grid, gw, gh } = this;
    const present = new Set(grid);
    // El 1 es pared fina, pero en un mapa aún sin habitaciones el robot lo usa para el suelo
    const segmented = this.rooms().length > 0;
    const isWall = (v) => v === WALL || (segmented && v === 1);
    const trace = (inside) => toPath(traceRegion(gw, gh, (i) => inside(grid[i])));
    const regions = new Set([...present].filter((v) => v && !isWall(v)).map(roomOf));
    // Tamaño de cada habitación, para que su nombre no se salga
    const spans = new Map([...regions].map((id) => [id, [gw, 0, gh, 0]]));
    grid.forEach((v, i) => {
      const span = spans.get(roomOf(v));
      if (!span || isWall(v)) return;
      const y = Math.floor(i / gw);
      span[0] = Math.min(span[0], i % gw);
      span[1] = Math.max(span[1], i % gw);
      span[2] = Math.min(span[2], y);
      span[3] = Math.max(span[3], y);
    });
    this.sizes = new Map([...spans].map(([id, [x0, x1, y0, y1]]) => [id, [x1 - x0, y1 - y0]]));
    this.shapes = {
      house: trace((v) => v !== 0),
      rooms: new Map([...regions].map((id) => [id, trace((v) => !isWall(v) && roomOf(v) === id)])),
      cleaned: [...present].some(isCleaned) ? trace(isCleaned) : null,
    };
    if (!this.moved || !before) return this.fit();
    // La caja del mapa crece mientras el robot descubre casa: que no salte lo que se está viendo
    const [dx, dy] = [mapData.bbox[0] - before[0], mapData.bbox[1] - before[1]];
    this.ox += dx * this.scale;
    this.oy += dy * this.scale;
    if (this.draftRect) {
      const { x0, y0, x1, y1 } = this.draftRect;
      this.draftRect = { x0: x0 - dx, y0: y0 - dy, x1: x1 - dx, y1: y1 - dy };
    }
    this.render();
  }

  setPose(pose, trail, strokes) {
    this.pose = pose;
    this.trail = trail || [];
    this.strokes = strokes || [];
    this.render();
  }

  setMode({ cleaning, water }) {
    Object.assign(this, { cleaning, water });
    this.render();
  }

  setActiveZone(points) {
    this.activeZone = points;
    this.render();
  }

  setTool(tool) {
    this.tool = tool;
    this.draftRect = null;
    this.render();
  }

  clearSelection() {
    this.selectedRooms = [];
    this.render();
  }

  toggleRoom(id) {
    this.selectedRooms = this.selectedRooms.includes(id)
      ? this.selectedRooms.filter((room) => room !== id)
      : [...this.selectedRooms, id];
    this.render();
    this.cb.onSelectionChange?.(this.selectedRooms);
  }

  rooms() {
    return this.map?.rooms?.filter((r) => r.named !== false) ?? [];
  }

  worldToCell([mx, my]) {
    const { world: w, bbox: b } = this.map;
    return [(mx - w.min_x) / w.res - b[0], (my - w.min_y) / w.res - b[1]];
  }

  cellToWorld(cx, cy) {
    const { world: w, bbox: b } = this.map;
    return [
      Number(((cx + b[0]) * w.res + w.min_x).toFixed(3)),
      Number(((cy + b[1]) * w.res + w.min_y).toFixed(3)),
    ];
  }

  draftZone() {
    if (!this.draftRect) return null;
    const { x0, y0, x1, y1 } = this.draftRect;
    const [left, right] = [Math.min(x0, x1), Math.max(x0, x1)];
    const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)];
    if (right - left < 4 || bottom - top < 4) return null;
    return [
      this.cellToWorld(left, top),
      this.cellToWorld(right, top),
      this.cellToWorld(right, bottom),
      this.cellToWorld(left, bottom),
    ];
  }

  fit() {
    this._setMoved(false);
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!this.grid || !width) return;
    this.scale = this._fitScale();
    this.ox = (width - this.gw * this.scale) / 2;
    this.oy = PAD + (height - PAD - PAD_BOTTOM - this.gh * this.scale) / 2;
    this.render();
  }

  zoomBy(factor) {
    const { width, height } = this.canvas.getBoundingClientRect();
    this._zoom(this.scale * factor, width / 2, (PAD + height - PAD_BOTTOM) / 2);
  }

  _fitScale() {
    const { width, height } = this.canvas.getBoundingClientRect();
    return Math.min(MAX_SCALE, (width - PAD * 2) / this.gw, (height - PAD - PAD_BOTTOM) / this.gh);
  }

  _setMoved(moved) {
    if (moved === this.moved) return;
    this.moved = moved;
    this.cb.onMove?.(moved);
  }

  render() {
    const { ctx, canvas, colors, scale } = this;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height)
      Object.assign(canvas, { width, height });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!this.shapes) return;

    const px = 1 / scale; // un píxel de pantalla en celdas
    const done = WATER[this.water] ?? colors.vacuum;
    const line = (points, close) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (close) ctx.closePath();
    };

    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(scale, scale);
    ctx.lineJoin = ctx.lineCap = 'round';

    ctx.fillStyle = colors.wall;
    ctx.fill(this.shapes.house, 'evenodd');
    for (const [id, shape] of this.shapes.rooms) {
      ctx.fillStyle = this.selectedRooms.includes(id)
        ? colors.selected
        : colors.rooms[id % colors.rooms.length];
      ctx.fill(shape, 'evenodd');
    }
    if (this.strokes.length) this._paintStrokes(dpr);
    else if (this.shapes.cleaned) {
      // Marcado por el robot sin que se sepa cómo lo limpió
      ctx.fillStyle = `${colors.text}26`;
      ctx.fill(this.shapes.cleaned, 'evenodd');
    }

    // Zonas guardadas en el robot: 301 sin fregar, 201 de limpieza (doble pasada), resto prohibidas
    for (const zone of this.map.stored_zones || []) {
      if (!(zone.points?.length > 1)) continue;
      const color = zone.type === 201 ? colors.accent : zone.type === 301 ? '#f59e0b' : '#ef4444';
      line(zone.points, zone.points.length > 2);
      ctx.fillStyle = `${color}33`;
      if (zone.points.length > 2) ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 * px;
      ctx.stroke();
    }

    if (this.trail.length > 1) {
      line(this.trail.map((point) => this.worldToCell(point)));
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = colors.text;
      ctx.lineWidth = 1.25 * px;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const zone = this.activeZone?.map((point) => this.worldToCell(point));
    const draft = this.draftRect;
    if (zone || draft) {
      line(
        zone ?? [
          [draft.x0, draft.y0],
          [draft.x1, draft.y0],
          [draft.x1, draft.y1],
          [draft.x0, draft.y1],
        ],
        true
      );
      ctx.strokeStyle = zone ? done : colors.accent;
      ctx.lineWidth = 2 * px;
      if (draft) {
        ctx.fillStyle = `${colors.accent}4d`;
        ctx.fill();
      }
      ctx.stroke();
    }

    // Con el robot encima, la base sobra
    const { charger } = this.map;
    const covered =
      this.pose?.x != null &&
      charger &&
      Math.hypot(this.pose.x - charger.x, this.pose.y - charger.y) < 14 * px;
    if (charger && !covered) {
      const { x, y } = charger;
      ctx.beginPath();
      ctx.roundRect(x - 7 * px, y - 7 * px, 14 * px, 14 * px, 3 * px);
      ctx.fillStyle = colors.surface;
      ctx.fill();
      ctx.strokeStyle = colors.text;
      ctx.lineWidth = 1.5 * px;
      ctx.stroke();
    }

    if (this.pose?.x != null) {
      const { x, y, angle } = this.pose;
      ctx.beginPath();
      ctx.arc(x, y, 8 * px, 0, Math.PI * 2);
      ctx.fillStyle = this.cleaning ? done : colors.text;
      ctx.fill();
      ctx.strokeStyle = colors.surface;
      ctx.lineWidth = 2 * px;
      ctx.stroke();
      if (typeof angle === 'number') {
        line([
          [x, y],
          [x + Math.cos(angle) * 5 * px, y + Math.sin(angle) * 5 * px],
        ]);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Nombres directamente sobre el plano, con un halo para que se lean sobre el recorrido
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    for (const room of this.rooms()) {
      ctx.font = "500 13px 'IBM Plex Sans', sans-serif";
      const x = room.center[0] * scale + this.ox;
      const y = room.center[1] * scale + this.oy;
      ctx.strokeStyle = this.selectedRooms.includes(room.id)
        ? colors.selected
        : colors.rooms[room.id % colors.rooms.length];
      ctx.fillStyle = colors.text;
      // Si no cabe: una palabra por línea y, en un pasillo, girado
      const [roomW, roomH] = (this.sizes.get(room.id) ?? [0, 0]).map((cells) => cells * scale - 6);
      const measure = (text) => ctx.measureText(text).width;
      let lines = [room.name];
      let turned = false;
      if (measure(room.name) > roomW) {
        ctx.font = "500 11px 'IBM Plex Sans', sans-serif";
        const words = room.name.split(' ');
        turned = Math.max(...words.map(measure)) > roomW && roomH > roomW;
        if (!turned) lines = words;
      }
      ctx.save();
      ctx.translate(x, y);
      if (turned) ctx.rotate(-Math.PI / 2);
      lines.forEach((text, i) => {
        const top = (i - (lines.length - 1) / 2) * 13;
        ctx.strokeText(text, 0, top);
        ctx.fillText(text, 0, top);
      });
      ctx.restore();
    }
  }

  /**
   * Lo limpio, como trazos del ancho del robot. En una capa aparte para que el último trazo
   * sustituya a lo que pisa en vez de mezclar colores.
   */
  _paintStrokes(dpr) {
    const { ctx, canvas, layer } = this;
    Object.assign(layer, { width: canvas.width, height: canvas.height }); // también la limpia
    const pen = layer.getContext('2d');
    pen.setTransform(dpr * this.scale, 0, 0, dpr * this.scale, dpr * this.ox, dpr * this.oy);
    pen.clip(this.shapes.house, 'evenodd');
    pen.lineJoin = pen.lineCap = 'round';
    pen.lineWidth = ROBOT_WIDTH / this.map.world.res;
    this.strokes.forEach(({ water, pass, points }, i) => {
      const live = this.cleaning && i === this.strokes.length - 1;
      pen.beginPath();
      for (const run of cleanedRuns(points, live ? 15 : 0)) {
        const [first, ...rest] = run.map((point) => this.worldToCell(point));
        pen.moveTo(...first);
        for (const cell of rest.length ? rest : [first]) pen.lineTo(...cell);
      }
      pen.globalCompositeOperation = 'destination-out';
      pen.strokeStyle = '#000';
      pen.stroke();
      pen.globalCompositeOperation = 'source-over';
      pen.strokeStyle = `${WATER[water] ?? this.colors.vacuum}${pass === 2 ? 'a6' : '4d'}`;
      pen.stroke();
    });
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  _toCell(e) {
    const rect = this.canvas.getBoundingClientRect();
    return [
      (e.clientX - rect.left - this.ox) / this.scale,
      (e.clientY - rect.top - this.oy) / this.scale,
    ];
  }

  _roomAt([cx, cy]) {
    const x = Math.floor(cx);
    const y = Math.floor(cy);
    if (!this.grid || x < 0 || y < 0 || x >= this.gw || y >= this.gh) return null;
    const v = this.grid[y * this.gw + x];
    if (v === 0 || v === WALL) return null;
    return this.rooms().find((r) => r.id === roomOf(v)) ?? null;
  }

  // Amplía o reduce dejando fijo el punto de pantalla (x, y); lo más pequeño es el plano entero
  _zoom(next, x, y, from = this) {
    if (next <= this._fitScale()) return this.fit();
    const scale = Math.min(MAX_SCALE, next);
    const ratio = scale / from.scale;
    this.ox = x - ((from.x ?? x) - from.ox) * ratio;
    this.oy = y - ((from.y ?? y) - from.oy) * ratio;
    this.scale = scale;
    this._setMoved(true);
    this.render();
  }

  _pinchState() {
    const rect = this.canvas.getBoundingClientRect();
    const [a, b] = [...this._pointers.values()];
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      x: (a.x + b.x) / 2 - rect.left,
      y: (a.y + b.y) / 2 - rect.top,
    };
  }

  _bindEvents() {
    const c = this.canvas;
    const { signal } = this._abort;

    c.addEventListener(
      'wheel',
      (e) => {
        // Con el plano entero, la rueda hacia abajo sigue bajando la página
        if (!this.grid || (!this.moved && e.deltaY > 0)) return;
        e.preventDefault();
        const rect = c.getBoundingClientRect();
        this._zoom(
          this.scale * (e.deltaY < 0 ? 1.15 : 0.87),
          e.clientX - rect.left,
          e.clientY - rect.top
        );
      },
      { passive: false, signal }
    );

    c.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.grid || this._pointers.size === 2) return; // un tercer dedo no cuenta
        c.setPointerCapture(e.pointerId);
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this._pointers.size === 2) {
          if (this._drag?.zone) {
            this.draftRect = null;
            this.render();
            this.cb.onZoneChange?.(null);
          }
          this._drag = null;
          this._pinch = { ...this._pinchState(), scale: this.scale, ox: this.ox, oy: this.oy };
          return;
        }
        if (this.tool === 'zone') {
          const [x, y] = this._toCell(e);
          this.draftRect = { x0: x, y0: y, x1: x, y1: y };
          this._drag = { zone: true };
        } else {
          this._drag = { x: e.clientX, y: e.clientY, ox: this.ox, oy: this.oy, moved: false };
        }
      },
      { signal }
    );

    c.addEventListener(
      'pointermove',
      (e) => {
        if (!this._pointers.has(e.pointerId)) return;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this._pinch) {
          if (this._pointers.size !== 2) return;
          const now = this._pinchState();
          const next = this._pinch.scale * (now.distance / this._pinch.distance);
          this._zoom(next, now.x, now.y, this._pinch);
          return;
        }
        const drag = this._drag;
        if (!drag) return;
        if (drag.zone) {
          const [x, y] = this._toCell(e);
          Object.assign(this.draftRect, { x1: x, y1: y });
        } else {
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) <= 6) return;
          drag.moved = true;
          this.ox = drag.ox + dx;
          this.oy = drag.oy + dy;
          this._setMoved(true);
        }
        this.render();
      },
      { signal }
    );

    const finish = (e) => {
      if (!this._pointers.delete(e.pointerId)) return;
      if (this._pointers.size < 2) this._pinch = null;
      const drag = this._drag;
      this._drag = null;
      if (!drag) return;
      if (drag.zone) {
        if (!this.draftZone()) this.draftRect = null;
        this.render();
        this.cb.onZoneChange?.(this.draftZone());
      } else if (!drag.moved && e.type === 'pointerup') {
        const room = this._roomAt(this._toCell(e));
        if (room) this.toggleRoom(room.id);
      }
    };
    c.addEventListener('pointerup', finish, { signal });
    c.addEventListener('pointercancel', finish, { signal });
  }
}
