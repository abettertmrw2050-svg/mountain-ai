// Ridge matcher: finds the skyline in a photo and fits the skyline expected from the terrain to it.
// Runs in browsers and in Node. No dependency; takes RGBA pixels and a skyline from Engine.trace.
{
const RAD = Math.PI / 180;
const WIDTH = 400;                          // working width of the longer side, px

// ---------- 1. Skyline in the photo ----------

// Box-averages RGBA pixels down so that the longer side is WIDTH.
function shrink(px, w, h, size = WIDTH) {
  const k = Math.max(1, Math.max(w, h) / size), W = Math.round(w / k), H = Math.round(h / k), out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const q = (j * w + i) * 4; r += px[q]; g += px[q + 1]; b += px[q + 2]; n++; }
    const o = (y * W + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
  }
  return { W, H, d: out };
}

/* The skyline is the path across the image that follows a strong edge with calm, sky-like pixels above it.
   Found with dynamic programming, so one bad column cannot break the line. */
// above: per column, the line must stay below this row.
// hand = { line, from, to, reach }: a line drawn by a person. Between the columns from and to, the answer stays within reach of it.
function skylineOf(img, mode = 0, above = null, hand = null) {
  const { W, H, d } = img, edge = new Float32Array(W * H), up = new Float32Array(W * H);
  // Edge: colour difference between the 3 pixels above and the 3 below, averaged over 3 columns.
  const sum = new Float32Array(W * (H + 1) * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = Math.max(0, x - 1), b = Math.min(W - 1, x + 1);
    for (let c = 0; c < 3; c++) sum[((y + 1) * W + x) * 3 + c] = sum[(y * W + x) * 3 + c] + (d[(y * W + a) * 3 + c] + d[(y * W + x) * 3 + c] + d[(y * W + b) * 3 + c]) / 3;
  }
  const mean = (x, y0, y1, c) => (sum[(y1 * W + x) * 3 + c] - sum[(y0 * W + x) * 3 + c]) / (y1 - y0);
  const all = [];
  for (let y = 2; y < H - 2; y++) for (let x = 0; x < W; x++) {
    const a = Math.max(0, y - 3), b = Math.min(H, y + 3); let s = 0, l = 0;
    for (let c = 0; c < 3; c++) { const q = mean(x, a, y, c) - mean(x, y, b, c); s += q * q; l += q; }
    // The ground is nearly always darker than the sky; a brighter one (snow) counts, but less.
    const e = Math.sqrt(s) * (l > 0 ? 1 : 0.6); edge[y * W + x] = e; if ((x & 3) === 0 && (!hand || x >= hand.from && x <= hand.to && Math.abs(y - hand.line[x]) <= hand.reach)) all.push(e);
  }
  all.sort((p, q) => p - q);
  const strong = Math.max(12, Math.min(60, all[Math.floor(all.length * 0.97)] || 12));
  // Texture above the line counts against it: sky is calm, slopes are not.
  for (let x = 0; x < W; x++) {
    let t = 0;
    for (let y = 1; y < H; y++) {
      const p = (y * W + x) * 3, l = (y * W + Math.max(0, x - 1)) * 3, u = ((y - 1) * W + x) * 3; let g = 0;
      for (let c = 0; c < 3; c++) g += Math.abs(d[p + c] - d[l + c]) + Math.abs(d[p + c] - d[u + c]);
      up[y * W + x] = t; t += Math.max(0, g / 6 - 2.5);
    }
  }
  // Three ways to read the same picture; the terrain decides later which one makes sense.
  //  0: calm sky above. 1: clouds allowed, the line is the lowest clear drop from bright to dark. 2: dark land under a bright sky.
  const lum = new Float32Array(W * (H + 1)); let lo = 0, hi = 0;
  { const l = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 3, v = .3 * d[p] + .3 * d[p + 1] + .4 * d[p + 2]; lum[(y + 1) * W + x] = v; if (((x + y) & 7) === 0) l.push(v); }
    l.sort((p, q) => p - q); lo = l[Math.floor(l.length * .02)]; hi = l[Math.floor(l.length * .98)];
    // Otsu threshold between land and sky.
    let best = -1, t = (lo + hi) / 2; const n = l.length, pre = [0]; for (const v of l) pre.push(pre[pre.length - 1] + v);
    for (let i = Math.floor(n * .1); i < n * .9; i += 8) { const a = pre[i] / i, b = (pre[n] - pre[i]) / (n - i), q = i * (n - i) * (b - a) ** 2; if (q > best) { best = q; t = l[i]; } }
    const s = Math.max(6, (hi - lo) * .08);
    for (let x = 0; x < W; x++) for (let y = 1; y <= H; y++) lum[y * W + x] = lum[(y - 1) * W + x] + Math.max(-1, Math.min(1, (lum[y * W + x] - t) / s)); }
  const region = (x, y) => { const a = Math.max(0, y - 40), b = Math.min(H, y + 25); return ((lum[y * W + x] - lum[a * W + x]) / Math.max(1, y - a) - (lum[b * W + x] - lum[y * W + x]) / Math.max(1, b - y)) / 2; };
  const e1 = (x, y) => Math.min(1, edge[y * W + x] / strong);
  const val = [
    (x, y) => 1.6 * e1(x, y) - Math.min(3, up[Math.max(0, y - 3) * W + x] / 60),
    (x, y) => 1.3 * e1(x, y) + .5 * region(x, y) - Math.min(2, up[Math.max(0, y - 3) * W + x] / 400),
    (x, y) => .8 * e1(x, y) + 1.4 * region(x, y) - Math.min(2, up[Math.max(0, y - 3) * W + x] / 250)
  ,
    // Drawn by hand: the person has already chosen the edge, so only its clarity counts, and a little how close it is to the drawing.
    (x, y) => 1.6 * e1(x, y) - .35 * ((y - hand.line[x]) / hand.reach) ** 2
  ][mode], open = hand ? (x, y) => x < hand.from || x > hand.to ? 0 : Math.abs(y - hand.line[x]) > hand.reach ? -50 : val(x, y) : above ? (x, y) => y > above[x] ? val(x, y) : -50 : val;
  const STEP = 6, best = new Float32Array(W * H).fill(-1e9), from = new Int8Array(W * H);
  for (let y = 2; y < H - 2; y++) best[y * W] = open(0, y);
  for (let x = 1; x < W; x++) for (let y = 2; y < H - 2; y++) {
    let m = -1e9, k = 0;
    for (let s = -STEP; s <= STEP; s++) { const q = y + s; if (q < 2 || q >= H - 2) continue; const v = best[q * W + x - 1] - 0.09 * Math.abs(s); if (v > m) { m = v; k = s; } }
    best[y * W + x] = m + open(x, y); from[y * W + x] = k;
  }
  let y = 2; for (let q = 2; q < H - 2; q++) if (best[q * W + W - 1] > best[y * W + W - 1]) y = q;
  const line = new Float32Array(W), sure = new Float32Array(W);
  for (let x = W - 1; x >= 0; x--) {
    const e = (q) => edge[q * W + x], c = e(y), a = y > 2 ? e(y - 1) : 0, b = y < H - 3 ? e(y + 1) : 0, den = a - 2 * c + b;
    line[x] = y + (den < 0 ? Math.max(-.5, Math.min(.5, .5 * (a - b) / den)) : 0);
    sure[x] = Math.min(1, c / Math.max(10, strong * .5));
    y += from[y * W + x];
  }
  return hand ? { W, H, line, sure, edge, strong, from: hand.from, to: hand.to } : { W, H, line, sure, edge, strong };
}

