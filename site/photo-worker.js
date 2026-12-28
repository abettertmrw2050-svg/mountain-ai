// Runs the terrain and the ridge matcher away from the page, so the screen stays responsive.
self.window = self;
importScripts('engine.js', 'match.js');
const E = self.Engine, M = self.Match;
const load = async n => { const r = await fetch(n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); };
const json = async n => JSON.parse(new TextDecoder().decode(await load(n)));
let T, peaks;
const ready = (async () => { const index = await json('index.json'); peaks = await json('peaks.json'); T = new E.Terrain(load, index); await T.start(); })();

onmessage = async ({ data: q }) => {
  try {
    await ready;
    const say = (step, more) => postMessage({ run: q.run, step, ...more }), px = new Uint8ClampedArray(q.px), t0 = performance.now();
    // First reading of the picture, shown while the terrain loads.
    const first = M.skylineOf(M.shrink(px, q.w, q.h)); say('line', { line: first.line, W: first.W, H: first.H });
    await T.around(q.lat, q.lon, (n, all) => say('terrain', { part: n / all })); const t1 = performance.now();
    const V = await E.trace(T, q.lat, q.lon, p => say('trace', { part: p })), X = M.expected(V, E.RAYS), t2 = performance.now();
    say('match');
    const J = M.green(px, q.w, q.h, X, { fov: q.fov, sensor: q.sensor || undefined }), t3 = performance.now(), S = J.S, G = J.G;
    // Names: only peaks in the picture. "On the ridge" means the summit sits on the part of the skyline that fits.
    const names = [];
    // Far tops that barely show are left out: the name would seem to belong to the nearer hill beside them.
    for (const p of E.visible(V, peaks, T)) {
      if (!p.name || (p.distance > 80000 && p.size < .3) || (p.distance > 15000 && p.size < .2) || Math.abs(M.apart(p.bearing, J.pose.yaw)) > J.fov / 2 + 2) continue;
      const at = M.project(J.pose, S.W, S.H, p.bearing, p.angle); if (!at || at[0] < 4 || at[0] > S.W - 4) continue;
      let near = 0, ok = 0, gap = 1e9;
      for (let i = 0; i < G.n; i++) { const d = Math.abs(G.x[i] - at[0]); if (d < 14) { near++; ok += J.fit[i] > 0; gap = Math.min(gap, Math.hypot(d, G.y[i] - at[1])); } }
      // Rank: how far the top stands out on the ridge in this picture, or its known prominence if that is larger.
      let stands = 0;
      if (gap < 4) {
        let k = 0; for (let i = 0; i < G.n; i++) if (Math.abs(G.x[i] - at[0]) < 6 && (Math.abs(G.x[k] - at[0]) >= 6 || G.y[i] < G.y[k])) k = i;
        const side = d => { let low = 0, i = k; while (i >= 0 && i < G.n && G.y[i] >= G.y[k] - .5) { low = Math.max(low, G.y[i] - G.y[k]); i += d; } return low; };
        if (at[1] < G.y[k] + 2.5) stands = Math.min(side(-1), side(1)) / J.pose.f / M.RAD + p.height * 1e-6;
      }
      names.push({ name: p.name, height: p.height, approx: p.approx, distance: p.distance, size: Math.max(p.size, stands), x: at[0], y: at[1], ridge: gap < 4, sure: near > 0 && ok / near >= .7 });
    }
    say('done', { green: J.green, checks: J.checks, W: S.W, H: S.H, line: S.line, x: G.x.slice(0, G.n), y: G.y.slice(0, G.n), fit: J.fit, names, yaw: J.pose.yaw, fov: J.fov,
      guided: J.guided, numbers: J.guided ? { far: J.fits, relief: J.allRelief, rms: J.allRms, strength: J.allStrength, rival: J.rivalAll } : { far: J.far, relief: J.relief, rms: J.rms, strength: J.strength, rival: J.rivalStrength }, times: { load: t1 - t0, trace: t2 - t1, match: t3 - t2 } });
  } catch (e) { postMessage({ run: q.run, step: 'error', text: String(e.message || e) }); }
};
