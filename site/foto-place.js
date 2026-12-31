// The place of a photo: read from the file, or chosen on a map drawn from the app's own terrain, so that no map service learns where it was taken.
{
/* Position, lens and compass direction stored in a JPEG. Missing or damaged tags are left out. */
function exif(buf) {
  const v = new DataView(buf), r = {}; if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return r;
  try {
    let o = 2; for (;;) { const m = v.getUint16(o), n = v.getUint16(o + 2); if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) break; if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) return r; o += 2 + n; }
    const b = o + 10, le = v.getUint16(b) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
    const read = at => { const t = {}, n = u16(b + at); for (let i = 0; i < n; i++) { const e = b + at + 2 + i * 12, tag = u16(e), type = u16(e + 2), c = u32(e + 4), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] || 1, p = size * c > 4 ? b + u32(e + 8) : e + 8;
      try { if (type === 2) t[tag] = String.fromCharCode(v.getUint8(p)); else if (type === 3) t[tag] = u16(p); else if (type === 4) t[tag] = u32(p); else if (type === 5) t[tag] = Array.from({ length: Math.min(c, 3) }, (_, k) => u32(p + k * 8) / u32(p + k * 8 + 4)); } catch (e) { /* this tag points outside the file */ } } return t; };
    const a = read(u32(b + 4));
    if (a[0x8769]) { const x = read(a[0x8769]); r.f35 = x[0xA405]; r.w = x[0xA002]; r.h = x[0xA003]; }
    if (a[0x8825]) { const s = read(a[0x8825]), d = q => q[0] + (q[1] || 0) / 60 + (q[2] || 0) / 3600; if (s[2] && s[4]) { r.lat = d(s[2]) * (s[1] === 'S' ? -1 : 1); r.lon = d(s[4]) * (s[3] === 'W' ? -1 : 1); } if (s[17] && isFinite(s[17][0])) r.compass = s[17][0] % 360; }
  } catch (e) { /* cut short: keep what was read */ }
  if (!isFinite(r.lat) || !isFinite(r.lon) || (!r.lat && !r.lon)) { delete r.lat; delete r.lon; } return r;
}