/* A hazy far range is often fainter than the nearer hill in front of it, so the line above can sit on the nearer hill.
   This looks in a band just above that line for a faint but sharp step, and follows it wherever there is one. */
const FAINT = { band: .13, least: 14, noise: 2.5, stay: .55 };
function lift(S) {
  const { W, H, edge } = S, R = Math.round(FAINT.band * H), soft = new Float32Array(W * H), step = new Float32Array(W * H), n = 4;
  for (let y = 2; y < H - 2; y++) { let t = 0, c = 0; for (let x = -n; x < W; x++) { if (x + n < W) { t += edge[y * W + x + n]; c++; } if (x - n - 1 >= 0) { t -= edge[y * W + x - n - 1]; c--; } if (x >= 0) soft[y * W + x] = t / c; } }
  // A step stands out from the rows just above it; the slow fading of the sky does not.
  for (let x = 0; x < W; x++) for (let y = 12; y < H - 2; y++) { let a = 0; for (let k = 6; k < 11; k++) a += soft[(y - k) * W + x]; step[y * W + x] = Math.max(0, soft[y * W + x] - a / 5); }
  const l = []; for (let x = 0; x < W; x += 3) { const b = S.line[x] - R; for (let y = Math.max(12, b - 30); y < b; y += 2) l.push(step[Math.floor(y) * W + x]); }
  l.sort((p, q) => p - q); const weak = Math.max(FAINT.least, FAINT.noise * (l.length ? l[Math.floor(l.length * .8)] : 0));
  const N = R + 1, best = new Float32Array(W * N).fill(-1e9), from = new Int16Array(W * N), base = x => Math.round(S.line[x]);
  const val = (x, k) => {                                  // k rows above the line; 0 is the line itself
    if (k === 0) return FAINT.stay; const y = base(x) - k; if (y < 12) return -9; if (k < 3) return FAINT.stay - .1;
    const q = step[y * W + x]; if (q < step[(y - 1) * W + x] || q < step[(y + 1) * W + x]) return -.1;      // only the middle of a step counts
    let over = 0; for (let j = 5; j < 12; j++) if (y - j > 12) over = Math.max(over, step[(y - j) * W + x]);
    return 1.3 * Math.min(1, step[y * W + x] / weak) - .5 * Math.min(1.5, over / weak);
  };
  for (let k = 0; k < N; k++) best[k] = val(0, k);
  for (let x = 1; x < W; x++) { const shift = base(x) - base(x - 1); for (let k = 0; k < N; k++) {
    let m = -1e9, w = 0; for (let s = -4; s <= 4; s++) { const q = k - shift + s; if (q < 0 || q >= N) continue; const v = best[(x - 1) * N + q] - .12 * Math.abs(s); if (v > m) { m = v; w = q; } }
    if (k < 1) { const v = best[(x - 1) * N] - 0; if (v > m) { m = v; w = 0; } }        // the line itself can always be followed
    best[x * N + k] = m + val(x, k); from[x * N + k] = w; } }
  let k = 0; for (let q = 1; q < N; q++) if (best[(W - 1) * N + q] > best[(W - 1) * N + k]) k = q;
  const line = new Float32Array(W), sure = Float32Array.from(S.sure); let moved = 0;
  for (let x = W - 1; x >= 0; x--) { if (k < 3) line[x] = S.line[x]; else { line[x] = base(x) - k; sure[x] = Math.min(1, step[(base(x) - k) * W + x] / weak); moved++; } k = from[x * N + k]; }
  return moved > .08 * W ? { ...S, line, sure } : null;
}

