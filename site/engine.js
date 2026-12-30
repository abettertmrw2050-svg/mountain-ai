// Panorama engine: terrain tiles, visible terrain and visible peaks for one viewpoint. Runs in browsers and in Node.
{
const RAD = Math.PI / 180, EARTH = 6371000, REFRACTION = 0.13;
const WEST = 9, NORTH = 45;                 // corner of the data, degrees
const EYE = 2;                              // eye height above ground, m
const REACH = 160000;                       // how far the terrain is traced, m
const SKIP = 100;                           // ground right at the viewer's feet that is ignored, m
const SLACK = 0.05;                         // a summit hidden by less than this counts as visible: terrain and refraction are no more exact, degrees
const NEAR = 10000, MID = 45000;            // where the 30 m and the 90 m terrain stop, m
const HILL = 15000;                         // up to here a hill is near: its name comes before those of far mountains that are not on the ridge, m
const RAYS = 9000;                          // directions in the full circle, 0.04 degrees apart
const drop = d => d * d * (1 - REFRACTION) / (2 * EARTH);

// Level: arcseconds per cell, cells per tile side, file prefix.
const LEVELS = [{ s: 1, n: 1440, p: 'n' }, { s: 3, n: 1200, p: 'm' }, { s: 12, n: 0, p: 'far' }];

// 16-bit grey PNG to heights. Read by hand because a canvas would cut it to 8 bits.
async function decode(buffer) {
  const b = new Uint8Array(buffer), v = new DataView(buffer), parts = [];
  let w = 0, h = 0, o = 8;
  while (o < b.length) {
    const len = v.getUint32(o), type = String.fromCharCode(b[o+4], b[o+5], b[o+6], b[o+7]);
    if (type === 'IHDR') { w = v.getUint32(o + 8); h = v.getUint32(o + 12); }
    if (type === 'IDAT') parts.push(b.subarray(o + 8, o + 8 + len));
    o += len + 12;
  }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const row = w * 2, out = new Int16Array(w * h);
  let up = new Uint8Array(row), cur = new Uint8Array(row), p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    for (let i = 0; i < row; i++) {
      const L = i > 1 ? cur[i-2] : 0, U = up[i];
      let q = 0;
      if (f === 1) q = L; else if (f === 2) q = U;
      else if (f === 4) {
        const C = i > 1 ? up[i-2] : 0, a = Math.abs(U - C), c = Math.abs(L - C), e = Math.abs(L + U - 2 * C);
        q = a <= c && a <= e ? L : c <= e ? U : C;
      }
      cur[i] = raw[p++] + q;
    }
    for (let x = 0, k = y * w; x < w; x++) out[k + x] = cur[2*x] << 8 | cur[2*x+1];
    [up, cur] = [cur, up];
  }
  return { w, h, d: out };
}

class Terrain {
  // load(name) gives a promise of an ArrayBuffer; index lists the tiles that exist.
  constructor(load, index) { this.load = load; this.has = [new Set(index.near), new Set(index.mid)]; this.tiles = [new Map(), new Map()]; this.far = null; }
  async start() { this.far = await decode(await this.load('t/far.png')); }
  async around(lat, lon, onStep) {
    const jobs = [];
    [NEAR, MID].forEach((reach, l) => {
      const size = LEVELS[l].s * LEVELS[l].n / 3600, dy = reach / 111000, dx = dy / Math.cos(lat * RAD), want = new Set();
      for (let i = Math.floor((NORTH - lat - dy) / size); i <= Math.floor((NORTH - lat + dy) / size); i++)
        for (let j = Math.floor((lon - dx - WEST) / size); j <= Math.floor((lon + dx - WEST) / size); j++) {
          const k = i + '-' + j; if (!this.has[l].has(k)) continue;
          want.add(k);
          if (!this.tiles[l].has(k)) jobs.push([l, k]);
        }
      for (const k of this.tiles[l].keys()) if (!want.has(k)) this.tiles[l].delete(k);   // keep memory low on phones
    });
    let done = 0, next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const [l, k] = jobs[next++];
        const t = await decode(await this.load('t/' + LEVELS[l].p + k + '.png'));
        this.tiles[l].set(k, t); if (onStep) onStep(++done, jobs.length);
      }
    };
    await Promise.all([1, 2, 3, 4].map(worker));
    this.fast = [0, 1].map(l => { const a = []; for (const [k, t] of this.tiles[l]) { const [i, j] = k.split('-'); a[i * 64 + +j] = t.d; } return a; });
  }
  // Height at a position, from the finest terrain allowed (l) that is loaded there.
  at(lat, lon, l) {
    const S = (NORTH - lat) * 3600, E = (lon - WEST) * 3600;
    for (; l < 2; l++) {
      const L = LEVELS[l], y = S / L.s, x = E / L.s, i = Math.floor(y / L.n), j = Math.floor(x / L.n);
      if (y < 0 || x < 0) return 0;
      const d = this.fast[l][i * 64 + j]; if (!d) continue;
      const fy = y - i * L.n, fx = x - j * L.n, r = fy | 0, c = fx | 0, v = fy - r, u = fx - c, k = r * (L.n + 1) + c, m = k + L.n + 1;
      return (d[k] * (1 - u) + d[k+1] * u) * (1 - v) + (d[m] * (1 - u) + d[m+1] * u) * v;
    }
    const y = S / 12, x = E / 12, r = Math.floor(y), c = Math.floor(x), F = this.far;
    if (r < 0 || c < 0 || r >= F.h - 1 || c >= F.w - 1) return 0;
    const v = y - r, u = x - c, k = r * F.w + c, m = k + F.w;
    return (F.d[k] * (1 - u) + F.d[k+1] * u) * (1 - v) + (F.d[m] * (1 - u) + F.d[m+1] * u) * v;
  }
}