/* The map. The place is what lies under the cross in the middle. */
const E = window.Engine, KX = Math.cos(42.7 * E.RAD), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const FINE = 1500;               // px per degree of latitude from which the 30 m terrain is drawn
class PlaceMap {
  constructor(canvas, load, index, peaks, towns) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.towns = towns; this.at = { lat: 42.1, lon: 13.2, z: 130 }; this.wanted = ''; this.from = null;
    this.tops = peaks.filter(p => !p[9]).map(p => ({ name: p[0], lat: E.NORTH - p[1] / 3600, lon: E.WEST + p[2] / 3600, height: p[3], rank: p[6] || 0 })).filter(p => p.name).sort((a, b) => b.rank - a.rank);
    this.T = new E.Terrain(load, { near: index.near, mid: [] }); this.fine = false; this.ways = new window.Ways(load, index.ways, KX, () => this.draw()); this.hands();
    new ResizeObserver(() => this.draw()).observe(canvas);
    this.ready = this.T.start().then(() => { this.T.fast = [[], []]; this.relief(); this.draw(); });
  }
  go(lat, lon, z) { this.at = { lat, lon, z: z || this.at.z }; this.draw(); }
  zoom(k) { this.at.z = clamp(this.at.z * k, 60, 250000); this.draw(); }
  draw() { if (!this.due) this.due = requestAnimationFrame(() => { this.due = 0; this.paint(); }); }
  tint(h, s) { const t = Math.min(1, h / 2300), l = 1 + clamp(s, -.5, .32); return [226, 234, 222].map((a, k) => (a + ([122, 142, 126][k] - a) * t) * l); }
  relief() {
    const F = this.T.far, c = this.back = document.createElement('canvas'), d = F.d; c.width = F.w; c.height = F.h; const g = c.getContext('2d'), im = g.createImageData(F.w, F.h), p = im.data;
    for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) { const i = y * F.w + x, h = d[i]; p.set(h <= 0 ? [201, 221, 228, 255] : [...this.tint(h, ((d[i + (x < F.w - 1)] - d[i - (x > 0)]) + (d[i + (y < F.h - 1 ? F.w : 0)] - d[i - (y ? F.w : 0)])) / 1100), 255], i * 4); }
    g.putImageData(im, 0, 0);
  }
  // The detailed terrain around the cross. The matcher needs the same files next, so the browser has them already.
  detail() {
    const { lat, lon, z } = this.at, k = Math.round(lat * 40) + ',' + Math.round(lon * 40); if (z < FINE || this.wanted === k) return; this.wanted = k;
    this.T.around(lat, lon).then(() => { this.fine = true; this.set = k; this.draw(); }).catch(() => { this.wanted = ''; });
  }
  // Shaded ground with height lines. Drawn once, half as big again as the map, and moved along until the map leaves it or is zoomed much.
  ground(g, w, h) {
    const { lat, lon, z } = this.at, o = this.sheet, f = o && z / o.z, X = o && w / 2 + (o.lon - lon) * z * KX, Y = o && h / 2 - (o.lat - lat) * z;
    if (o && o.set === this.set && f > .75 && f < 1.4 && X - o.w * f / 2 <= 0 && Y - o.h * f / 2 <= 0 && X + o.w * f / 2 >= w && Y + o.h * f / 2 >= h) {
      g.drawImage(o.c, X - o.w * f / 2, Y - o.h * f / 2, o.w * f, o.h * f); clearTimeout(this.later); if (f !== 1) this.later = setTimeout(() => { this.sheet = null; this.draw(); }, 150); return;
    }
    const q = 2, W = Math.ceil(w * .75), H = Math.ceil(h * .75), c = o ? o.c : document.createElement('canvas'), T = this.T, e = Math.max(q / z, 1 / 3600), a = new Float32Array(W * H), high = z > 6000 ? (z > 25000 ? 20 : 50) : 0; c.width = W; c.height = H; const s = c.getContext('2d'), im = s.createImageData(W, H), d = im.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const la = lat - (y - H / 2) * q / z, lo = lon + (x - W / 2) * q / z / KX, i = y * W + x, v = a[i] = T.at(la, lo, 0), up = (T.at(la, lo + e / KX, 0) - v + T.at(la - e, lo, 0) - v) / (e * 111000); let ink = 1;
      // Every fifth height line is darker. A line runs where the ground passes a round height between this point and the one beside or above it.
      if (high && v > 0 && x && y) for (const u of [a[i - 1], a[i - W]]) { const m = Math.floor(u / high), n = Math.floor(v / high); if (m !== n) ink = Math.min(ink, Math.max(m, n) % 5 ? .88 : .74); }
      const p = v <= 0 ? [201, 221, 228] : this.tint(v, up * .7); d[i * 4] = p[0] * ink; d[i * 4 + 1] = p[1] * ink; d[i * 4 + 2] = p[2] * ink; d[i * 4 + 3] = 255;
    }
    s.putImageData(im, 0, 0); this.sheet = { c, lat, lon, z, w: W * q, h: H * q, set: this.set }; g.drawImage(c, w / 2 - W, h / 2 - H, W * q, H * q);
  }
  paint() {
    const c = this.c, g = this.g, r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !this.back) return;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    this.detail(); const { lat, lon, z } = this.at, X = lo => w / 2 + (lo - lon) * z * KX, Y = la => h / 2 - (la - lat) * z;
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#c9dde4'; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = true; g.drawImage(this.back, X(E.WEST), Y(E.NORTH), this.back.width / 300 * z * KX, this.back.height / 300 * z);
    if (z >= FINE && this.fine) this.ground(g, w, h);
    const near = this.ways.view(this.at, w, h); this.ways.draw(g, r, near, this.at, w, h);
    const used = [[w / 2 - 26, h / 2 - 26, w / 2 + 26, h / 2 + 26], [0, h - 34, 130, h], [w - 62, 0, w, 112]];      // the cross, the scale and the zoom buttons
    g.lineJoin = 'round'; if (this.from) this.sight(g, X(this.from.lon), Y(this.from.lat), w, h);
    const text = (s, x, y, font) => { g.font = font + " 14px 'Monte Sans','Segoe UI',sans-serif"; const b = [x - 10, y - 14, x + g.measureText(s).width + 4, y + 6]; if (b[2] > w || b[1] < 0 || used.some(u => u[0] < b[2] && b[0] < u[2] && u[1] < b[3] && b[1] < u[3])) return false; used.push(b); g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(s, x, y); g.fillStyle = '#2F352C'; g.fillText(s, x, y); return true; };
    const some = (list, most, pos, mark, name, font) => { let n = 0; for (const p of list) { if (n >= most) break; const [la, lo] = pos(p), x = X(lo), y = Y(la); if (x < 4 || y < 8 || x > w || y > h - 4) continue; if (text(name(p), x + 9, y + 5, font)) { mark(x, y); n++; } } };
    some(this.towns, 12, t => [t[1], t[2]], (x, y) => { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }, t => t[0], '700');
    if (z > 7000) some(near.flatMap(t => t.places), 14, p => [p[1], p[2]], (x, y) => { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }, p => p[0], '600');
    if (z > 500) some(this.tops, 12, p => [p.lat, p.lon], (x, y) => { g.fillStyle = '#225023'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.fill(); }, p => p.name.split(/ - | \(/)[0], '500');
    const told = new Set(); g.textAlign = 'center';
    for (const n of this.ways.names(near, this.at, w, h)) {
      if (told.size > 14) break; if (told.has(n.name)) continue; g.font = "600 13px 'Monte Sans','Segoe UI',sans-serif"; const l = g.measureText(n.name).width / 2, dx = Math.abs(Math.cos(n.a)) * l + 8, dy = Math.abs(Math.sin(n.a)) * l + 8, b = [n.x - dx, n.y - dy, n.x + dx, n.y + dy];
      if (b[0] < 0 || b[1] < 0 || b[2] > w || b[3] > h || used.some(u => u[0] < b[2] && b[0] < u[2] && u[1] < b[3] && b[1] < u[3])) continue; used.push(b); told.add(n.name);
      g.save(); g.translate(n.x, n.y); g.rotate(n.a); g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(n.name, 0, 4); g.fillStyle = n.wet ? '#1F6483' : '#2F352C'; g.fillText(n.name, 0, 4); g.restore();
    }
    g.textAlign = 'left';
    // A scale: the longest round length that fits.
    const m = z / 111000, d = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20].find(q => q * m < 110) || 20, L = d * m; g.font = "600 13px 'Monte Sans','Segoe UI',sans-serif";
    for (const [col, wide] of [['#fff', 5], ['#2F352C', 2]]) { g.strokeStyle = col; g.lineWidth = wide; g.beginPath(); g.moveTo(12, h - 16); g.lineTo(12, h - 10); g.lineTo(12 + L, h - 10); g.lineTo(12 + L, h - 16); g.stroke(); g.lineWidth = 3; }
    const t = d < 1000 ? d + ' m' : d / 1000 + ' km'; g.strokeStyle = '#fff'; g.strokeText(t, 18, h - 16); g.fillStyle = '#2F352C'; g.fillText(t, 18, h - 16);
  }
  // From the place of the photo to the cross: the stretch of land the photo may show.
  sight(g, x, y, w, h) {
    const a = Math.atan2(h / 2 - y, w / 2 - x), R = Math.hypot(w / 2 - x, h / 2 - y) + w + h; g.fillStyle = 'rgba(16,90,97,.2)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a - .5, a + .5); g.fill();
    for (const [col, wide] of [['#fff', 6], ['#105A61', 3]]) { g.strokeStyle = col; g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.lineTo(w / 2, h / 2); g.stroke(); }
    g.fillStyle = '#1967D2'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2F352C';
  }
  hands() {
    const c = this.c, P = new Map(); let gap = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
    c.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) return; const dx = (e.clientX - o[0]) / P.size, dy = (e.clientY - o[1]) / P.size; P.set(e.pointerId, [e.clientX, e.clientY]); this.shift(dx, dy); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom(d / gap); gap = d; } });
    for (const k of ['pointerup', 'pointercancel']) c.addEventListener(k, e => { P.delete(e.pointerId); gap = 0; });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * .002)); }, { passive: false });
    c.addEventListener('keydown', e => { const k = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key]; if (k) { e.preventDefault(); this.shift(...k); } });
  }
  shift(dx, dy) { this.at.lon = clamp(this.at.lon - dx / this.at.z / KX, 9.6, 14.9); this.at.lat = clamp(this.at.lat + dy / this.at.z, 41.2, 44.5); this.draw(); }
  search(s) {
    const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, ' '), t = plain(s.trim()), m = s.match(/^\s*\(?(\d{2}(?:\.\d+)?)°?\s*N?[\s,;]+(\d{1,2}(?:\.\d+)?)°?\s*E?\)?\s*$/i);
    if (m) return [{ name: `${m[1]}, ${m[2]}`, note: '', lat: +m[1], lon: +m[2], z: 70000 }]; if (t.length < 2) return [];
    const rank = n => { const q = plain(n), i = q.indexOf(t); return i < 0 ? 9 : q === t ? 0 : i === 0 ? 1 : q[i - 1] === ' ' ? 2 : 9; }, all = [];
    this.towns.forEach((x, i) => { const k = rank(x[0]); if (k < 9) all.push([k + i / 9000, { name: x[0], note: '', lat: x[1], lon: x[2], z: 14000 }]); });
    this.tops.forEach(p => { const k = rank(p.name); if (k < 9) all.push([k + .5 - p.height / 9000, { name: p.name, note: p.height + ' m', lat: p.lat, lon: p.lon, z: 14000 }]); });
    return all.sort((a, b) => a[0] - b[0]).slice(0, 10).map(x => x[1]);
  }
}
window.PhotoPlace = { exif, PlaceMap };
}
