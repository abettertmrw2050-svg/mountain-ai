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
    this.c = canvas; this.g = canvas.getContext('2d'); this.towns = towns; this.at = { lat: 42.1, lon: 13.2, z: 130 }; this.wanted = '';
    this.tops = peaks.filter(p => !p[9]).map(p => ({ name: p[0], lat: E.NORTH - p[1] / 3600, lon: E.WEST + p[2] / 3600, height: p[3], rank: p[6] || 0 })).filter(p => p.name).sort((a, b) => b.rank - a.rank);
    this.T = new E.Terrain(load, { near: index.near, mid: [] }); this.fine = false; this.hands();
    new ResizeObserver(() => this.draw()).observe(canvas);
    this.ready = this.T.start().then(() => { this.T.fast = [[], []]; this.relief(); this.draw(); });
  }
  go(lat, lon, z) { this.at = { lat, lon, z: z || this.at.z }; this.draw(); }
  zoom(k) { this.at.z = clamp(this.at.z * k, 60, 50000); this.draw(); }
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
    this.T.around(lat, lon).then(() => { this.fine = true; this.draw(); }).catch(() => { this.wanted = ''; });
  }
  paint() {
    const c = this.c, g = this.g, r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !this.back) return;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    this.detail(); const { lat, lon, z } = this.at, X = lo => w / 2 + (lo - lon) * z * KX, Y = la => h / 2 - (la - lat) * z;
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#c9dde4'; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = true; g.drawImage(this.back, X(E.WEST), Y(E.NORTH), this.back.width / 300 * z * KX, this.back.height / 300 * z);
    if (z >= FINE && this.fine) {
      const q = 2, W = Math.ceil(w / q), H = Math.ceil(h / q), im = g.createImageData(W, H), T = this.T, e = Math.max(q / z, 1 / 3600), a = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const la = lat - (y * q - h / 2) / z, lo = lon + (x * q - w / 2) / z / KX, v = T.at(la, lo, 0), s = (T.at(la, lo + e / KX, 0) - v + T.at(la - e, lo, 0) - v) / (e * 111000);
        im.data.set(v <= 0 ? [201, 221, 228, 255] : [...this.tint(v, s * .7), 255], (y * W + x) * 4);
      }
      const t = this.small = this.small || document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(im, 0, 0); g.drawImage(t, 0, 0, W * q, H * q);
    }
    const used = [[w / 2 - 26, h / 2 - 26, w / 2 + 26, h / 2 + 26]]; g.lineJoin = 'round';
    const text = (s, x, y, font) => { g.font = font + " 14px 'Monte Sans','Segoe UI',sans-serif"; const b = [x - 10, y - 14, x + g.measureText(s).width + 4, y + 6]; if (b[2] > w || b[1] < 0 || used.some(u => u[0] < b[2] && b[0] < u[2] && u[1] < b[3] && b[1] < u[3])) return false; used.push(b); g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(s, x, y); g.fillStyle = '#2F352C'; g.fillText(s, x, y); return true; };
    const some = (list, most, pos, mark, name, font) => { let n = 0; for (const p of list) { if (n >= most) break; const [la, lo] = pos(p), x = X(lo), y = Y(la); if (x < 4 || y < 8 || x > w || y > h - 4) continue; if (text(name(p), x + 9, y + 5, font)) { mark(x, y); n++; } } };
    some(this.towns, 12, t => [t[1], t[2]], (x, y) => { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }, t => t[0], '700');
    if (z > 500) some(this.tops, 12, p => [p.lat, p.lon], (x, y) => { g.fillStyle = '#225023'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.fill(); }, p => p.name.split(/ - | \(/)[0], '500');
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
    if (m) return [{ name: `${m[1]}, ${m[2]}`, note: '', lat: +m[1], lon: +m[2], z: 9000 }]; if (t.length < 2) return [];
    const rank = n => { const q = plain(n), i = q.indexOf(t); return i < 0 ? 9 : q === t ? 0 : i === 0 ? 1 : q[i - 1] === ' ' ? 2 : 9; }, all = [];
    this.towns.forEach((x, i) => { const k = rank(x[0]); if (k < 9) all.push([k + i / 9000, { name: x[0], note: '', lat: x[1], lon: x[2], z: 5000 }]); });
    this.tops.forEach(p => { const k = rank(p.name); if (k < 9) all.push([k + .5 - p.height / 9000, { name: p.name, note: p.height + ' m', lat: p.lat, lon: p.lon, z: 5000 }]); });
    return all.sort((a, b) => a[0] - b[0]).slice(0, 10).map(x => x[1]);
  }
}
window.PhotoPlace = { exif, PlaceMap };
}
