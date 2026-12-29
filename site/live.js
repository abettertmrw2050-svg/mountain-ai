{
const $ = id => document.getElementById(id), M = window.Match, K = window.Track, RAD = K.RAD, wrap = K.wrap;
const v = $('v'), over = $('over'), g = over.getContext('2d');
const LANGS = { it: 'Italiano', en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', sv: 'Svenska' }, NS = 'mountain-live-lang';
const FOV = [46, 110];           // longer side of a phone's video picture, degrees. Some phones hand a web page their extra-wide lens, about 100
const FOCAL = M.WIDTH / 2 / Math.tan(35 * RAD);      // a usual main camera, 70 degrees along the longer side; only for the hints
const NORTH = 4;                 // compass north to true north in central Italy, degrees; only a hint, so one value will do
const SIZE = 640;                // longer side of the picture handed to the matcher, px
const LAG = 60;                  // the picture on screen is older than the sensor reading, ms; an estimate
const STILL = 1;                 // the phone counts as still when it turned less than this in 300 ms, degrees
const ASK = 5000;               // without a match for this long, the person is asked to draw the ridge, ms
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get: () => { try { return localStorage.getItem(NS); } catch (e) { return null; } }, set: x => { try { localStorage.setItem(NS, x); } catch (e) {} } };
const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => o[k]), load = async n => { const r = await fetch(n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); };

let code = 'it', W = window.Words.it, L = null, text = {}, about = {}, trails = {};
let stream = null, running = false, began = 0;
let hist = [], abs = null, ios = null, relSeen = false;      // sensor poses, newest last; compass readings
let gps = null, spot = null, ground = null, placeId = 0, placing = false, part = 0, problem = '';
/* What the screen is doing. look: searching or following. stuck: no match in time, asks for a drawing (the search goes on behind it).
   draw, fit, noFit, drawn: the picture is frozen while the person draws, the line is compared, it did not match, or it did. */
let mode = 'look', cold = null, waited = 0, partial = false;
let doubt = null, dim = false;   // why the last picture gave no names; too dark to read a ridge
let lens = '';                   // the name the phone gives its camera, for the test log
let busy = 0, frameId = 0, line = null, tries = 0, lostAt = 0, foundAt = 0, shown = null, sel = null;
const track = new K.Tracker(), log = [];
const note = (what, more = '') => { log.push(((performance.now() - began) / 1000).toFixed(1) + ' s  ' + what + (more ? '  ' + more : '')); if (log.length > 160) log.splice(20, 1); };

/* ---------- words ---------- */
async function speak(to) {
  const d = await load('lang/' + to + '.json'); code = to; W = window.Words[to]; L = d.ui; text = d.text;
  document.documentElement.lang = to; document.title = W.title; $('lang').value = to;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = W[e.dataset.t]; }); document.querySelectorAll('[data-a]').forEach(e => { e.setAttribute('aria-label', W[e.dataset.a]); });
}
for (const [k, n] of Object.entries(LANGS)) { const o = new Option(n, k); o.lang = k; $('lang').append(o); }
$('lang').onchange = async () => { const to = $('lang').value; try { await speak(to); store.set(to); } catch (e) { $('lang').value = code; } };
const facing = a => L.points[Math.round(((a % 360) + 360) % 360 / 45) % 8];

/* ---------- sensors ---------- */
const turn = () => screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
function motion(e, kind) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  const p = K.pose(e.alpha, e.beta, e.gamma, turn()), t = performance.now(), isAbs = kind === 'abs' || e.absolute === true;
  if (typeof e.webkitCompassHeading === 'number' && !(e.webkitCompassAccuracy < 0)) ios = { yaw: (e.webkitCompassHeading + turn() + 360) % 360, t };   // sideways on iPhone is untested
  if (isAbs) abs = { yaw: p.yaw, t };
  // Names follow the gyro-based reading, which does not jump. The compass-based one is used only where nothing else exists.
  if (isAbs && relSeen) return;
  if (!isAbs && !relSeen) { relSeen = true; hist = []; if (track.state !== 'search') lose('sensor changed'); }
  hist.push({ t, p }); while (hist.length > 2 && hist[0].t < t - 900) hist.shift();
}
const newest = () => hist.length ? hist[hist.length - 1] : null;
function poseAt(t) {
  let i = hist.length - 1; if (i < 0) return null; while (i > 0 && hist[i].t > t) i--;
  const a = hist[i], b = hist[i + 1]; if (!b || a.t >= t) return a.p; const u = (t - a.t) / (b.t - a.t), mix = (x, y) => x + wrap(y - x) * u;
  return { yaw: (mix(a.p.yaw, b.p.yaw) + 360) % 360, pitch: mix(a.p.pitch, b.p.pitch), roll: mix(a.p.roll, b.p.roll) };
}
function still() {
  const t = performance.now(), n = newest(); if (!n || t - n.t > 1000) return false;
  return hist.every(h => h.t < t - 300 || Math.hypot(wrap(h.p.yaw - n.p.yaw) * Math.cos(n.p.pitch * RAD), h.p.pitch - n.p.pitch, wrap(h.p.roll - n.p.roll) * .5) < STILL);
}
function compass() { const c = [ios, abs].find(x => x && performance.now() - x.t < 2000); return c ? (c.yaw + NORTH) % 360 : null; }