// ---------- 2. Skyline expected from the terrain ----------

// For each bearing: highest angle of the terrain, and how far away it is. Ground nearer than `skip` is ignored.
function expected(V, rays, skip = 300) {
  const a = new Float32Array(rays), d = new Float32Array(rays);
  for (let r = 0; r < rays; r++) {
    const e = V.start[r + 1] - 1, s = V.start[r];
    if (e < s || V.dist[e] < skip) { a[r] = NaN; d[r] = skip; } else { a[r] = V.angle[e]; d[r] = V.dist[e]; }
  }
  return { rays, a, d };
}

// ---------- 3. Fit ----------

function project(P, W, H, bearing, angle) {
  const a = (bearing - P.yaw) * RAD, e = angle * RAD, ce = Math.cos(e), p = P.pitch * RAD, r = P.roll * RAD;
  const X = ce * Math.sin(a), Y = Math.sin(e), Z = ce * Math.cos(a), z = Z * Math.cos(p) + Y * Math.sin(p), v = -Z * Math.sin(p) + Y * Math.cos(p);
  if (z < .05) return null;
  const u = P.f * X / z, w = P.f * v / z;
  return [W / 2 + u * Math.cos(r) + w * Math.sin(r), H / 2 + u * Math.sin(r) - w * Math.cos(r)];
}

/* Residuals of one pose. Returns, for the skyline points that fall in the image, the pixel gap to the detected line
   and the gap that is allowed there: near ground may be off because of trees and position error. */
function gaps(P, S, X, o, out) {
  const half = Math.atan(S.W / 2 / P.f) / RAD * 1.12 + 1, n = o.points; let k = 0;
  const step = 2 * half / n;
  for (let i = 0; i <= n; i++) {
    const b = P.yaw - half + i * step, t = ((b / 360 * X.rays) % X.rays + X.rays) % X.rays, r = Math.floor(t), q = (r + 1) % X.rays, u = t - r;
    const an = X.a[r] * (1 - u) + X.a[q] * u, xy = an === an && project(P, S.W, S.H, b, an);
    if (!xy) continue;
    const x = xy[0]; if (x < (S.from || 0) || x >= (S.to || S.W - 1)) continue;
    const c = Math.floor(x), v = x - c, y = S.line[c] * (1 - v) + S.line[c + 1] * v;
    const slope = (S.line[Math.min(S.W - 1, c + 3)] - S.line[Math.max(0, c - 3)]) / 6;
    out.x[k] = x; out.y[k] = xy[1]; out.b[k] = b; out.a[k] = an; out.d[k] = X.d[r];
    out.g[k] = (y - xy[1]) / Math.sqrt(1 + slope * slope); out.s[k] = S.sure[c];
    out.t[k] = o.tol + Math.min(o.loose, P.f * o.near / X.d[r]);
    k++;
  }
  out.n = k; return out;
}
const buffer = n => ({ n: 0, x: new Float32Array(n), y: new Float32Array(n), b: new Float32Array(n), a: new Float32Array(n), d: new Float32Array(n), g: new Float32Array(n), t: new Float32Array(n), s: new Float32Array(n) });

