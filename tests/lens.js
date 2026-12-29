// The live view with every lens a phone may use, from normal (60 degrees along the longer side) to extra-wide (105).
// Upright pictures are painted from the terrain itself, so the right answer is known exactly. A release stops if a right place is missed too often, or if a wrong place is ever confirmed.
const fs = require('fs'), os = require('os'), { fork } = require('child_process'), S = __dirname + '/../site/';
const LEAST = 18, MOST_WRONG = 0;      // 20 measured on 29 December 2026; never change them to get a release out
const FOV = JSON.parse(fs.readFileSync(S + 'live.js', 'utf8').match(/const FOV = (\[.*?\])/)[1]);
const PLACES = [[41.808, 13.789], [41.764, 13.94], [42.002, 13.93], [41.72, 13.61]];      // Pescasseroli, Civitella Alfedena, Scanno side, Sora
const LENSES = [60, 80, 97, 105], W = 360, H = 640;
if (process.send) (async () => {
  const E = require(S + 'engine.js'), M = require(S + 'match.js'), [part, parts] = process.argv.slice(2).map(Number), RAD = M.RAD;
  const T = new E.Terrain(async n => { const b = fs.readFileSync(S + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, JSON.parse(fs.readFileSync(S + 'index.json'))); await T.start();
  const X = []; for (const [lat, lon] of PLACES) { await T.around(lat, lon); X.push(M.expected(await E.trace(T, lat, lon), E.RAYS)); }
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // Blue sky over brown land, with grain. The edge has the small errors that trees and a rough position cause.
  const paint = (X, P) => {
    const px = new Uint8ClampedArray(W * H * 4), top = new Float32Array(W).fill(H), half = 45; let last = null, bump = 0;
    for (let b = P.yaw - half; b <= P.yaw + half; b += .04) { const a = X.a[Math.round(((b % 360 + 360) % 360) / 360 * X.rays) % X.rays], q = a === a && M.project(P, W, H, b, a); if (!q) { last = null; continue; } if (last) for (let x = Math.max(0, Math.ceil(last[0])); x <= Math.min(W - 1, q[0]); x++) top[x] = last[1] + (q[1] - last[1]) * (x - last[0]) / Math.max(1e-6, q[0] - last[0]); last = q; }
    for (let x = 0; x < W; x++) { bump = .9 * bump + (rnd() - .5) * .8; const e = top[x] + bump; for (let y = 0; y < H; y++) { const k = Math.max(0, Math.min(1, y - e + .5)), n = (rnd() - .5) * 8, i = (y * W + x) * 4, s = y / H * 60; px[i] = 70 + s + (85 - 70 - s) * k + n; px[i + 1] = 120 + s + (75 - 120 - s) * k + n; px[i + 2] = 200 + s * .5 + (60 - 200 - s * .5) * k + n; px[i + 3] = 255; } }
    return px;
  };
  let k = 0;
  for (let i = 0; i < PLACES.length; i++) for (const lens of LENSES) for (const yaw of [95, 275]) {
    const mine = k++ % parts === part, P = { yaw, pitch: 4, roll: 1, f: H / 2 / Math.tan(lens / 2 * RAD) }, px = paint(X[i], P); if (!mine) continue;
    const look = (X, turn) => M.green(px, W, H, X, { fov: FOV, sensor: { yaw: yaw + turn, pitch: 4.8, roll: .4 } }), J = look(X[i], 8), out = { lens, right: 0, wrong: 0, tries: 1 };
    if (J && J.green) M.apart(J.pose.yaw, yaw) < 2 ? out.right++ : out.wrong++;
    const j = (i + 1 + k % 3) % PLACES.length; const Q = look(X[j], k % 3 * 120); out.tries++; if (Q && Q.green) out.wrong++;
    process.send(out);
  }
  process.exit();
})();
else {
  const n = Math.min(4, os.cpus().length), all = []; let left = n, broke = false;
  for (let i = 0; i < n; i++) fork(__filename, [i, n]).on('message', m => all.push(m)).on('exit', c => {
    broke = broke || c !== 0; if (--left) return; const sum = (k, l = all) => l.reduce((a, r) => a + r[k], 0);
    for (const lens of LENSES) { const l = all.filter(r => r.lens === lens); console.log(`lens ${lens} degrees`.padEnd(20), `${sum('right', l)} of ${l.length} recognised, ${sum('wrong', l)} wrong`); }
    const ok = !broke && all.length === PLACES.length * LENSES.length * 2 && sum('right') >= LEAST && sum('wrong') <= MOST_WRONG;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${sum('right')} of ${all.length} pictures recognised (at least ${LEAST}), ${sum('wrong')} wrong answers in ${sum('tries')} tries (at most ${MOST_WRONG})`); process.exit(ok ? 0 : 1);
  });
}