/* ---------- position and terrain ---------- */
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 111000 * Math.cos(a.lat * RAD));
const inside = p => p.lat > 41.2 && p.lat < 44.5 && p.lon > 9.6 && p.lon < 14.9;
let worker = null;
function hire() { worker = new Worker('worker.js'); worker.onmessage = ({ data }) => hear(data); worker.onerror = e => { note('worker error', e.message || ''); problem = 'fail'; }; }
function moved(c) {
  gps = { lat: c.latitude, lon: c.longitude, near: Math.round(c.accuracy) }; if (problem === 'noFix' || problem === 'outside') problem = '';
  if (!inside(gps)) { problem = 'outside'; return; }
  settle();
}
// Takes a position once it is good enough, and again only after a real move or a much better reading.
function settle() {
  if (!gps || placing || problem === 'outside') return; const t = performance.now() - began;
  if (!spot) { if (gps.near > 25 && t < 8000) return; }
  else { const d = metres(spot, gps); if (!(d > Math.max(40, 1.5 * gps.near) || (gps.near < spot.near * .5 && d > 20))) return; }
  spot = { ...gps }; ground = null; part = 0; placing = true; lose('new place'); note('place', `${spot.lat.toFixed(4)}, ${spot.lon.toFixed(4)} within ${spot.near} m`);
  worker.postMessage({ type: 'place', id: ++placeId, lat: spot.lat, lon: spot.lon });
}

/* ---------- matching ---------- */
const shot = document.createElement('canvas'), sg = shot.getContext('2d', { willReadFrequently: true });
const long = () => Math.max(v.videoWidth, v.videoHeight);
// Is the expected skyline inside the picture? Looking at the sky or at the ground says nothing about the names.
function onView(p) { const w = v.videoWidth * M.WIDTH / long(), h = v.videoHeight * M.WIDTH / long(); let n = 0, all = 0; for (let k = -.8; k <= .81; k += .2) { const b = p.yaw + k * Math.atan(w / 2 / track.f) / RAD, a = ground.a[Math.round(((b % 360 + 360) % 360) / 360 * ground.a.length) % ground.a.length]; all++; const q = a === a && M.project({ ...p, f: track.f }, w, h, b, a); if (q && q[1] > h * .06 && q[1] < h * .94) n++; } return n >= all * .6; }
function look() {
  if (busy || cold || !ground || !v.videoWidth || !still() || document.hidden) return;
  const t = performance.now(), raw = poseAt(t - LAG); if (!raw) return;
  let expect = null, sensor = null;
  if (track.state === 'found') { if (t - lookedAt < 900) return; const p = track.real(raw); if (!onView(p)) return; expect = { ...p, f: track.f }; }
  else { if (Math.abs(raw.pitch) > 25) return; const c = compass(); sensor = c == null ? null : { yaw: c, pitch: raw.pitch, roll: raw.roll }; }
  const k = Math.min(1, SIZE / long()), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k); if (shot.width !== w || shot.height !== h) { shot.width = w; shot.height = h; }
  sg.drawImage(v, 0, 0, w, h); const px = sg.getImageData(0, 0, w, h).data.buffer;
  busy = ++frameId; lookedAt = t; asked = { id: busy, raw, sensor, t, place: placeId };
  worker.postMessage({ type: 'frame', id: busy, place: placeId, px, w, h, fov: FOV, sensor, expect, drawn: expect && track.drawn ? onPicture(expect, w, h) : null }, [px]);
}
let lookedAt = 0, asked = null;
function lose(why) { if (track.state === 'found') { lostAt = performance.now(); note('lost', why); } track.reset(); shown = null; tries = 0; line = null; doubt = null; thaw(); }
function hear(d) {
  if (d.step === 'terrain') { if (d.id === placeId) part = d.part; return; }
  if (d.step === 'ready') { if (d.id !== placeId) return; placing = false; ground = { a: d.a, d: d.d, peaks: d.peaks }; note('terrain ready', d.peaks.length + ' peaks in sight'); return; }
  if (d.step === 'error') { note('error', d.text); if (d.type === 'place') { placing = false; problem = 'fail'; } else busy = 0; return; }
  if (!asked || d.id !== asked.id) return;
  const { raw, sensor, t, place } = asked;
  if (d.step === 'line') { if (place === placeId) { line = { ...d, raw, t }; dim = d.light < (dim ? 55 : 45); } return; }
  busy = 0; if (place !== placeId || !ground) return;
  // A match that arrives while the person is already drawing waits for the drawing as its second opinion.
  if (cold && d.kind !== 'sketch') { if (d.kind === 'search' && d.verdict === 'green' && !track.pending) { track.match(raw, d.pose, d.pose.f, d.points, t); note('GREEN', 'while drawing'); } return; }
  const n = d.numbers ? Object.entries(d.numbers).map(x => x.join(' ')).join(', ') : '';
  if (d.kind === 'sketch') return compared(d, n);
  if (d.kind === 'search') {
    if (track.state === 'found') return; doubt = d.why; if (line && d.line) line = { ...line, line: d.line }; tries++;
    const off = d.pose && sensor ? ', compass off ' + wrap(sensor.yaw - d.pose.yaw).toFixed(0) + ', tilt off ' + (sensor.pitch - d.pose.pitch).toFixed(1) : '';
    note(d.verdict === 'green' ? 'GREEN' : 'not sure', `${d.ms} ms, ${n}, facing ${d.pose ? d.pose.yaw.toFixed(1) : '-'}, view ${d.pose ? (2 * Math.atan(M.WIDTH / 2 / d.pose.f) / RAD).toFixed(0) : '-'}${off}${d.guided ? ', with compass' : ''}, checks ${d.checks ? Object.entries(d.checks).filter(x => x[1]).map(x => x[0]).join('+') || 'none' : '-'}${d.why ? ', ' + d.why : ''}`);
    if (d.verdict === 'green' && track.match(raw, d.pose, d.pose.f, d.points, t) === 'found') { foundAt = performance.now(); shown = { ...track.link, f: track.f }; line = null; tries = 0; thaw(); const p = track.real(raw); note('FOUND', named(p).map(x => x.name).slice(0, 8).join(', ')); if (navigator.vibrate) navigator.vibrate(40); }
  } else if (d.kind === 'check' && track.state === 'found') {
    const before = track.link.yaw, s = track.confirm(d.verdict, raw, d.pose, d.pose && d.pose.f, d.points, t);
    note('check ' + d.verdict, `${d.ms} ms, ${n}${d.pose ? ', drift ' + wrap(d.pose.yaw - raw.yaw - before).toFixed(2) : ''}`);
    if (s !== 'found') { lostAt = performance.now(); shown = null; tries = 0; thaw(); note('lost', 'the ridge no longer fits'); }
  }
}
const inFrame = p => { const half = Math.atan(v.videoWidth * cover() / 2 / focal(track.f)) / RAD, seen = Math.min(half, Math.atan(innerWidth / 2 / focal(track.f)) / RAD); return Math.abs(wrap(p)) < seen; };
const named = pose => ground.peaks.filter(p => track.knows(p.bearing) && inFrame(p.bearing - pose.yaw)).sort((a, b) => b.ridge - a.ridge || b.size - a.size);

