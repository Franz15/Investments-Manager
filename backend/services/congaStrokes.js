// Por dónde ha pasado la Conga y cómo: cada trazo guarda su nivel de agua y su pasada, así que
// cambiar los ajustes no repinta lo ya limpio. Las limpiezas seguidas se conservan juntas.
// shortcut: en memoria; si el servidor se reinicia a mitad, lo anterior se recupera con el ajuste actual.
const KEEP_MS = 4 * 60 * 60 * 1000;
const MAX_POINTS = 2500;
const MIN_STEP = 0.08; // metros
const LAG = 15; // puntos que el mapa puede tardar en confirmar
const WALL = 255;
// Avisos del robot: falta la mopa o el depósito de agua, o están mal puestos
const NO_MOP_FAULTS = [521, 522, 529, 564, 566];

const isCleaned = (v) => v >= 60 && v !== WALL; // el firmware marca lo limpio como habitación + 50

/** Nivel de agua con el que friega ahora, o null si solo aspira. */
export const waterInUse = (snapshot) => {
  const water = snapshot?.prefs?.water;
  return water && water !== 'Off' && !NO_MOP_FAULTS.includes(snapshot.state?.fault) ? water : null;
};

export const createStrokes = (now = Date.now) => {
  let strokes = []; // { run, water, pass, points: [[x, y, confirmado]] }
  let run = 0;
  let mapId = null;
  let touched = 0;
  let marked = false; // el robot marca en el mapa lo que va limpiando
  let firstPassSeen = true;
  let secondPass = false;

  // Al terminar puede no llegar el mapa que confirma los últimos puntos
  const closeLast = () => {
    const points = strokes.at(-1)?.points ?? [];
    const pending = points.length - 1 - points.findLastIndex((point) => point[2]);
    if (pending === points.length || pending > LAG) return;
    for (const point of points.slice(points.length - pending)) point[2] = 1;
  };

  const update = (before, next) => {
    const { state, repeat_clean: repeat, map_head_id: map } = next?.state ?? {};
    const active = state === 'cleaning' || state === 'paused';
    if (before === 'cleaning' && !active) closeLast();
    if (state === 'cleaning' && !['cleaning', 'paused', 'returning'].includes(before)) {
      if (now() - touched > KEEP_MS) strokes = [];
      run += 1;
      marked = false;
      // El robot puede arrancar con el aviso de la limpieza anterior: no vale hasta ver una primera
      firstPassSeen = before === undefined;
    }
    if (map && map !== mapId) {
      if (mapId) strokes = [];
      mapId = map;
    }
    if (active && repeat !== 1) firstPassSeen = true;
    secondPass = active && repeat === 1 && firstPassSeen;
  };

  const add = (snapshot, trail) => {
    const point = trail?.at(-1);
    if (snapshot?.state?.state !== 'cleaning' || !point) return;
    const water = waterInUse(snapshot);
    const pass = secondPass ? 2 : 1;
    const flag = marked ? 0 : 1;
    const last = strokes.at(-1);
    const end = last?.run === run ? last.points.at(-1) : null;
    if (end && Math.abs(point[0] - end[0]) + Math.abs(point[1] - end[1]) < MIN_STEP) return;
    if (end && last.water === water && last.pass === pass) last.points.push([...point, flag]);
    else {
      // Sin trazos de esta limpieza, el recorrido que traiga el robot ya es suyo
      const start = end ? [end] : trail.slice(0, -1).map((p) => [...p, flag]);
      strokes.push({ run, water, pass, points: [...start, [...point, flag]] });
    }
    touched = now();
    while (strokes.reduce((total, stroke) => total + stroke.points.length, 0) > MAX_POINTS) {
      for (const stroke of strokes) {
        const { length } = stroke.points;
        stroke.points = stroke.points.filter((_, i) => i % 2 === 0 || i === length - 1);
      }
      if (strokes.length > MAX_POINTS / 4) strokes.shift();
    }
  };

  // Separa lo limpiado de los desplazamientos con las casillas que marca el robot. Mientras no
  // marque ninguna (o en un mapa sin habitaciones) vale todo el recorrido.
  const confirm = (map) => {
    if (!map?.rooms?.length || !map.cells_b64 || !strokes.some((stroke) => stroke.run === run))
      return;
    const grid = Buffer.from(map.cells_b64, 'base64');
    if (!grid.some(isCleaned)) return;
    const [left, top, width] = map.bbox;
    const { min_x: minX, min_y: minY, res } = map.world;
    const cleanedAt = ([x, y]) => {
      const cx = Math.floor((x - minX) / res) - left;
      const cy = Math.floor((y - minY) / res) - top;
      for (let j = cy - 1; j <= cy + 1; j++) {
        for (let i = cx - 1; i <= cx + 1; i++) {
          if (i >= 0 && i < width && isCleaned(grid[j * width + i] ?? 0)) return true;
        }
      }
      return false;
    };
    for (const stroke of strokes.filter((s) => s.run === run)) {
      stroke.points = stroke.points.map(([x, y, ok]) => [
        x,
        y,
        (marked && ok) || cleanedAt([x, y]) ? 1 : 0,
      ]);
    }
    marked = true;
  };

  return {
    update,
    add,
    confirm,
    isSecondPass: () => secondPass,
    list: () => (now() - touched > KEEP_MS ? [] : strokes),
  };
};