// Mean cost: 0 is a perfect fit, 1 is no fit at all.
function cost(G, minPoints) {
  let c = 0, w = 0;
  for (let i = 0; i < G.n; i++) { const q = G.g[i] / (2.5 * G.t[i]), z = 1.5 / G.t[i], s = .15 + .85 * G.s[i]; c += z * (s * (q < 0 ? .6 * Math.min(1, q * q / .6) : Math.min(1, q * q)) + .4 * (1 - s)) + .15 * (1 - z); w++; }
  return G.n < minPoints ? 1 : c / w;
}

function solve(A, b) {                       // small symmetric system, Gaussian elimination
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    if (Math.abs(A[p][i]) < 1e-12) return null;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let j = i + 1; j < n; j++) { const m = A[j][i] / A[i][i]; for (let k = i; k < n; k++) A[j][k] -= m * A[i][k]; b[j] -= m * b[i]; }
  }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
  return b;
}

const hold = (v, range, most) => range ? Math.max(range[0] - range[1], Math.min(range[0] + range[1], v)) : Math.max(-most, Math.min(most, v));
const part = S => S.to ? (S.to - S.from) / S.W : 1;      // share of the picture's width that the line covers
const KEYS = ['yaw', 'pitch', 'roll', 'f'];
function refine(P, S, X, o, fRange, rounds = 12) {
  const least = o.points * .5 * part(S), G = buffer(o.points + 1), Q = buffer(o.points + 1); let cur = { ...P }, c = cost(gaps(cur, S, X, o, G), least), lam = 1e-2;
  for (let it = 0; it < rounds; it++) {
    const wide = it < 4 ? 3 : it < 7 ? 1.8 : 1;
    const h = [.05, .05, .1, cur.f * .003], n = 4, A = [0, 1, 2, 3].map(() => new Float64Array(4)), b = new Float64Array(4);
    gaps(cur, S, X, o, G); const base = new Map(); for (let i = 0; i < G.n; i++) base.set(Math.round(G.x[i]), i);
    // Derivatives with the same bearings: moving a point down by dy changes its gap by -dy.
    const J = [];
    for (let k = 0; k < n; k++) { const p = { ...cur }; p[KEYS[k]] += h[k]; J.push(p); }
    for (let i = 0; i < G.n; i++) {
      const q = G.g[i] / (2.5 * wide * G.t[i]); if (Math.abs(q) >= 1) continue;
      const w = (1 - q * q) ** 2 * (.15 + .85 * G.s[i]) / (G.t[i] * G.t[i]), row = [];
      for (let k = 0; k < n; k++) {
        const z = project(J[k], S.W, S.H, G.b[i], G.a[i]); if (!z) { row.push(0); continue; }
        const c = Math.max(3, Math.min(S.W - 4, Math.round(G.x[i]))), sl = (S.line[c + 3] - S.line[c - 3]) / 6;
        row.push(((sl * (z[0] - G.x[i])) - (z[1] - G.y[i])) / Math.sqrt(1 + sl * sl) / h[k]);
      }
      for (let a = 0; a < n; a++) { b[a] -= w * row[a] * G.g[i]; for (let e = 0; e < n; e++) A[a][e] += w * row[a] * row[e]; }
    }
    // Weak pull towards a level phone and the first focal length.
    const pr = [0, 1e-3, .5, 0]; for (let a = 0; a < n; a++) { A[a][a] += pr[a] + lam * A[a][a] + 1e-9; }
    b[2] -= .5 * (cur.roll - (o.roll ? o.roll[0] : 0));
    if (o.pitch) { A[1][1] += .5; b[1] -= .5 * (cur.pitch - o.pitch[0]); }
    const s = solve(A, b); if (!s) break;
    const nx = { yaw: cur.yaw + s[0], pitch: hold(cur.pitch + s[1], o.pitch, 90), roll: hold(cur.roll + s[2], o.roll, 8), f: Math.max(fRange[0], Math.min(fRange[1], cur.f + Math.max(-.1 * cur.f, Math.min(.1 * cur.f, s[3])))) };
    const nc = cost(gaps(nx, S, X, o, Q), least);
    if (it < 7 || nc < c + 1e-6) { const small = Math.abs(nc - c) < 1e-5 && it > 8; cur = nx; c = nc; if (small) break; } else lam *= 10;
  }
  cur.yaw = (cur.yaw % 360 + 360) % 360; cur.cost = c; return cur;
}

const OPTIONS = {
  fov: [16, 80],         // horizontal field of view of the longer side to search, degrees
  yaw: null,             // [centre, half width] in degrees when a compass is there; null searches the full circle
  pitch: null, roll: null,   // [centre, half width] from the phone's tilt sensor; null leaves them free
  tol: 1.5,              // px a good fit may be off
  near: 8,              // m that near ground may be off (trees, position)
  loose: 4,              // most px that the previous line can add
  points: 160, keep: 60, tilt: 30
};

