// Roads, paths, buildings, water and place names for the map on the photo page. Made by data/build/ways.py, which also explains the format of a tile.
{
const Q = 1e5, N = 10000, PARTS = 5, KEEP = 24;      // units per degree, units per tile side, parts a tile is drawn in per side, tiles kept in memory
const [WATER, BUILDING, STREAM, RAIL, PATH, TRACK, STREET, ROAD, MAIN, PLACE] = Array(10).keys();
/* From which zoom (px per degree of latitude) each kind is drawn, and how: colour, edge colour, metres wide, least and most px, dashes. */
const FROM = 3000, STYLE = {
  [WATER]: { from: FROM, fill: '#9CC8DC' }, [BUILDING]: { from: 22000, fill: '#A8937B' },
  [STREAM]: { from: 9000, col: '#5E9DBB', m: 3, least: 1, most: 5 }, [RAIL]: { from: 6000, col: '#4A4A48', m: 3, least: 1.5, most: 4, dash: [8, 5] },
  [PATH]: { from: 13000, col: '#A2381F', edge: '#FFFFFFC0', m: 2, least: 1.6, most: 3, dash: [5, 4] }, [TRACK]: { from: 9000, col: '#7A5230', edge: '#FFFFFFC0', m: 3, least: 1.6, most: 4, dash: [10, 4] },
  [STREET]: { from: 9000, col: '#FFFFFF', edge: '#7D7D74', m: 6, least: 1.4, most: 14 }, [ROAD]: { from: FROM, col: '#FFF3B8', edge: '#7D6A3A', m: 9, least: 2, most: 18 }, [MAIN]: { from: FROM, col: '#F6B85A', edge: '#8A5A1C', m: 12, least: 2.8, most: 22 }
};
async function open(buffer) {
  const b = new Uint8Array(await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); let o = 0;
  const n = () => { let v = 0, s = 1, c; do { c = b[o++]; v += (c & 127) * s; s *= 128; } while (c > 127); return v; }, step = () => { const v = n(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  return { b, n, step, more: () => o < b.length, words: k => new TextDecoder().decode(b.subarray(o, o += k)) };
}
class Ways {
  // kx: width of a degree of longitude against latitude, as on the map. Paths are kept in tile units with that already in them, so that one scale serves both ways.
  constructor(load, list, kx, changed) { this.load = load; this.has = new Set(list); this.kx = kx; this.changed = changed; this.tiles = new Map(); }
  async read(key) {
    const [i, j] = key.split('-').map(Number), f = await open(await this.load('w/' + key + '.bin')), names = Array.from({ length: f.n() }, () => f.words(f.n())), parts = new Map(), marks = new Map(), places = []; let x = 0, y = 0;
    while (f.more()) {
      const kind = f.n(), name = names[f.n() - 1] || '', n = f.n(), first = [x + f.step(), y + f.step()]; [x, y] = first;
      if (kind === PLACE) { places.push([name, (y + i * N) / Q, (x + j * N) / Q]); continue; }
      const k = kind * 100 + Math.min(PARTS - 1, Math.max(0, Math.floor(y / N * PARTS))) * PARTS + Math.min(PARTS - 1, Math.max(0, Math.floor(x / N * PARTS))); let p = parts.get(k);
      if (!p) parts.set(k, p = { kind, path: new Path2D(), box: [1e9, 1e9, -1e9, -1e9] }); let best = 0, long = null;
      const at = () => { const X = x * this.kx, c = p.box; if (X < c[0]) c[0] = X; if (y < c[1]) c[1] = y; if (X > c[2]) c[2] = X; if (y > c[3]) c[3] = y; return X; };
      p.path.moveTo(at(), -y);
      for (let q = 1; q < n; q++) { const X = x * this.kx, Y = y; x += f.step(); y += f.step(); const Z = at(); p.path.lineTo(Z, -y); if (name) { const d = Math.hypot(Z - X, y - Y); if (d > best) { best = d; long = [(X + Z) / 2, (Y + y) / 2, Math.atan2(Y - y, Z - X)]; } } }
      if (kind <= BUILDING) p.path.closePath();
      if (long && !(marks.get(name) && marks.get(name).best > best)) marks.set(name, { name, kind, best, at: long });
    }
    return { i, j, parts: [...parts.values()].sort((a, b) => a.kind - b.kind), marks: [...marks.values()].sort((a, b) => b.kind - a.kind || b.best - a.best), places };
  }
  // The tiles in view. Those still missing are asked for, and the map is drawn again when they arrive.
  view({ lat, lon, z }, w, h) {
    if (z < FROM) return []; const dy = h / 2 / z, dx = w / 2 / z / this.kx, out = [];
    for (let i = Math.floor((lat - dy) * 10); i <= Math.floor((lat + dy) * 10); i++) for (let j = Math.floor((lon - dx) * 10); j <= Math.floor((lon + dx) * 10); j++) {
      const k = i + '-' + j; if (!this.has.has(k)) continue; let t = this.tiles.get(k);
      if (t) this.tiles.delete(k); else { t = { ready: null }; this.read(k).then(r => { t.ready = r; this.changed(); }).catch(() => { setTimeout(() => { this.tiles.delete(k); }, 3000); }); }
      this.tiles.set(k, t); if (t.ready) out.push(t.ready);
    }
    for (const k of this.tiles.keys()) { if (this.tiles.size <= KEEP) break; this.tiles.delete(k); }
    return out;
  }
  // g draws in screen px, r is the number of device px in each.
  draw(g, r, tiles, { lat, lon, z }, w, h) {
    const s = z / Q, pose = t => [w / 2 + (t.j / 10 - lon) * z * this.kx, h / 2 - (t.i / 10 - lat) * z]; g.lineCap = g.lineJoin = 'round';
    const seen = tiles.map(t => { const [x, y] = pose(t); return { x, y, parts: t.parts.filter(p => z >= STYLE[p.kind].from && x + p.box[2] * s > -20 && x + p.box[0] * s < w + 20 && y - p.box[1] * s > -20 && y - p.box[3] * s < h + 20) }; });
    for (const kind of [WATER, BUILDING, STREAM, RAIL, PATH, TRACK, STREET, ROAD, MAIN]) {
      const S = STYLE[kind]; if (z < S.from) continue; const wide = S.m && Math.max(S.least, Math.min(S.most, S.m * z / 111000));
      for (const edge of S.edge ? [true, false] : [false]) for (const t of seen) for (const p of t.parts) {
        if (p.kind !== kind) continue; g.setTransform(r * s, 0, 0, r * s, r * t.x, r * t.y);
        if (S.fill) { g.fillStyle = S.fill; g.fill(p.path); continue; }
        g.strokeStyle = edge ? S.edge : S.col; g.lineWidth = (wide + (edge ? 2 : 0)) / s; g.setLineDash(S.dash && !edge ? S.dash.map(d => d / s) : []); g.stroke(p.path);
      }
    }
    g.setLineDash([]); g.setTransform(r, 0, 0, r, 0, 0);
  }
  // Names of streets, paths and water, written along them where they are longest in the tile.
  names(tiles, { lat, lon, z }, w, h) {
    const s = z / Q, out = []; if (z < 30000) return out;
    for (const t of tiles) for (const m of t.marks) { if (z < STYLE[m.kind].from) continue; const x = w / 2 + (t.j / 10 - lon) * z * this.kx + m.at[0] * s, y = h / 2 - (t.i / 10 - lat) * z - m.at[1] * s; if (x < 30 || y < 12 || x > w - 30 || y > h - 12) continue; let a = m.at[2]; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; out.push({ name: m.name, wet: m.kind === WATER || m.kind === STREAM, x, y, a }); }
    return out;
  }
}
window.Ways = Ways;
}
