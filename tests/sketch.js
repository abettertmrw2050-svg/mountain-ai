// A ridge drawn by hand, on the real sample photos. The drawings are imitated: nine points along the true ridge, each off by 1 to 3% of the width.
// A release stops if fewer drawings lead to a match than before, or if a drawing ever confirms a wrong place or direction.
const fs = require('fs'), os = require('os'), { execFileSync, fork } = require('child_process'), S = __dirname + '/../site/';
const LEAST = 38, MOST_WRONG = 0;      // measured on 29 December 2026; never change them to get a release out
const LENS = JSON.parse(fs.readFileSync(S + 'live.js', 'utf8').match(/const FOV = (\[.*?\])/)[1]);      // the lenses the live view allows for
const samples = JSON.parse(fs.readFileSync(S + 'samples.json'));
// Which way each photo looks: [yaw, pitch, roll, f]. From the matcher, and looked at by eye for the photos it is not sure of by itself (2, 6, 10, 14, 15).
const POSES = [[149.2, -2.19, -0.19, 371.9], [197.8, 4.36, 0.18, 418.3], [330.4, -2.59, 0.63, 331.2], [359.7, 1.12, -2.49, 385.4], [209.7, 0.63, -0.58, 371.9], [71.4, -8.66, -1.00, 371.9], [14.8, 0.89, 1.06, 377.7], [177.5, -3.90, -2.41, 374.8], [118.2, 1.15, 0.24, 322.4], [230.1, 0.60, 0.37, 454.3], [78.1, 1.56, -1.11, 371.9], [86.5, 6.41, 0.96, 359.9], [254.9, -6.48, -2.32, 405.6], [243.2, -0.73, 5.88, 356.6], [182.6, -5.42, -0.39, 371.9], [173.0, -13.61, -3.01, 364.7]];
if (process.send) (async () => {
  const E = require(S + 'engine.js'), M = require(S + 'match.js'), [part, parts] = process.argv.slice(2).map(Number);
  let seed = 77 + part; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, normal = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const T = new E.Terrain(async n => { const b = fs.readFileSync(S + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, JSON.parse(fs.readFileSync(S + 'index.json'))); await T.start();
  const picture = f => { const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number); return { w, h, px: new Uint8ClampedArray(execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e9 })) }; };
  for (const s of samples) { await T.around(s.lat, s.lon); s.X = M.expected(await E.trace(T, s.lat, s.lon), E.RAYS); }
  const drawing = (X, P, w, h, off) => {
    const line = [], at = b => X.a[Math.round(((b % 360 + 360) % 360) / 360 * X.rays) % X.rays]; for (let b = P.yaw - 50; b <= P.yaw + 50; b += .1) { const q = at(b) === at(b) && M.project({ ...P, f: P.f / M.WIDTH * Math.max(w, h) }, w, h, b, at(b)); if (q && q[0] > 0 && q[0] < w) line.push(q); }
    const span = .7 + .3 * rnd(), x0 = w * (1 - span) * rnd(); return Array.from({ length: 9 }, (_, i) => { const x = x0 + w * span * i / 8, near = line.reduce((a, q) => Math.abs(q[0] - x) < Math.abs(a[0] - x) ? q : a); return [x, near[1] + normal() * off * w]; });
  };
  for (let i = part; i < samples.length; i += parts) {
    const s = samples[i], p = picture(S + s.file), [yaw, pitch, roll, f] = POSES[i], P = { yaw, pitch, roll, f }, out = { title: s.title, right: 0, tries: 0, wrong: 0, wrongTries: 0 };
    const look = (X, turn, off) => { const J = M.sketched(p.px, p.w, p.h, X, { fov: LENS, sensor: { yaw: yaw + turn, pitch: pitch + .6, roll: roll + .5 } }, drawing(s.X, P, p.w, p.h, off)); return J && J.green ? J.pose.yaw : null; };
    for (const off of [.01, .015, .02, .03]) { const y = look(s.X, 12, off); out.tries++; if (y != null) M.apart(y, yaw) < 2 ? out.right++ : out.wrong++; }
    samples.forEach((q, j) => { if (Math.abs(q.lat - s.lat) + Math.abs(q.lon - s.lon) > .02) { out.wrongTries++; if (look(q.X, (i + j) % 3 * 120, .015) != null) out.wrong++; } });
    process.send(out);
  }
  process.exit();
})();
else {
  const n = Math.min(4, os.cpus().length), all = []; let left = n, broke = false;
  for (let i = 0; i < n; i++) fork(__filename, [i, n]).on('message', m => all.push(m)).on('exit', c => {
    broke = broke || c !== 0; if (--left) return; const sum = k => all.reduce((a, r) => a + r[k], 0);
    for (const r of all.sort((a, b) => a.title < b.title ? -1 : 1)) console.log(r.title.padEnd(36), `${r.right} of ${r.tries} drawings matched, ${r.wrong} wrong`);
    const ok = !broke && all.length === samples.length && sum('right') >= LEAST && sum('wrong') <= MOST_WRONG;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${sum('right')} of ${sum('tries')} drawings matched (at least ${LEAST}), ${sum('wrong')} wrong answers, ${sum('wrongTries')} tries at wrong places (at most ${MOST_WRONG})`); process.exit(ok ? 0 : 1);
  });
}