/* Coarse search over direction and field of view with a robust height and tilt, then exact refinement of the best ones. */
function match(S, X, options = {}) {
  const o = { ...OPTIONS, ...options }, long = Math.max(S.W, S.H), fOf = v => long / 2 / Math.tan(v / 2 * RAD), fr = [fOf(o.fov[1]), fOf(o.fov[0])];
  const N = 64, cols = [], xs = [], ys = [], ws = [];
  for (let i = 0; i < N; i++) { const x = Math.round((S.from || 0) + (i + .5) * S.W * part(S) / N); cols.push(x); xs.push(x - S.W / 2); ys.push(S.line[x]); ws.push(S.sure[x]); }
  const slope = o.roll ? [Math.tan((o.roll[0] - o.roll[1]) * RAD), Math.tan((o.roll[0] + o.roll[1]) * RAD)] : [-.12, .12];
  const list = [], r = new Float32Array(N), sorted = new Float32Array(N);
  for (let f = fr[0]; f <= fr[1] * 1.001; f *= 1.05) {
    const off = xs.map(x => Math.atan(x / f) / RAD), sec = xs.map(x => Math.sqrt(1 + x * x / f / f)), dy = Math.max(.12, Math.min(.9, 2.2 / f / RAD));
    const y0 = o.yaw ? o.yaw[0] - o.yaw[1] : 0, y1 = o.yaw ? o.yaw[0] + o.yaw[1] : 360;
    for (let yaw = y0; yaw < y1; yaw += dy) {
      for (let i = 0; i < N; i++) { const t = Math.round(((yaw + off[i]) / 360 * X.rays) % X.rays + X.rays) % X.rays; r[i] = ys[i] + f * sec[i] * Math.tan(X.a[t] * RAD); }
      sorted.set(r); sorted.sort(); let c = sorted[N >> 1], m = 0; const T = 7;
      for (let k = 0; k < 3; k++) {
        const lim = k ? T : 14; let s = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (let i = 0; i < N; i++) { const q = r[i] - c - m * xs[i]; if (Math.abs(q) < lim) { s++; sx += xs[i]; sy += r[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * r[i]; } }
        const D = s * sxx - sx * sx; if (s < 8 || D < 1) break;
        m = Math.max(slope[0], Math.min(slope[1], (s * sxy - sx * sy) / D)); c = (sy - m * sx) / s;
      }
      let e = 0, w = 0; for (let i = 0; i < N; i++) { const q = (r[i] - c - m * xs[i]) / T, k = .15 + .85 * ws[i]; e += k * (q * q < 1 ? q * q : 1) + .4 * (1 - k); w++; }
      list.push([e / w, yaw, f, c, m]);
    }
  }
  list.sort((a, b) => a[0] - b[0]);
  const seeds = [];
  for (const q of list) {
    if (seeds.length >= o.keep) break;
    if (Math.abs(Math.atan((q[3] - S.H / 2) / q[2]) / RAD) > o.tilt) continue;
    if (o.pitch && Math.abs(Math.atan((q[3] - S.H / 2) / q[2]) / RAD - o.pitch[0]) > o.pitch[1]) continue;
    const fov = 2 * Math.atan(S.W / 2 / q[2]) / RAD;
    if (seeds.some(p => Math.abs((p[1] - q[1] + 540) % 360 - 180) < Math.max(.6, fov * .03) && Math.abs(Math.log(p[2] / q[2])) < .12)) continue;
    seeds.push(q);
  }
  // Pitch from the height of the horizon in the picture.
  const out = seeds.map(q => refine({ yaw: q[1], pitch: Math.atan((q[3] - S.H / 2) / q[2]) / RAD, roll: Math.atan(q[4]) / RAD, f: q[2] }, S, X, o, fr)).filter(q => !o.yaw || apart(q.yaw, o.yaw[0]) <= o.yaw[1] + 1).sort((a, b) => a.cost - b.cost);
  return out.length ? { best: out[0], all: out, o } : null;
}
/* The green checks. Limits were set on one half of the photos and on wrong places, then left alone. */
const LIMITS = { far: .5, relief: 2, rms: 1.3, strength: 3.5, weak: 3, cost: .06, over: .03, margin: .01, times: 1.5, drift: 1 };
/* The wider the lens, the more degrees each pixel covers, so the same gap in pixels proves less. Beyond WIDE the limits get stricter in proportion. */
const WIDE = WIDTH / 2 / Math.tan(40 * RAD);      // focal length of an 80 degree lens, px; the limits were set on lenses up to there
const wider = J => Math.max(1, WIDE / J.pose.f);
function checks(J) {
  const L = LIMITS, k = wider(J);
  return {
    ridge: J.far >= L.far && J.relief >= L.relief,                                       // enough far ridge, and not a straight line
    close: J.rms <= L.rms / k && J.over <= L.over && (k === 1 || J.cost <= GUIDED.cost / k) && (J.strength >= L.strength * k || J.strength >= L.weak * k && J.cost <= L.cost / k),   // the two lines nearly overlap, for the relief they have
    clear: J.rival >= J.cost + L.margin && J.strength >= J.rivalStrength * L.times       // no other direction makes nearly as good a case
  };
}
// Steady: the same answer again from slightly shifted, darker and brighter versions of the picture. Stands in for several camera frames.
function steady(px, w, h, X, options, J) {
  const cut = .04, W = Math.round(w * (1 - cut)), H = Math.round(h * (1 - cut));
  return [[0, 0, .88], [w - W, h - H, 1.1]].every(([x0, y0, gain]) => {
    const q = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = ((y + y0) * w + x + x0) * 4; q[a] = px[b] * gain; q[a + 1] = px[b + 1] * gain; q[a + 2] = px[b + 2] * gain; q[a + 3] = 255; }
    // The crop moves the picture centre, so its direction moves by a known amount.
    const img = shrink(q, W, H), cutRow = J.above && Float32Array.from({ length: img.W }, (_, x) => (J.above[Math.min(J.S.W - 1, Math.round((x / img.W * W + x0) / w * J.S.W))] * h / J.S.H - y0) * img.H / H), S0 = skylineOf(img, J.mode, cutRow), S = J.lifted && lift(S0) || S0, M = match(S, X, options), shift = Math.atan((x0 + W / 2 - w / 2) / (J.pose.f * Math.max(w, h) / Math.max(J.S.W, J.S.H))) / RAD;
    return !!M && apart(M.best.yaw, J.pose.yaw + shift) < LIMITS.drift;
  });
}
/* Limits for a search narrowed by the phone's compass and tilt. Set on the first half of the photos, then left alone.
   The strength asked for rises with the cost, and the gap between the lines, so a rough fit needs a very distinctive ridge. */
