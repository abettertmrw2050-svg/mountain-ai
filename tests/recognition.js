// The matcher against real sample photos, with the right place and with wrong places and directions.
// A release stops if fewer photos are recognised than before, or if a wrong place or direction is ever confirmed.
const fs = require('fs'), os = require('os'), { execFileSync, fork } = require('child_process'), S = __dirname + '/../site/';
const LEAST = 11, MOST_WRONG = 0;      // measured on 28 December 2026; raise LEAST when the matcher improves, never lower it to get a release out
const samples = JSON.parse(fs.readFileSync(S + 'samples.json'));
if (process.send) (async () => {
  const E = require(S + 'engine.js'), M = require(S + 'match.js'), C = require(S + 'check.js'), [part, parts] = process.argv.slice(2).map(Number);
  const T = new E.Terrain(async n => { const b = fs.readFileSync(S + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, JSON.parse(fs.readFileSync(S + 'index.json'))); await T.start();
  const picture = f => { const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number); return { w, h, px: new Uint8ClampedArray(execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e9 })) }; };
  for (const s of samples) { await T.around(s.lat, s.lon); s.X = M.expected(await E.trace(T, s.lat, s.lon), E.RAYS); }
  for (const s of samples.filter((x, i) => i % parts === part)) {
    const p = picture(S + s.file), J = M.green(p.px, p.w, p.h, s.X, { fov: s.fov, sensor: s.sensor }), out = { title: s.title, green: J.green, cost: J.cost, yaw: J.pose.yaw, tries: 0, wrong: 0 };
    if (J.green) {
      const look = (X, turn) => C.check(p.px, p.w, p.h, X, { ...J.pose, yaw: J.pose.yaw + turn }).verdict; out.again = look(s.X, 0);
      const no = v => { out.tries++; if (v === 'fix') out.wrong++; };
      for (let a = 20; a < 360; a += 20) no(look(s.X, a));
      for (const q of samples) if (q !== s && Math.abs(q.lat - s.lat) + Math.abs(q.lon - s.lon) > .02) for (let a = 0; a < 360; a += 60) no(look(q.X, a));
    }
    process.send(out);
  }
  process.exit();
})();
else {
  const n = Math.min(4, os.cpus().length), all = []; let left = n, broke = false;
  for (let i = 0; i < n; i++) fork(__filename, [i, n]).on('message', m => all.push(m)).on('exit', c => {
    broke = broke || c !== 0; if (--left) return;
    for (const r of all.sort((a, b) => a.title < b.title ? -1 : 1)) console.log(r.green ? 'green   ' : 'not sure', r.title.padEnd(36), 'cost', r.cost.toFixed(3), 'facing', r.yaw.toFixed(0), r.green ? `second check ${r.again}, ${r.wrong} of ${r.tries} wrong views confirmed` : '');
    const green = all.filter(r => r.green && r.again !== 'miss').length, wrong = all.reduce((a, r) => a + r.wrong, 0), tries = all.reduce((a, r) => a + r.tries, 0), ok = !broke && all.length === samples.length && green >= LEAST && wrong <= MOST_WRONG;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${green} of ${samples.length} photos recognised (at least ${LEAST}), ${wrong} of ${tries} wrong views confirmed (at most ${MOST_WRONG})`); process.exit(ok ? 0 : 1);
  });
}