// Point at distance d and bearing b (radians) from lat, lon.
function ahead(lat, lon, b, d) {
  const a = d / EARTH, s = Math.sin(lat * RAD), c = Math.cos(lat * RAD);
  const q = s * Math.cos(a) + c * Math.sin(a) * Math.cos(b);
  return [Math.asin(q) / RAD, lon + Math.atan2(Math.sin(b) * Math.sin(a) * c, Math.cos(a) - s * q) / RAD];
}
function toward(lat, lon, la, lo) {
  const p = lat * RAD, q = la * RAD, l = (lo - lon) * RAD;
  const h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(l / 2) ** 2;
  const b = Math.atan2(Math.sin(l) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(l)) / RAD;
  return { distance: 2 * EARTH * Math.asin(Math.sqrt(h)), bearing: (b + 360) % 360 };
}

// Sample distances: every 25 m close by, then 0.4% of the distance.
const DIST = [SKIP]; while (DIST[DIST.length-1] < REACH) { const d = DIST[DIST.length-1]; DIST.push(d + Math.max(25, d * 0.004)); }
const NODE = 16;

/* Traces every direction. Keeps only the samples that can be seen: each is higher in the view than all nearer ones.
   Ray r owns samples start[r] to start[r+1]: angle (degrees), dist (m), light (0 to 255). */
async function trace(T, lat, lon, onStep) {
  const eye = T.at(lat, lon, 0) + EYE, start = new Uint32Array(RAYS + 1);
  let cap = 1 << 20, n = 0, angle = new Float32Array(cap), dist = new Float32Array(cap), light = new Uint8Array(cap);
  const grow = () => { cap *= 2; const g = (A, o) => { const a = new A(cap); a.set(o); return a; }; angle = g(Float32Array, angle); dist = g(Float32Array, dist); light = g(Uint8Array, light); };
  const N = DIST.length, D = Float64Array.from(DIST), DR = D.map(drop);
  for (let r = 0; r < RAYS; r++) {
    start[r] = n; if (n + N > cap) grow();
    const b = r / RAYS * 2 * Math.PI; let best = -Infinity, A = ahead(lat, lon, b, D[0]);
    for (let k = 0; k < N - 1; k += NODE) {
      const e = Math.min(N - 1, k + NODE), B = ahead(lat, lon, b, D[e]), span = D[e] - D[k];
      for (let i = k; i < e; i++) {
        const d = D[i], t = (d - D[k]) / span, la = A[0] + (B[0] - A[0]) * t, lo = A[1] + (B[1] - A[1]) * t;
        const l = d < NEAR ? 0 : d < MID ? 1 : 2, h = T.at(la, lo, l), s = (h - eye - DR[i]) / d;
        if (s <= best) continue;
        best = s; angle[n] = Math.atan(s) / RAD; dist[n] = d;
        // Light from the north-west, as on Italian relief maps.
        const g = Math.max([40, 90, 370][l], d * 0.003) / 111000, gx = T.at(la, lo + g, l) - T.at(la, lo - g, l), gy = T.at(la + g, lo, l) - T.at(la - g, lo, l), w = 2 * g * 111000;
        const nx = -gx / w, ny = -gy / w, q = (-0.55 * nx + 0.45 * ny + 0.7) / Math.sqrt(nx * nx + ny * ny + 1);
        light[n++] = Math.max(0, Math.min(255, q * 255));
      }
      A = B;
    }
    if (r % 600 === 599) { if (onStep) onStep((r + 1) / RAYS); await new Promise(f => setTimeout(f)); }
  }
  start[RAYS] = n;
  return { lat, lon, eye, start, angle: angle.slice(0, n), dist: dist.slice(0, n), light: light.slice(0, n) };
}