const GUIDED = { compass: 40, pitch: 4, roll: 5, fits: .9, cost: .1, relief: 1.3, rms: 1.3, strength: 2.7, rise: 20, from: .07, rough: 2.5, fine: .5, over: .03, margin: .01, times: 1.4, veto: .03, tiltOff: 6, tilt: 2 };
// A phone knows up from down to about 2 degrees. An answer that needs more than that, in height or in tilt, has to fit better.
const tilted = (J, s) => s && s.pitch != null ? Math.max(Math.abs(J.pose.pitch - s.pitch), Math.abs(J.pose.roll - (s.roll || 0))) : 0;
const doubt = (J, s) => 1 + Math.max(0, tilted(J, s) - GUIDED.tilt) / 2;
function guidedChecks(J, blind, sensor) {
  const L = GUIDED, k = wider(J);
  return {
    ridge: J.fits >= L.fits && J.allRelief >= L.relief,
    close: J.allRms <= L.rms / k && J.cost <= L.cost / k / doubt(J, sensor) && J.over <= L.over && J.allStrength >= k * (L.strength + L.rise * Math.max(0, J.cost - L.from) + L.rough * Math.max(0, J.allRms - L.fine)),
    // No other direction near the compass makes as good a case, and the full circle does not clearly prefer another one.
    clear: J.rival >= J.cost + L.margin && J.allStrength >= J.rivalAll * L.times && !(apart(blind.pose.yaw, J.pose.yaw) > 5 && blind.cost < J.cost - L.veto)
  };
}
function blindGreen(px, w, h, X, options) {
  const J = recognise(px, w, h, X, options), c = checks(J); J.checks = c;
  c.steady = c.ridge && c.close && c.clear ? steady(px, w, h, X, options, J) : null; J.green = c.steady === true; J.guided = false;
  return J;
}
/* options.sensor = { yaw, pitch, roll } in degrees, yaw from true north. Without pitch and roll only the direction is narrowed.
   The full circle is always searched with the strict limits, so a bad compass cannot stop a clear match. */
