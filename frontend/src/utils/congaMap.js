/**
 * Mapa interactivo de la Conga 6090: rejilla de habitaciones en base64, selección
 * al tocar, pan/zoom, posición y recorrido en vivo, base y rectángulo de zona.
 * Portado de conga6090-ha/conga6090/app/static/map.js.
 */

const ROOM_COLORS = [
  [56, 189, 248],
  [52, 211, 153],
  [251, 191, 36],
  [167, 139, 250],
  [244, 114, 182],
  [96, 165, 250],
  [45, 212, 191],
  [251, 146, 60],
];

const CLEANED_OFFSET = 50;

export class MapCanvas {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;

    this.map = null;
    this.grid = null;
    this.gw = 0;
    this.gh = 0;
    this.offscreen = document.createElement('canvas');
    this.pose = null;
    this.trail = [];
    this.cleaning = false;

    this.selectedRooms = [];
    this.tool = null; // null | "zone"
    this.draftRect = null; // {x0, y0, x1, y1} in cell coords

    // View transform: screen = cell * scale + offset
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this._fitted = false;

    this._pointers = new Map();
    this._drag = null;
    this._pinch = null;
    this._abort = new AbortController();
    this._bindEvents();
    this._resize();
  }

  destroy() {
    this._abort.abort();
    this._observer.disconnect();
  }

  // Repintar tras cambiar de tema
  refresh() {
    this._buildOffscreen();
    this.render();
  }

  toggleRoom(id) {
    const i = this.selectedRooms.indexOf(id);
    if (i >= 0) this.selectedRooms.splice(i, 1);
    else this.selectedRooms.push(id);
    this.refresh();
    this.cb.onSelectionChange?.(this.selectedRooms);
  }

  setMap(mapData, pose, trail) {
    const prevKey = this.map ? `${this.map.name}:${this.gw}x${this.gh}` : '';
    this.map = mapData;
    if (pose !== undefined) this.pose = pose;
    if (trail !== undefined) this.trail = trail || [];

    if (!mapData || !mapData.cells_b64 || !mapData.bbox) {
      this.grid = null;
      this.gw = this.gh = 0;
      this.render();
      return;
    }

    const bin = atob(mapData.cells_b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    this.grid = arr;
    this.gw = mapData.bbox[2];
    this.gh = mapData.bbox[3];

    // Drop selections for rooms that no longer exist.
    const validIds = new Set(this.namedRooms().map((r) => r.id));
    this.selectedRooms = this.selectedRooms.filter((id) => validIds.has(id));

    this._buildOffscreen();
    const newKey = `${mapData.name}:${this.gw}x${this.gh}`;
    if (!this._fitted || newKey !== prevKey) {
      this.fit();
    } else {
      this.render();
    }
  }

  setPose(pose, trail, cleaning) {
    if (pose !== undefined) this.pose = pose;
    if (trail !== undefined) this.trail = trail || [];
    if (cleaning !== undefined) this.cleaning = cleaning;
    this.render();
  }

  setTool(tool) {
    this.tool = tool;
    this.draftRect = null;
    this.render();
  }

  clearSelection() {
    this.selectedRooms = [];
    this.draftRect = null;
    this._buildOffscreen();
    this.render();
  }

  namedRooms() {
    if (!this.map || !Array.isArray(this.map.rooms)) return [];
    return this.map.rooms.filter((r) => r.named !== false);
  }

  worldToCell(mx, my) {
    const w = this.map?.world;
    const b = this.map?.bbox;
    if (!w || !b) return [0, 0];
    return [(mx - w.min_x) / w.res - b[0], (my - w.min_y) / w.res - b[1]];
  }

  cellToWorld(cx, cy) {
    const w = this.map?.world;
    const b = this.map?.bbox;
    if (!w || !b) return [0, 0];
    return [
      Number(((cx + b[0]) * w.res + w.min_x).toFixed(3)),
      Number(((cy + b[1]) * w.res + w.min_y).toFixed(3)),
    ];
  }

  getDraftZoneWorld() {
    if (!this.draftRect) return null;
    const { x0, y0, x1, y1 } = this.draftRect;
    const lx = Math.min(x0, x1),
      rx = Math.max(x0, x1);
    const ty = Math.min(y0, y1),
      by = Math.max(y0, y1);
    if (rx - lx < 4 || by - ty < 4) return null;
    return [
      this.cellToWorld(lx, ty),
      this.cellToWorld(rx, ty),
      this.cellToWorld(rx, by),
      this.cellToWorld(lx, by),
    ];
  }

  fit() {
    if (!this.gw || !this.gh) return;
    const rect = this.canvas.getBoundingClientRect();
    const pad = 28;
    const sx = (rect.width - pad * 2) / this.gw;
    const sy = (rect.height - pad * 2) / this.gh;
    this.scale = Math.max(0.5, Math.min(sx, sy));
    this.ox = (rect.width - this.gw * this.scale) / 2;
    this.oy = (rect.height - this.gh * this.scale) / 2;
    this._fitted = true;
    this.render();
  }

  _buildOffscreen() {
    if (!this.grid || !this.gw || !this.gh) return;
    this.offscreen.width = this.gw;
    this.offscreen.height = this.gh;
    const octx = this.offscreen.getContext('2d');
    const img = octx.createImageData(this.gw, this.gh);
    const d = img.data;
    const dark = document.documentElement.classList.contains('dark');
    const selected = new Set(this.selectedRooms);
    const wallRgb = dark ? [226, 232, 240] : [30, 41, 59];
    const floorRgb = dark ? [71, 85, 105] : [148, 163, 184];

    for (let i = 0; i < this.grid.length; i++) {
      const v = this.grid[i];
      if (v === 0) continue;
      const p = i * 4;
      if (v === 255) {
        d[p] = wallRgb[0];
        d[p + 1] = wallRgb[1];
        d[p + 2] = wallRgb[2];
        d[p + 3] = 235;
        continue;
      }
      // Value 1 = explored floor in unsegmented/temporary maps (distinct from 255 walls).
      if (v === 1) {
        d[p] = floorRgb[0];
        d[p + 1] = floorRgb[1];
        d[p + 2] = floorRgb[2];
        d[p + 3] = dark ? 140 : 110;
        continue;
      }
      // Firmware marks already-cleaned cells as room_id + 50.
      const baseId = v >= 60 ? v - CLEANED_OFFSET : v;
      const rgb = ROOM_COLORS[baseId % ROOM_COLORS.length];
      const isSel = selected.has(baseId);
      const isCleaned = v >= 60;
      const alpha = isSel ? 185 : isCleaned ? 125 : dark ? 82 : 105;
      d[p] = rgb[0];
      d[p + 1] = rgb[1];
      d[p + 2] = rgb[2];
      d[p + 3] = alpha;
    }
    octx.putImageData(img, 0, 0);
  }

  render() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (!this.grid || !this.gw || !this.gh) return;

    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0);

    // Stored virtual walls / no-go / no-mop zones
    for (const z of this.map.stored_zones || []) {
      const pts = z.points || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (pts.length >= 3) ctx.closePath();
      const isNoMop = z.kind === 'nomop' || z.type === 301;
      ctx.fillStyle = isNoMop ? 'rgba(245, 158, 11, 0.22)' : 'rgba(239, 68, 68, 0.22)';
      ctx.strokeStyle = isNoMop ? '#f59e0b' : '#ef4444';
      ctx.lineWidth = 1.6 / this.scale;
      if (pts.length >= 3) ctx.fill();
      ctx.stroke();
    }

    // Cleaning trail
    if (this.trail.length >= 2) {
      ctx.beginPath();
      const [sx, sy] = this.worldToCell(this.trail[0][0], this.trail[0][1]);
      ctx.moveTo(sx, sy);
      for (let i = 1; i < this.trail.length; i++) {
        const [tx, ty] = this.worldToCell(this.trail[i][0], this.trail[i][1]);
        ctx.lineTo(tx, ty);
      }
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.85)';
      ctx.lineWidth = 1.8 / this.scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Draft zone rectangle
    if (this.draftRect) {
      const { x0, y0, x1, y1 } = this.draftRect;
      ctx.fillStyle = 'rgba(6,182,212,0.22)';
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2 / this.scale;
      ctx.setLineDash([5 / this.scale, 4 / this.scale]);
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.setLineDash([]);
    }

    // Charger dock
    if (this.map.charger) {
      const { x, y } = this.map.charger;
      const r = 6 / this.scale;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.strokeStyle = '#06131c';
      ctx.lineWidth = 1.5 / this.scale;
      ctx.stroke();
    }

    // Live robot pose
    if (this.pose && this.pose.x != null) {
      const { x, y, angle } = this.pose;
      const r = 7.5 / this.scale;
      if (this.cleaning) {
        ctx.beginPath();
        ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2.2 / this.scale;
      ctx.stroke();

      if (typeof angle === 'number') {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(angle) * r * 1.1, y + Math.sin(angle) * r * 1.1);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2 / this.scale;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Room labels rendered in crisp screen space
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of this.namedRooms()) {
      const sx = r.center[0] * this.scale + this.ox;
      const sy = r.center[1] * this.scale + this.oy;
      const idx = this.selectedRooms.indexOf(r.id);
      const label = idx >= 0 ? `${idx + 1}. ${r.name}` : r.name;
      const tw = ctx.measureText(label).width;
      const pw = tw + 14;
      const ph = 22;
      ctx.fillStyle = idx >= 0 ? '#06b6d4' : 'rgba(15, 23, 42, 0.78)';
      this._roundRect(ctx, sx - pw / 2, sy - ph / 2, pw, ph, 11);
      ctx.fill();
      ctx.fillStyle = idx >= 0 ? '#06131c' : '#f8fafc';
      ctx.fillText(label, sx, sy + 0.5);
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  _screenToCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return [
      (clientX - rect.left - this.ox) / this.scale,
      (clientY - rect.top - this.oy) / this.scale,
    ];
  }

  _roomAtCell(cx, cy) {
    if (!this.grid) return null;
    const x = Math.round(cx),
      y = Math.round(cy);
    if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) return null;
    const v = this.grid[y * this.gw + x];
    if (v === 0 || v === 1 || v === 255) return null;
    const id = v >= 60 ? v - CLEANED_OFFSET : v;
    return this.namedRooms().find((r) => r.id === id) || null;
  }

  _resize() {
    this._observer = new ResizeObserver(() => {
      if (this._fitted) this.fit();
      else this.render();
    });
    this._observer.observe(this.canvas);
  }

  _bindEvents() {
    const c = this.canvas;
    const { signal } = this._abort;
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.grid) return;
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        const next = Math.max(0.5, Math.min(12, this.scale * factor));
        const ratio = next / this.scale;
        this.ox = mx - (mx - this.ox) * ratio;
        this.oy = my - (my - this.oy) * ratio;
        this.scale = next;
        this.render();
      },
      { passive: false, signal }
    );

    c.addEventListener(
      'pointerdown',
      (e) => {
        c.setPointerCapture(e.pointerId);
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this._pointers.size === 2) {
          const pts = [...this._pointers.values()];
          this._drag = null;
          this._pinch = {
            dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
            scale: this.scale,
            ox: this.ox,
            oy: this.oy,
            cx: (pts[0].x + pts[1].x) / 2,
            cy: (pts[0].y + pts[1].y) / 2,
          };
          return;
        }

        const [cx, cy] = this._screenToCell(e.clientX, e.clientY);
        if (this.tool === 'zone') {
          this.draftRect = { x0: cx, y0: cy, x1: cx, y1: cy };
          this._drag = { mode: 'rect' };
        } else {
          this._drag = {
            mode: 'pan',
            sx: e.clientX,
            sy: e.clientY,
            ox: this.ox,
            oy: this.oy,
            moved: false,
          };
        }
      },
      { signal }
    );

    c.addEventListener(
      'pointermove',
      (e) => {
        if (!this._pointers.has(e.pointerId)) return;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this._pinch && this._pointers.size === 2) {
          const pts = [...this._pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const rect = c.getBoundingClientRect();
          const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
          const my = (pts[0].y + pts[1].y) / 2 - rect.top;
          const next = Math.max(0.5, Math.min(12, this._pinch.scale * (dist / this._pinch.dist)));
          const ratio = next / this._pinch.scale;
          this.ox = mx - (this._pinch.cx - rect.left - this._pinch.ox) * ratio;
          this.oy = my - (this._pinch.cy - rect.top - this._pinch.oy) * ratio;
          this.scale = next;
          this.render();
          return;
        }

        if (!this._drag) return;
        if (this._drag.mode === 'rect' && this.draftRect) {
          const [cx, cy] = this._screenToCell(e.clientX, e.clientY);
          this.draftRect.x1 = cx;
          this.draftRect.y1 = cy;
          this.render();
        } else if (this._drag.mode === 'pan') {
          const dx = e.clientX - this._drag.sx;
          const dy = e.clientY - this._drag.sy;
          if (Math.hypot(dx, dy) > 6) this._drag.moved = true;
          this.ox = this._drag.ox + dx;
          this.oy = this._drag.oy + dy;
          this.render();
        }
      },
      { signal }
    );

    const finish = (e) => {
      this._pointers.delete(e.pointerId);
      if (this._pointers.size < 2) this._pinch = null;
      if (!this._drag) return;
      const drag = this._drag;
      this._drag = null;

      if (drag.mode === 'pan' && !drag.moved) {
        const [cx, cy] = this._screenToCell(e.clientX, e.clientY);
        const room = this._roomAtCell(cx, cy);
        if (room) this.toggleRoom(room.id);
      } else if (drag.mode === 'rect') {
        this.cb.onZoneDraftChange?.(this.getDraftZoneWorld());
      }
    };

    c.addEventListener('pointerup', finish, { signal });
    c.addEventListener('pointercancel', finish, { signal });
  }
}