// Highest angle that terrain nearer than d reaches at a bearing.
function cover(V, bearing, d) {
  const r = Math.round(bearing / 360 * RAYS) % RAYS; let a = V.start[r], b = V.start[r+1];
  if (a === b || V.dist[a] >= d) return -90;
  while (b - a > 1) { const m = (a + b) >> 1; if (V.dist[m] < d) a = m; else b = m; }
  return V.angle[a];
}
const skyline = (V, bearing) => cover(V, bearing, Infinity);

/* peaks: rows [name, south", east", height, approx, terrain height, prominence, wikidata, OpenStreetMap id, place].
   place: 1 when the map has no name for the hill itself and the name is that of the village or locality on it. Those are shown only from nearby.
   A peak counts as visible when nothing in front of its own summit slope is higher in the view. */
function visible(V, peaks, T, reach = 150000) {
  const out = [], tucked = [], dy = reach / 111000, dx = dy / Math.cos(V.lat * RAD);
  for (const p of peaks) {
    const la = NORTH - p[1] / 3600, lo = WEST + p[2] / 3600;
    if (Math.abs(la - V.lat) > dy || Math.abs(lo - V.lon) > dx) continue;
    const { distance: d, bearing } = toward(V.lat, V.lon, la, lo);
    if (d > (p[9] ? HILL : reach) || d < 150) continue;
    const angle = Math.atan((p[5] - V.eye - drop(d)) / d) / RAD;
    const own = Math.max(90, d * 0.012, d < NEAR ? 0 : d < MID ? 140 : 550);
    const front = cover(V, bearing, d - own), peak = { name: p[0], height: p[3], approx: !!p[4], prominence: p[6], wikidata: p[7], id: p[8], place: !!p[9], lat: la, lon: lo, distance: d, bearing, angle, size: Math.atan(p[6] / d) / RAD };
    if (front < angle + SLACK) out.push(peak);
    else if (T && (p[6] >= 250 && d > 1500 && shoulder(V, T, peak, d - own, p[5]) || p[6] >= 10 && d > 300 && d <= HILL && shoulder(V, T, peak, d - own, p[5], Math.min(600, d * .35), 10))) tucked.push(Object.assign(peak, { angle: front, behind: true }));
  }
  // A big mountain or a hill nearby whose top is hidden only by its own slope is still named. If a lower top of the same name is in sight, that one stands for it.
  for (const p of tucked) {
    const q = out.find(q => (q.name.startsWith(p.name) || p.name.startsWith(q.name)) && toward(p.lat, p.lon, q.lat, q.lon).distance < 1500);
    if (!q) out.push(p); else { q.size = Math.max(q.size, p.size); if (p.height > q.height + 10) q.main = p; }
  }
  return out.sort((a, b) => b.size - a.size);
}
// True when what hides a top is a nearer slope of the same mountain: within far of the top, nearly as high above the viewer, no dip between.
function shoulder(V, T, p, d, top, far = Math.min(2000, p.distance * .2), dip = 60) {
  const r = Math.round(p.bearing / 360 * RAYS) % RAYS; let k = -1;
  for (let i = V.start[r]; i < V.start[r+1] && V.dist[i] < d; i++) k = i;
  if (k < 0 || p.distance - V.dist[k] > far) return false;
  const h = m => T.at(...ahead(V.lat, V.lon, p.bearing * RAD, m), m < NEAR ? 0 : m < MID ? 1 : 2), at = h(V.dist[k]);
  if (at < top * .7 || (dip < 60 && at - V.eye < (top - V.eye) * .7)) return false;
  for (let m = V.dist[k]; m < p.distance; m += 60) if (at - h(m) > dip) return false;
  return true;
}
const api = { Terrain, trace, visible, cover, skyline, toward, ahead, decode, drop, RAYS, NORTH, WEST, EYE, RAD, HILL };
if (typeof module !== 'undefined') module.exports = api; else window.Engine = api;
}