/* ---------- picture ---------- */
const cover = () => Math.max(innerWidth / (v.videoWidth || 1), innerHeight / (v.videoHeight || 1));
const focal = f => f / M.WIDTH * long() * cover();
let labels = [], pickedAt = 0;
function ridge(pts, col, wide) { g.lineWidth = wide; g.strokeStyle = col; g.beginPath(); let on = false; for (const p of pts) { if (!p) { on = false; continue; } on ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); on = true; } g.stroke(); }
function paint() {
  if (!running) return; requestAnimationFrame(paint);
  const w = innerWidth, h = innerHeight, r = Math.min(2, devicePixelRatio || 1), t = performance.now();
  if (over.width !== Math.round(w * r) || over.height !== Math.round(h * r)) { over.width = Math.round(w * r); over.height = Math.round(h * r); }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = 'round';
  const raw = cold ? cold.raw : poseAt(t - LAG); if (!raw || !v.videoWidth || (!cold && t - newest().t > 1500)) { place([]); return; }
  if (track.state === 'found' && ground) return found(raw, w, h, t);
  place([]);
  if (cold) drawing(w, h);
  else if (line && mode === 'look') searching(raw, w, h, t);
}
// Bearing and angle seen at a point of a picture taken with pose P: Match.project the other way round.
function sight(P, W, H, x, y) {
  const u = x - W / 2, v = H / 2 - y, r = P.roll * RAD, a = u * Math.cos(r) - v * Math.sin(r), b = u * Math.sin(r) + v * Math.cos(r), p = P.pitch * RAD, z = P.f * Math.cos(p) - b * Math.sin(p);
  return [P.yaw + Math.atan2(a, z) / RAD, Math.atan2(P.f * Math.sin(p) + b * Math.cos(p), Math.hypot(a, z)) / RAD];
}
// While searching: the line the app has read, sweeping across the picture. It stays on the hills when the phone turns.
function searching(raw, w, h, t) {
  const f0 = 200 / Math.tan(32 * RAD), P = { ...line.raw, f: f0 }, Q = { ...raw, f: focal(f0) }, n = line.W, wave = calm || track.state === 'check' ? 1 : Math.min(1, ((t - line.t) % 1400) / 900), pts = [];
  for (let x = 0; x < n * wave; x += 2) {
    pts.push(M.project(Q, w, h, ...sight(P, n, line.H, x, line.line[x])));
  }
  ridge(pts, '#0008', 4.5); ridge(pts, '#fff', 2);
}
function found(raw, w, h, t) {
  // Small corrections glide instead of jumping.
  const k = calm ? 1 : .12; shown.yaw += k * wrap(track.link.yaw - shown.yaw); shown.pitch += k * (track.link.pitch - shown.pitch); shown.roll += k * (track.link.roll - shown.roll); shown.f += k * (track.f - shown.f);
  const p = { ...track.real(raw, shown), f: focal(shown.f) }, n = ground.a.length, half = Math.min(80, Math.atan(Math.hypot(w, h) / 2 / p.f) / RAD), step = 360 / n, sweep = calm ? 1 : Math.min(1, (t - foundAt) / 450), good = [], rest = [];
  const from = Math.floor((p.yaw - half) / step), to = Math.ceil((p.yaw + half) / step);
  for (let i = from; i <= to; i += 3) { const a = ground.a[(i % n + n) % n], q = a === a ? M.project(p, w, h, i * step, a) : null, ok = q && track.knows(i * step) && (i - from) / (to - from) <= sweep; good.push(ok ? q : null); rest.push(ok ? null : q); }
  ridge(rest, '#fffa', 1.5); ridge(good, '#225023', 7); ridge(good, '#4DFF88', 3.5);
  if (sweep < 1) return place([]);
  place(named(p), p, w, h, t);
}
// Names are real buttons, so that they can be tapped and read aloud. The choice is made four times a second, their place every frame.
function place(list, p, w, h, t) {
  if (!list.length) { if (labels.length) { labels.forEach(l => l.e.remove()); labels = []; } return; }
  const at = q => M.project(p, w, h, q.bearing, q.angle), foot = h - $('bar').offsetHeight;
  if (t - pickedAt > 250) {
    pickedAt = t; const old = new Map(labels.map(l => [l.p, l])), keep = [], most = w < 600 ? 5 : 8, used = [];
    // A name that is already there stays ahead of a slightly bigger newcomer.
    const score = q => (q.ridge ? 100 : 0) + q.size * (old.has(q) ? 1.4 : 1);
    for (const q of [...list].sort((a, b) => score(b) - score(a))) {
      if (keep.length >= most) break; const s = at(q); if (!s || s[0] < 6 || s[0] > w - 6 || s[1] < 40 || s[1] > foot - 10) continue;
      let l = old.get(q); if (!l) { const e = document.createElement('button'), b = document.createElement('b'); b.textContent = q.name.split(/ - | \(/)[0]; e.append(b, (q.approx ? '~' : '') + q.height + ' m'); e.onclick = () => open(q); $('names').append(e); l = { p: q, e, w: e.offsetWidth, h: e.offsetHeight, up: 0 }; }
      // up: from the summit to the near edge of the name, px. A top below the skyline gets its name underneath, so that the ridge stays free.
      const x = Math.max(2, Math.min(w - l.w - 2, s[0] - l.w / 2)), top = up => up > 0 ? s[1] - up - l.h : s[1] - up, clash = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      const boxes = up => { const y = top(up); return [[x - 3, y - 3, x + l.w + 3, y + l.h + 3], up > 0 ? [s[0] - 3, y + l.h, s[0] + 3, s[1]] : [s[0] - 3, s[1], s[0] + 3, y]]; };
      const free = up => { const y = top(up), mine = boxes(up); return y > 4 && y + l.h < foot && !used.some(u => mine.some(m => clash(u, m))); };
      const up = [l.up, ...(q.ridge ? [26, 78, 130, 182, 234] : [-18, -70])].find(u => u && free(u)); if (!up) { if (!old.has(q)) l.e.remove(); continue; }
      l.up = up; used.push(...boxes(up)); keep.push(l);
    }
    for (const l of labels) if (!keep.includes(l)) l.e.remove(); labels = keep;
  }
  g.lineWidth = 1.5;
  for (const l of labels) {
    const s = at(l.p); if (!s || s[0] < -20 || s[0] > w + 20) { l.e.style.visibility = 'hidden'; continue; }
    const x = Math.max(2, Math.min(w - l.w - 2, s[0] - l.w / 2)), y = l.up > 0 ? s[1] - l.up - l.h : s[1] - l.up, end = l.up > 0 ? y + l.h : y; l.e.style.visibility = ''; l.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    for (const wide of [4, 1.5]) { g.lineWidth = wide; g.strokeStyle = wide > 2 ? '#225023' : '#fff'; g.beginPath(); g.moveTo(s[0], end); g.lineTo(s[0], s[1]); g.stroke(); }
    g.fillStyle = l.p.ridge ? '#4DFF88' : '#fff'; g.beginPath(); g.arc(s[0], s[1], 4, 0, 7); g.fill(); g.strokeStyle = '#225023'; g.lineWidth = 1.5; g.stroke();
  }
}

/* ---------- what is going on ---------- */
function tell() {
  const say = (a, b = '', p = -1) => { if ($('say').textContent !== a) $('say').textContent = a; if ($('more').textContent !== b) $('more').textContent = b; $('work').hidden = p === -1; $('work').className = p === 'busy' ? 'busy' : ''; $('work').firstChild.style.cssText = p === 'busy' || p < 0 ? '' : `width:${p * 100}%`; };
  const t = performance.now(), n = newest(), raw = cold ? cold.raw : n && n.p;
  acts();
  if (problem) return say(W[problem], problem === 'noPlace' ? W.allow : '');
  if (mode === 'draw') return say(W.drawing, partial ? W.goOn : W.drawingMore);
  if (mode === 'fit') return say(W.fitting, '', 'busy');
  if (mode === 'noFit') return say(...excuse(cold.why === 'flat' ? 'flat' : '', W.noFit, W.fix));      // a faint edge here mostly means that the line runs beside the ridge
  if (!cold && (!n || t - n.t > 2500)) { if (t - began > 4000) return say(W.noMotion, W.allow); }
  if (!spot) return say(W.where, '', 'busy');
  if (!ground) return say(W.terrain, '', part);
  if (track.state === 'found') {
    const p = track.real(raw), k = named(p).length && Math.max(1, labels.length), half = Math.min(.8 * Math.atan(innerWidth / 2 / focal(track.f)) / RAD, 60); let known = 0, all = 0; for (let b = -half; b <= half; b += 2) { all++; known += track.knows(p.yaw + b); }
    if (known < all * .35) return say(W.widen, '', 'busy');
    return say(W.found, k ? fill(k === 1 ? W.one : W.many, { n: k, p: facing(p.yaw) }) : W.zero);
  }
  if (mode === 'stuck') return say(...excuse(doubt, W.stuck, W.stuckMore));
  const rough = spot.near > 60 ? fill(W.rough, { n: spot.near }) : '';
  const tilt = raw && aim(raw); if (tilt) return say(tilt > 0 ? W.up : W.down, W.frame);
  if (track.state === 'check') return say(W.check, still() ? '' : W.still, 'busy');
  if (t - lostAt < 4000 && lostAt) return say(W.lost, still() ? '' : W.still, 'busy');
  if (dim) return say(W.dark, W.darkMore, 'busy');
  const q = closed(); if (q) return say(W.near, why(q), 'busy');
  say(W.search, !still() ? W.still : rough || (tries >= 2 ? W.tip : W.frame), 'busy');
}
let ticker = 0;
function beat() {
  if (cold) return tell();
  const before = track.state; track.tick(performance.now()); if (before === 'found' && track.state !== 'found') { lostAt = performance.now(); shown = null; thaw(); note('lost', 'nothing confirmed the ridge for a while'); }
  settle(); look(); patience(); tell();
}

/* ---------- too closed in ---------- */
/* Woods and houses on a hill close by hide its real outline, and the terrain data knows neither. Where such hills fill the view no answer can be proven,
   so the person hears why, and which way the mountains are far enough. The search goes on all the same. */
const CLOSE = { metres: 1000, share: .6, open: 2500, half: 22 };
const share = (yaw, ok) => { const n = ground.a.length; let all = 0, k = 0; for (let b = yaw - CLOSE.half; b <= yaw + CLOSE.half; b++) { const i = Math.round(((b % 360 + 360) % 360) / 360 * n) % n; all++; k += ok(ground.a[i], ground.d[i]) ? 1 : 0; } return k / all; };
let hemmed = false;              // a little slack, so that the message does not flicker while the compass swings
function closed() {
  const c = heading(); if (!ground || c == null) return hemmed = false, null;
  hemmed = share(c, (a, d) => !(a === a) || d < CLOSE.metres) >= CLOSE.share - (hemmed ? .15 : 0);
  return hemmed ? { to: bestSide() } : null;
}
const heading = () => cold ? cold.sensor && cold.sensor.yaw : compass();
// The open side with the most named tops on the skyline.
function bestSide() {
  if (ground.side !== undefined) return ground.side; let best = null, most = -1;
  for (let b = 0; b < 360; b += 15) { if (share(b, (a, d) => a === a && d > CLOSE.open) < .8) continue; const k = ground.peaks.filter(p => p.ridge && Math.abs(wrap(p.bearing - b)) <= CLOSE.half).length; if (k > most) { most = k; best = b; } }
  return ground.side = best;
}
const why = q => q.to == null ? W.nearMove : fill(W.nearTurn, { p: facing(q.to) });
// What to say when nothing matched: the reason if it is known, otherwise the given words.
function excuse(reason, head, more) {
  const q = closed(), c = heading(), to = ground && bestSide(); if (q) return [W.near, why(q)]; if (dim) return [W.dark, W.darkMore];
  if (reason === 'flat') return [W.flat, to != null && c != null && Math.abs(wrap(to - c)) > 40 ? fill(W.flatTurn, { p: facing(to) }) : W.flatMore];
  return reason === 'faint' ? [W.faint, W.faintMore] : [head, more];
}
// Is the ridge above or below the screen? 1: raise the phone, -1: lower it. Without a compass only the horizon is known.
function aim(raw) {
  const c = compass(), a = ground && c != null ? ground.a[Math.round(c / 360 * ground.a.length) % ground.a.length] : NaN, off = (a === a ? a : 0) - raw.pitch;
  if (Math.abs(raw.pitch) > 25) return raw.pitch > 0 ? -1 : 1; if (!(a === a) || !v.videoWidth) return 0;
  const half = Math.atan(innerHeight / 2 / focal(FOCAL)) / RAD, foot = Math.atan((innerHeight / 2 - $('bar').offsetHeight) / focal(FOCAL)) / RAD;
  return off > half - 2 ? 1 : off < -foot ? -1 : 0;
}

/* ---------- drawing the ridge by hand ---------- */
// Counts the time without a match while the phone looks at the horizon. A first match that waits for its second picture gets a little longer.
let lastBeat = 0;
function patience() {
  const t = performance.now(), dt = Math.min(500, t - lastBeat), n = newest(); lastBeat = t;
  if (mode !== 'look' || track.state === 'found' || !ground || !v.videoWidth || !n || Math.abs(n.p.pitch) > 25) return;
  waited += dt; if (waited >= (track.state === 'check' ? ASK + 3000 : ASK)) { mode = 'stuck'; const q = closed(); note('stuck', q ? 'hills too close, open side ' + (q.to == null ? 'none' : q.to) : 'asked for a drawing'); }
}
function thaw() { mode = 'look'; waited = 0; cold = null; partial = false; $('ice').hidden = true; }
// Holds the picture together with the phone's direction at that moment, so that a moving hand does not matter while drawing.
function freeze() {
  const raw = poseAt(performance.now() - LAG); if (!raw || !v.videoWidth) return false;
  const c = $('ice'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); c.hidden = false;
  const k = compass(); cold = { raw, strokes: [], stroke: [], now: null, read: null, why: null, sensor: k == null ? null : { yaw: k, pitch: raw.pitch, roll: raw.roll } }; mode = 'draw'; partial = false; shut(); note('picture held for drawing'); return true;
}
// Screen to picture, both ways round the crop that fills the screen.
const toPicture = (x, y, k) => [((x - innerWidth / 2) / cover() + v.videoWidth / 2) * k, ((y - innerHeight / 2) / cover() + v.videoHeight / 2) * k];
const toScreen = (x, y) => [(x - v.videoWidth / 2) * cover() + innerWidth / 2, (y - v.videoHeight / 2) * cover() + innerHeight / 2];
const onPicture = (p, w, h) => track.drawn.map(([b, a]) => M.project({ ...p, f: p.f * Math.max(w, h) / M.WIDTH }, w, h, b, a)).filter(q => q && q[1] > 0 && q[1] < h);
/* Several strokes make one line. Where they overlap the later one counts, so a wrong stretch can simply be traced again.
   Gaps are bridged; scraps of an older stroke that a correction leaves over are dropped. */
function joined(strokes) {
  const y = [], of = [];
  strokes.forEach((s, n) => { for (let i = 0; i + 1 < s.length; i++) { const [a, b] = s[i][0] <= s[i + 1][0] ? [s[i], s[i + 1]] : [s[i + 1], s[i]]; for (let x = Math.max(0, Math.ceil(a[0])); x <= Math.min(innerWidth, b[0]); x++) { y[x] = a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0); of[x] = n; } } });
  const out = []; for (let x = 0; x < y.length; ) { let e = x; while (e < y.length && of[e] === of[x]) e++; if (of[x] != null && (e - x >= SCRAP || of[x] === strokes.length - 1)) for (let i = x; i < e; i += i + 3 < e || i === e - 1 ? 3 : e - 1 - i) out.push([i, y[i]]); x = e; }
  return out;
}
const SCRAP = 24, LENS = { size: 58, zoom: 2.4 };      // px on the screen
// The frozen picture with the person's line, the line the app read, and a magnifier while the finger hides the ridge.
function drawing(w, h) {
  const both = (p, col, wide) => { ridge(p, '#2F352C', wide + 4); ridge(p, col, wide); }, no = mode === 'noFit';
  both(cold.stroke, no ? '#F5E85A99' : '#F5E85A', no ? 3 : 5); if (no && cold.read) both(cold.read, '#fff', 2.5);
  if (!cold.now) return; both(cold.now, '#F5E85A', 5);
  const [x, y] = cold.now[cold.now.length - 1], R = LENS.size, z = LENS.zoom, up = y > 2 * R + 60, X = up ? Math.max(R + 6, Math.min(w - R - 6, x)) : x < w / 2 ? w - R - 6 : R + 6, Y = up ? y - R - 50 : R + 6, k = cover(), s = R / z;
  g.save(); g.beginPath(); g.arc(X, Y, R, 0, 7); g.fillStyle = '#0B1712'; g.fill(); g.clip();
  const [a, b] = toPicture(x - s, y - s, 1); g.drawImage($('ice'), a, b, 2 * s / k, 2 * s / k, X - R, Y - R, 2 * R, 2 * R);
  ridge(cold.now.slice(-80).map(q => [X + (q[0] - x) * z, Y + (q[1] - y) * z]), '#F5E85A', 2.5); g.restore();
  g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(X, Y, R, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X - 9, Y); g.lineTo(X + 9, Y); g.moveTo(X, Y - 9); g.lineTo(X, Y + 9); g.stroke();
}
let finger = null;
$('live').addEventListener('pointerdown', e => {
  if ((e.target !== v && e.target !== $('ice')) || finger != null || !['stuck', 'draw', 'noFit'].includes(mode)) return;
  if (!cold && !freeze()) return; e.preventDefault(); finger = e.pointerId; $('live').setPointerCapture(finger); cold.now = [[e.clientX, e.clientY]];
});
$('live').addEventListener('pointermove', e => { if (e.pointerId !== finger || !cold) return; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) { const l = cold.now[cold.now.length - 1]; if (Math.hypot(q.clientX - l[0], q.clientY - l[1]) > 2) cold.now.push([q.clientX, q.clientY]); } });
$('live').addEventListener('pointerup', e => {
  if (e.pointerId !== finger) return; finger = null; if (!cold) return; const s = cold.now, xs = s.map(q => q[0]); cold.now = null;
  if (Math.max(...xs) - Math.min(...xs) < 12) return;      // a tap only holds the picture
  cold.strokes.push(s); cold.stroke = joined(cold.strokes); compare();
});
$('live').addEventListener('pointercancel', e => { if (e.pointerId !== finger) return; finger = null; if (cold) cold.now = null; note('drawing interrupted'); });
function compare() {
  const xs = cold.stroke.map(q => q[0]), wide = Math.min(innerWidth, v.videoWidth * cover()), seen = v.videoWidth * cover();
  // Half of what is on the screen, and never less than the matcher needs of the whole picture. Until then the next stroke is added.
  if (Math.max(...xs) - Math.min(...xs) < Math.max(.5 * wide, (M.HAND.span + .01) * seen)) { mode = 'draw'; partial = true; note('line goes on'); return; }
  const k = Math.min(1, SIZE / long()), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k); shot.width = w; shot.height = h; sg.drawImage($('ice'), 0, 0, w, h);
  const px = sg.getImageData(0, 0, w, h).data.buffer, points = cold.stroke.map(q => toPicture(q[0], q[1], k)); mode = 'fit'; busy = ++frameId;
  asked = { id: busy, raw: cold.raw, sensor: cold.sensor, t: performance.now(), place: placeId, points, w, h };
  worker.postMessage({ type: 'frame', id: busy, place: placeId, px, w, h, fov: FOV, sensor: cold.sensor, points }, [px]);
}
function compared(d, n) {
  if (!cold || mode !== 'fit') return;
  // A drawing that fits well but falls short of the limits still counts when an earlier picture passed them all with the same answer.
  const c = d.numbers, r = cold.raw, second = d.verdict !== 'green' && d.pose && c.fits >= M.GUIDED.fits && c.cost <= M.GUIDED.cost && track.agrees({ yaw: wrap(d.pose.yaw - r.yaw), pitch: d.pose.pitch - r.pitch }, d.pose.f, performance.now(), K.RULES.handWait);
  if (second) d.verdict = 'green';
  note(second ? 'DRAWN, second to a match' : d.verdict === 'green' ? 'DRAWN' : 'drawing not matched', `${d.ms} ms, ${n}, facing ${d.pose ? d.pose.yaw.toFixed(1) : '-'}, view ${d.pose ? (2 * Math.atan(M.WIDTH / 2 / d.pose.f) / RAD).toFixed(0) : '-'}${d.guided ? ', with compass' : ''}, checks ${d.checks ? Object.entries(d.checks).filter(x => x[1]).map(x => x[0]).join('+') || 'none' : '-'}${d.why ? ', ' + d.why : ''}`);
  if (d.verdict !== 'green') {
    const q = d.read, z = q && v.videoWidth / q.W; cold.why = d.why; cold.read = q && q.from != null ? Array.from({ length: Math.floor((q.to - q.from) / 2) + 1 }, (_, i) => toScreen((q.from + 2 * i) * z, q.line[q.from + 2 * i] * z)) : null; mode = 'noFit'; return;
  }
  const P = { ...d.pose, f: d.pose.f * Math.max(asked.w, asked.h) / M.WIDTH }, t = performance.now();
  track.sketch(cold.raw, d.pose, d.pose.f, d.points, asked.points.map(q => sight(P, asked.w, asked.h, q[0], q[1])), t); foundAt = t; shown = { ...track.link, f: track.f }; line = null; mode = 'drawn'; if (navigator.vibrate) navigator.vibrate(40);
  note('FOUND', named(track.real(cold.raw)).map(x => x.name).slice(0, 8).join(', '));
}
function acts() {
  const on = mode !== 'look' && mode !== 'fit'; $('acts').hidden = !on; $('info').hidden = mode === 'draw' || mode === 'fit'; if (!on) return;
  $('draw').hidden = mode !== 'stuck'; $('again').hidden = mode === 'stuck'; $('wipe').hidden = !(mode === 'noFit' || mode === 'draw' && cold.strokes.length); $('pano').hidden = mode !== 'noFit' && mode !== 'stuck';
  const t = mode === 'drawn' ? W.back : mode === 'noFit' ? W.other : W.cancel; if ($('again').textContent !== t) $('again').textContent = t;
}
$('draw').onclick = () => { if (mode === 'stuck') freeze(); };
$('wipe').onclick = () => { if (!cold || finger != null) return; Object.assign(cold, { strokes: [], stroke: [], now: null, read: null, why: null }); partial = false; mode = 'draw'; tell(); };
// The panorama opens at this place, in this direction. The place stays in the browser.
$('pano').onclick = () => { const c = heading(); if (spot) $('pano').href = `panorama.html#${spot.lat.toFixed(5)},${spot.lon.toFixed(5)},${Math.round(c == null ? bestSide() || 0 : c)}`; };
$('again').onclick = () => { finger = null; if (mode === 'drawn') { track.last = performance.now(); track.misses = 0; } thaw(); tell(); };

