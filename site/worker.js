// Terrain and ridge matching, away from the page so that the camera view stays smooth.
self.window = self;
importScripts('engine.js', 'match.js', 'check.js');
const E = self.Engine, M = self.Match, C = self.Check;
const load = async n => { const r = await fetch(n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); };
const json = async n => JSON.parse(new TextDecoder().decode(await load(n)));
let T, peaks, X = null, job = 0, started = null;
const start = () => started = started || (async () => { const index = await json('index.json'); peaks = await json('peaks.json'); T = new E.Terrain(load, index); await T.start(); })().catch(e => { started = null; throw e; });
let queue = Promise.resolve();

/* How far a top stands out on the skyline: the smaller of the drops on its two sides, degrees. 0 when the summit is not on the skyline. */
function stands(p) {
  const n = X.rays, at = i => X.a[(i % n + n) % n], step = 360 / n, c = Math.round(p.bearing / step), w = Math.round(.35 / step); let k = c;
  for (let i = c - w; i <= c + w; i++) if (at(i) > at(k)) k = i;
  if (!(Math.abs(at(c) - p.angle) < .15) || p.angle < at(k) - .15) return 0;
  const side = d => { let low = 0; for (let i = k, m = 0; m < 20 / step; i += d, m++) { const a = at(i); if (!(a <= at(k) + .01)) break; low = Math.max(low, at(k) - a); } return low; };
  return Math.min(side(-1), side(1));
}
async function place({ lat, lon, id }) {
  job = id; X = null; await start();
  await T.around(lat, lon, (n, all) => postMessage({ step: 'terrain', id, part: n / all * .6 }));
  const V = await E.trace(T, lat, lon, p => postMessage({ step: 'terrain', id, part: .6 + p * .4 }));
  X = M.expected(V, E.RAYS);
  const list = [];
  for (const p of E.visible(V, peaks, T)) {
    // Far tops that barely show are left out: the name would seem to belong to the nearer hill beside them.
    if (!p.name || (p.distance > 80000 && p.size < .3) || (p.distance > 15000 && p.size < .2)) continue;
    const s = stands(p); list.push({ id: p.id, name: p.name, height: p.height, approx: p.approx, distance: p.distance, bearing: p.bearing, angle: p.angle, behind: p.behind, main: p.main && { height: p.main.height, approx: p.main.approx }, ridge: s > 0, size: Math.max(p.size, s) });
  }
  postMessage({ step: 'ready', id, a: X.a, d: X.d, peaks: list });
}
function frame(q) {
  if (!X || q.place !== job) return postMessage({ step: 'result', id: q.id, kind: 'none' });
  const px = new Uint8ClampedArray(q.px), t0 = performance.now();
  // A first reading to show at once: of two ways to read the picture, the one with the clearer edge.
  if (!q.expect && !q.points) { const img = M.shrink(px, q.w, q.h), clear = S => S.sure.reduce((a, b) => a + b, 0), a = M.skylineOf(img), b = M.skylineOf(img, 2), S = clear(b) > clear(a) * 1.05 ? b : a; postMessage({ step: 'line', id: q.id, line: S.line, W: S.W, H: S.H }); }
  let J, verdict, green = false;
  if (q.points) { J = M.sketched(px, q.w, q.h, X, { fov: q.fov, sensor: q.sensor || undefined }, q.points); green = !!J && J.green; verdict = green ? 'green' : 'none'; }
  else if (q.expect) { const r = C.check(px, q.w, q.h, X, q.expect, q.drawn); J = r.J; verdict = r.verdict; }
  else { J = M.green(px, q.w, q.h, X, { fov: q.fov, sensor: q.sensor || undefined }); green = !!J && J.green; verdict = green ? 'green' : 'none'; }
  const points = []; if (J && (green || q.points || verdict === 'fix' || verdict === 'flat')) for (let i = 0; i < J.G.n; i++) points.push([J.G.b[i], J.fit[i] > 0]);
  postMessage({ step: 'result', id: q.id, kind: q.points ? 'sketch' : q.expect ? 'check' : 'search', verdict, points, line: !q.expect && !q.points && J ? J.S.line : null, pose: J && J.pose, guided: !!(J && J.guided),
    numbers: J && { cost: +J.cost.toFixed(3), fits: +J.fits.toFixed(2), rms: +J.allRms.toFixed(2), relief: +J.allRelief.toFixed(1), strength: +J.allStrength.toFixed(1) }, checks: J && J.checks, ms: Math.round(performance.now() - t0) });
}
onmessage = ({ data: q }) => {
  queue = queue.then(() => q.type === 'place' ? place(q) : frame(q)).catch(e => postMessage({ step: 'error', type: q.type, id: q.id, text: String(e && e.message || e) }));
};