function green(px, w, h, X, options) {
  const { sensor, ...free } = options, B = blindGreen(px, w, h, X, free);
  if (!sensor || B.green) {
    if (tilted(B, sensor) > GUIDED.tiltOff) { B.green = false; B.checks.clear = false; }
    return B;
  }
  const o = { ...free, yaw: [sensor.yaw, GUIDED.compass], pitch: sensor.pitch == null ? null : [sensor.pitch, GUIDED.pitch], roll: sensor.roll == null ? null : [sensor.roll, GUIDED.roll] }, J = recognise(px, w, h, X, o);
  if (!J) return B;
  const c = guidedChecks(J, B, sensor); J.checks = c; J.guided = true;
  c.steady = c.ridge && c.close && c.clear ? steady(px, w, h, X, o, J) : null; J.green = c.steady === true;
  return J;
}
// Reads the picture in the three ways, fits each, keeps the one that agrees best with the terrain.
function recognise(px, w, h, X, options) {
  const img = shrink(px, w, h); let top = null; const tried = [], first = [];
  const read = (S, mode, above, lifted = false) => {
    if (tried.some(l => { let n = 0; for (let x = 0; x < S.W; x++) n += Math.abs(l[x] - S.line[x]) < 2; return n > .95 * S.W; })) return;
    tried.push(S.line); const M = match(S, X, options); if (!M) return;
    const J = judge(S, X, M); J.S = S; J.mode = mode; J.above = above; J.lifted = lifted;
    if (!top || J.cost < top.cost) top = J;
  };
  for (const mode of [0, 1, 2]) { const S = skylineOf(img, mode); first.push(S); read(S, mode, null); }
  for (const mode of [0, 2]) { if (top && top.cost <= DEEPER.cost) break; const F = lift(first[mode]); if (F) read(F, mode, null, true); }
  // Clouds and sun glare can be stronger than a hazy ridge. If nothing fits well yet, look again below the line just found.
  let S = first[0];
  for (let k = 0; k < DEEPER.passes && (!top || top.cost > DEEPER.cost); k++) {
    const above = below(S, S.line); S = skylineOf(img, 0, above);
    let sure = 0; for (let x = 0; x < S.W; x++) sure += S.sure[x] > .5; if (sure < .6 * S.W) break;
    read(S, 0, above);
    const F = lift(S); if (F) read(F, 0, above, true);
  }
  return top;
}
const DEEPER = { passes: 4, cost: .06, gap: .03 };
// The rows that a second look may not use: everything down to a little below the line.
function below(S, line) {
  const a = new Float32Array(S.W), n = 6; for (let x = 0; x < S.W; x++) { let m = 0; for (let k = Math.max(0, x - n); k <= Math.min(S.W - 1, x + n); k++) m = Math.max(m, line[k]); a[x] = Math.min(S.H - 8, m + DEEPER.gap * S.H); } return a;
}
const apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);

/* The numbers behind the green checks for the best pose. */
function measure(S, X, M, P) {
  const G = gaps(P, S, X, M.o, buffer(M.o.points + 1)), fov = 2 * Math.atan(S.W / 2 / P.f) / RAD;
  let seen = 0, over = 0, on = 0, n = 0, rms = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; const fit = new Uint8Array(G.n);
  for (let i = 0; i < G.n; i++) {
    if (G.s[i] > .5) seen++;
    if (G.g[i] > 3 * G.t[i]) over++;                 // terrain expected where the photo shows sky
    if (Math.abs(G.g[i]) >= 2 * G.t[i] || G.s[i] <= .5) continue;
    fit[i] = 1; on++;
    if (G.t[i] > 2 * M.o.tol) continue;            // near ground fits too easily to prove anything
    fit[i] = 2; n++; rms += G.g[i] ** 2; sx += G.x[i]; sy += G.y[i]; sxx += G.x[i] ** 2; sxy += G.x[i] * G.y[i];
  }
  // Relief: how far the fitted far ridge departs from a straight line. A straight ridge fits anywhere.
  let wn = 0, wx = 0, wy = 0, wxx = 0, wxy = 0, wr = 0, wh = 0, an = 0;
  for (let i = 0; i < G.n; i++) if (fit[i]) { const w = (M.o.tol / G.t[i]) ** 2; an++; wn += w; wx += w * G.x[i]; wy += w * G.y[i]; wxx += w * G.x[i] ** 2; wxy += w * G.x[i] * G.y[i]; wr += w * G.g[i] ** 2; }
  { const D = wn * wxx - wx * wx, m = D > 0 ? (wn * wxy - wx * wy) / D : 0, c = wn ? (wy - m * wx) / wn : 0; for (let i = 0; i < G.n; i++) if (fit[i]) wh += (M.o.tol / G.t[i]) ** 2 * (G.y[i] - c - m * G.x[i]) ** 2; }
  const allRms = Math.sqrt(wr / Math.max(1e-6, an)), allRelief = Math.sqrt(wh / Math.max(1e-6, an));   // in far-ground pixels
  const D = n * sxx - sx * sx, m = D > 0 ? (n * sxy - sx * sy) / D : 0, c = n ? (sy - m * sx) / n : 0; let rel = 0;
  for (let i = 0; i < G.n; i++) if (fit[i] === 2) rel += (G.y[i] - c - m * G.x[i]) ** 2;
  const r = Math.sqrt(rms / Math.max(1, n)), h = Math.sqrt(rel / Math.max(1, n));
  return { pose: P, fov, clear: seen / G.n, far: n / G.n, fits: on / G.n, rms: r, relief: h, strength: h / Math.max(r, .5), over: over / G.n, cost: P.cost, allRms, allRelief, allStrength: allRelief / Math.max(allRms, .5), G, fit };
}
function judge(S, X, M) {
  const J = measure(S, X, M, M.best), gap = Math.max(1.5, J.fov * .06), others = M.all.filter(q => apart(q.yaw, J.pose.yaw) > gap);
  J.rival = others.length ? others[0].cost : 1; J.rivalYaw = others.length ? others[0].yaw : null;
  // Strongest case that can be made for any other direction.
  J.rivalStrength = Math.max(0, ...others.slice(0, 25).map(q => { const m = measure(S, X, M, q); return m.far >= .4 && m.over <= LIMITS.over ? m.strength : 0; }));
  J.rivalAll = Math.max(0, ...others.slice(0, 25).map(q => { const m = measure(S, X, M, q); return m.fits >= .5 && m.over <= LIMITS.over ? m.allStrength : 0; }));
  return J;
}
/* A person drew the ridge roughly. The drawing only says which edge is meant; the exact line is read from the picture close to it.
   points: [x, y] in the pixels of the given picture. Every limit of a normal match still applies, and the limits of the guided search apply to the full circle too.
   Tried on the 16 sample photos with imitated drawings (tests/sketch.js). */