/* ---------- sheets ---------- */
function open(p) {
  sel = p; const height = (p.approx ? L.approx : '') + p.height + ' m', km = (p.distance / 1000).toLocaleString(code, { maximumFractionDigits: p.distance < 10000 ? 1 : 0 }) + ' km';
  $('test').hidden = true; $('pName').textContent = p.name; $('pFacts').textContent = fill(L.facts, { h: height, d: km, p: facing(p.bearing) });
  window.Card($('card'), p, { L, text, code, about, trails }); $('peak').hidden = false; $('peak').focus({ preventScroll: true });
}
const shut = () => { $('peak').hidden = $('test').hidden = true; sel = null; };
document.querySelectorAll('.shut').forEach(b => { b.onclick = shut; }); document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
over.parentNode.addEventListener('click', e => { if (e.target === v) shut(); });
const report = () => ['Mountain-AI live view v2', new Date().toISOString(), `Camera ${v.videoWidth}x${v.videoHeight}, screen ${innerWidth}x${innerHeight}, angle ${turn()}`, `Lens ${lens || 'unknown'}, search ${FOV.join('-')}`, `Motion ${relSeen ? 'gyro-based' : 'compass-based'}, compass ${ios ? 'iPhone' : abs ? 'absolute orientation' : 'none'}`, ...log, navigator.userAgent].join('\n');
$('info').onclick = () => { $('peak').hidden = true; $('log').value = report(); $('copy').textContent = W.copy; $('test').hidden = false; $('test').focus({ preventScroll: true }); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('log').value); $('copy').textContent = W.copied; } catch (e) { $('log').focus(); $('log').select(); } };

/* ---------- start ---------- */
const PICTURE = { width: { ideal: 1920 }, height: { ideal: 1080 } }, ask = video => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...PICTURE, ...video } });
/* Android names its cameras "camera 3, facing back". Number 0 is by custom the main one, but some phones hand a page their extra-wide one, where mountains look small.
   Where the names say so, the main camera is opened instead. Only one can be open at a time, so the first is closed before. */
async function camera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no camera access');
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = await ask({ facingMode: { ideal: 'environment' } });
  const name = () => { const c = stream.getVideoTracks()[0]; return c ? c.label : ''; }, back = d => (d.label.match(/^camera2? (\d+), facing back/) || [])[1], first = name();
  let others = []; try { others = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && back(d) != null); } catch (e) { /* the first camera will do */ }
  const main = others.find(d => back(d) === '0');
  if (main && back({ label: first }) > 0) {
    stream.getTracks().forEach(t => t.stop());
    try { stream = await ask({ deviceId: { exact: main.deviceId } }); } catch (e) { note('main camera failed', e.name); stream = await ask({ facingMode: { ideal: 'environment' } }); }
  }
  v.srcObject = stream; await v.play().catch(() => {});
  lens = name() + (first !== name() ? ` instead of ${first}` : '') + (others.length ? `, back cameras ${others.map(back).join(' ')}` : '');
}
const awake = async () => { try { await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may dim; nothing else is lost */ } };
let watching = false;
function follow() {
  if (watching) return; watching = true;
  if (!navigator.geolocation) { problem = 'noPlace'; return; }
  navigator.geolocation.watchPosition(p => moved(p.coords), e => { if (e.code === 1) problem = 'noPlace'; else if (!gps) problem = 'noFix'; }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
$('go').onclick = async () => {
  $('go').disabled = true; $('msg').textContent = ''; let bad = ''; const O = window.DeviceOrientationEvent;
  // Motion first: an iPhone only asks for it directly after a tap.
  try {
    if (!O) bad = 'noMotion'; else if (O.requestPermission && await O.requestPermission() !== 'granted') bad = 'noMotion';
    if (!bad && O.requestPermission && 'ondeviceorientationabsolute' in window) await O.requestPermission(true).catch(() => {});
  } catch (e) { bad = 'noMotion'; }
  if (!bad) try { await camera(); } catch (e) { bad = 'noCamera'; }
  $('go').disabled = false;
  if (bad) { $('msg').textContent = W[bad] + ' ' + W.allow; $('go').textContent = W.retry; return; }
  began = performance.now(); running = true;
  addEventListener('deviceorientation', e => motion(e, 'rel')); if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', e => motion(e, 'abs'));
  if (!worker) hire(); follow(); awake(); $('start').hidden = true; $('live').hidden = false; requestAnimationFrame(paint); ticker = setInterval(beat, 120);
};
// Sideways or upright: the sensor and the picture change together, so the link is made again.
(screen.orientation && screen.orientation.addEventListener ? screen.orientation : window).addEventListener(screen.orientation && screen.orientation.addEventListener ? 'change' : 'orientationchange', () => { hist = []; if (running) lose('phone turned'); });
document.addEventListener('visibilitychange', () => {
  if (!running) return; hist = []; lose('page left'); if (document.hidden) return; awake();
  if (!stream || stream.getTracks().some(t => t.readyState === 'ended')) camera().catch(() => { problem = 'noCamera'; }); else v.play().catch(() => {});
});
(async () => {
  const kept = store.get(); $('go').disabled = true;
  try { await speak('it'); if (kept && kept !== 'it' && LANGS[kept]) await speak(kept).catch(() => {}); $('go').disabled = false; } catch (e) { $('msg').textContent = 'La pagina non si è caricata. Ricaricala.'; return; }
  [about, trails] = await Promise.all(['descriptions.json', 'trails.json'].map(n => load(n).catch(() => ({}))));
})();
}