const HAND = { reach: .08, span: .4, times: 1.6, margin: .02 };
function handLine(points, w, h, img) {
  const k = img.W / w, line = new Float32Array(img.W).fill(NaN), p = points.map(q => [q[0] * k, q[1] * k]);
  // Where the finger went back over itself, the later stroke counts.
  for (let i = 0; i + 1 < p.length; i++) { const [a, b] = p[i][0] <= p[i + 1][0] ? [p[i], p[i + 1]] : [p[i + 1], p[i]]; for (let x = Math.max(0, Math.ceil(a[0])); x <= Math.min(img.W - 1, b[0]); x++) line[x] = a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0); }
  let from = 0, to = img.W - 1; while (from < to && !(line[from] === line[from])) from++; while (to > from && !(line[to] === line[to])) to--;
  for (let x = from + 1; x <= to; x++) if (!(line[x] === line[x])) line[x] = line[x - 1];
  for (let x = from; x <= to; x++) line[x] = Math.max(3, Math.min(img.H - 4, line[x]));
  return { line, from, to, reach: HAND.reach * Math.max(img.W, img.H) };
}
function sketched(px, w, h, X, options, points) {
  const { sensor, ...free } = options, img = shrink(px, w, h), hand = handLine(points, w, h, img);
  if (hand.to - hand.from < HAND.span * img.W) return null;
  // The picture is read in a few ways along the drawing; the terrain decides which one makes sense.
  const lines = [[3, 1], [3, .55], [0, 1]].map(([mode, k]) => skylineOf(img, mode, null, { ...hand, reach: hand.reach * k }));
  const fit = o => { let top = null; for (const S of lines) { const R = match(S, X, o); if (!R || top && R.best.cost >= top.cost) continue; top = judge(S, X, R); top.S = S; } return top; }, B = fit(free); if (!B) return null;
  // A drawing is one picture and one line, so the answer has to beat every other direction by more than usual.
  const settle = (J, c) => { c.close = c.close && J.cost <= GUIDED.cost / doubt(J, sensor) && J.fits >= GUIDED.fits; c.clear = c.clear && J.rival >= J.cost + HAND.margin && J.allStrength >= J.rivalAll * HAND.times; J.checks = c; J.green = c.ridge && c.close && c.clear; return J; };
  settle(B, checks(B)); B.guided = false;
  if (tilted(B, sensor) > GUIDED.tiltOff) B.green = B.checks.clear = false;
  if (B.green || !sensor) return B;
  const J = fit({ ...free, yaw: [sensor.yaw, GUIDED.compass], pitch: sensor.pitch == null ? null : [sensor.pitch, GUIDED.pitch], roll: sensor.roll == null ? null : [sensor.roll, GUIDED.roll] }); if (!J) return B;
  J.guided = true; return settle(J, guidedChecks(J, B, sensor));
}
const api = { sketched, handLine, HAND, lift, green, checks, guidedChecks, GUIDED, steady, LIMITS, recognise, shrink, skylineOf, expected, match, judge, gaps, project, refine, buffer, OPTIONS, RAD, apart, WIDTH };
if (typeof module !== 'undefined') module.exports = api; else window.Match = api;
}
