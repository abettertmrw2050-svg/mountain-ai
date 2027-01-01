// Names the mountains in a photo already taken. The worker, the limits and the drawing by hand are the same as in the camera page.
{
const HAND = '#F5E85A';            // the colour of everything lined up by hand: green is only for what the app has checked itself
const $ = id => document.getElementById(id), M = window.Match, D = window.Trace, { exif, PlaceMap } = window.PhotoPlace;
const LANGS = { it: 'Italiano', en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', sv: 'Svenska' }, NS = 'mountain-live-lang';
const SIZE = 1000;               // longer side of the picture handed to the matcher, px
const FOV = [46, 80];            // longer side of the picture, degrees, when the file does not say. From 30 on, a place 250 m off once gave a wrong direction with a narrow view
const ANDROID = /Android/.test(navigator.userAgent), APPLE = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const store = { get: () => { try { return localStorage.getItem(NS); } catch (e) { return null; } }, set: x => { try { localStorage.setItem(NS, x); } catch (e) {} } };
const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => o[k]), bytes = async n => { const r = await fetch(n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); }, load = async n => JSON.parse(new TextDecoder().decode(await bytes(n)));
const inside = p => p.lat > 41.2 && p.lat < 44.5 && p.lon > 9.6 && p.lon < 14.9;

let code = 'it', W = {}, L = null, text = {}, about = {}, trails = {};
/* mode: empty, read (opening the file), place (asks where), work, found, unsure (the person lines the ridge up), draw, fit, noFit, fail */
// The drawing: finished strokes, the line they make, the stroke under the finger, and the line the app read when it did not match.
function fresh() { return { strokes: [], stroke: [], now: null, read: null }; }
let mode = 'empty', photo = null, job = 0, part = 0, ground = null, out = null, line = fresh(), why = '', log = [], map = null;
const worker = new Worker('worker.js');
worker.onerror = e => { note('worker error', e.message || ''); set('fail'); };
const note = (a, b = '') => log.push(a + (b ? '  ' + b : ''));

async function speak(to) {
  const d = await load('lang/' + to + '.json'); code = to; W = { ...window.Words[to], noPlaceGps: window.Words[to].noPlace, ...window.PhotoWords[to] }; L = d.ui; text = d.text;
  document.documentElement.lang = to; document.title = W.title; $('lang').value = to; $('q').placeholder = W.find;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = W[e.dataset.t]; }); document.querySelectorAll('[data-a]').forEach(e => { e.setAttribute('aria-label', W[e.dataset.a]); });
  shut(); tell(); if (out) names();
}
for (const [k, n] of Object.entries(LANGS)) { const o = new Option(n, k); o.lang = k; $('lang').append(o); }
$('lang').onchange = async () => { const to = $('lang').value; try { await speak(to); store.set(to); } catch (e) { $('lang').value = code; } };
const facing = a => L.points[Math.round(((a % 360) + 360) % 360 / 45) % 8];

/* ---------- what is on the page ---------- */
function set(m) { mode = m; eye = { z: 1, x: 0, y: 0 }; $('picBig').disabled = false; $('picSmall').disabled = true;
  // While the line is moved by hand, two fingers must not enlarge the whole page: it would be hard to get back.
  const hands = m === 'unsure'; document.documentElement.classList.toggle('hands', hands); document.querySelector('meta[name=viewport]').content = 'width=device-width,initial-scale=1,viewport-fit=cover' + (hands ? ',maximum-scale=1' : '');
  tell(); size(); }
function tell() {
  const lost = !photo || photo.lat == null, say = { read: [W.reading], place: [W.noPlace, why && W[why]], work: [ground ? W.matching : W.terrain], unsure: [W.unsure, held ? W.slideHeld : W.slideHow], draw: [W.drawing, line.strokes.length ? W.goOn : W.drawingMore], fit: [W.fitting], noFit: [W.noFit, W.fix + (photo && photo.how !== 'from' ? ' ' + W.orPlace : '')], fail: [W[why] || W.fail] }[mode] || [];
  if (mode === 'found') { const n = out.count == null ? out.shown.length : out.count; say.push(out.hand ? W.byHand : W.found, (out.hand ? W.handNote + ' ' : '') + (n ? fill(n === 1 ? W.one : W.many, { n, p: facing(out.pose.yaw) }) + '. ' + W.tap : W.zero)); }
  $('state').hidden = !say[0]; $('say').textContent = say[0] || ''; $('more').textContent = say[1] || '';
  $('work').hidden = !['work', 'read', 'fit'].includes(mode); $('work').firstChild.style.width = (mode === 'work' && !ground ? part * 85 : 90) + '%';
  $('hello').hidden = mode !== 'empty'; $('stage').hidden = !photo; $('stage').className = ['draw', 'noFit', 'unsure'].includes(mode) ? 'draw' : '';
  $('place').hidden = mode !== 'place'; $('still').hidden = !('geolocation' in navigator); $('strip').hidden = $('size').hidden = $('tune').hidden = $('reset').hidden = $('fits').hidden = mode !== 'unsure'; $('again').hidden = mode !== 'noFit' && !(mode === 'found' && out.hand);
  $('draw').className = mode === 'unsure' ? 'next' : 'main';
  const begun = mode === 'draw' && line.strokes.length > 0; $('draw').hidden = !['unsure', 'noFit'].includes(mode) && !begun; $('draw').textContent = mode === 'noFit' || begun ? W.wipe : W.draw; $('move').hidden = !['unsure', 'noFit'].includes(mode) && !(mode === 'fail' && !lost); $('cancel').hidden = mode !== 'draw' && !(mode === 'place' && !lost);
  $('from').hidden = lost || !['work', 'found'].includes(mode); if (!lost) $('source').textContent = fill(W[photo.how], { n: photo.near }); $('change').hidden = mode !== 'found';
  $('pickbox').hidden = ['work', 'read', 'fit', 'draw', 'place'].includes(mode) && !(mode === 'place' && lost); $('pick').textContent = ANDROID ? W.files : photo ? W.another : W.pick; $('pick').className = photo || ANDROID ? 'main next' : 'main'; $('gallery').className = photo ? 'main next' : 'main'; $('gallery').hidden = $('album').hidden = $('android').hidden = !ANDROID;
  $('data').hidden = !log.length || !['found', 'unsure', 'noFit', 'fail'].includes(mode);
}

/* ---------- the picture ---------- */
let k = 1;                       // screen px per px of the matcher's picture
function size() {
  if (!photo) return; const box = document.querySelector('main').clientWidth, high = innerHeight * (mode === 'place' ? .26 : mode === 'unsure' ? .5 : .66), s = Math.min(box / photo.w, high / photo.h), w = Math.round(photo.w * s), h = Math.round(photo.h * s), r = Math.min(2, devicePixelRatio || 1), c = $('pic');
  if (k !== s) { const z = p => p && p.map(q => [q[0] * s / k, q[1] * s / k]); line = { strokes: line.strokes.map(z), stroke: z(line.stroke), now: z(line.now), read: z(line.read) }; }
  k = s; $('stage').style.width = w + 'px'; $('stage').style.height = h + 'px'; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } paint(); names();
}
function paint() {
  if (!photo) return; const c = $('pic'), g = c.getContext('2d'), r = Math.min(2, devicePixelRatio || 1), w = c.width / r, h = c.height / r; g.setTransform(r, 0, 0, r, 0, 0); if (mode === 'unsure') g.drawImage(photo.pic, eye.x, eye.y, w * eye.z, h * eye.z); else g.drawImage(photo.pic, 0, 0, w, h); g.lineJoin = g.lineCap = 'round';
  const ridge = (pts, col, wide) => D.ridge(g, pts, col, wide);
  if (mode === 'found') { const s = w / out.W, on = out.ridge.map(q => q[2] ? [q[0] * s, q[1] * s] : null), off = out.ridge.map(q => q[2] ? null : [q[0] * s, q[1] * s]); ridge(off, '#fffa', 1.5); ridge(on, '#225023', 7); ridge(on, out.hand ? HAND : '#4DFF88', 3.5); }
  else if (mode === 'unsure') { const s = w / photo.W * eye.z, p = []; for (let b = -75; b <= 75; b += .1) { const q = M.project(pose, photo.W, photo.H, pose.yaw + b, height(pose.yaw + b)); p.push(q && isFinite(q[1]) ? [q[0] * s + eye.x, q[1] * s + eye.y] : null); } ridge(p, '#2F352C', grip ? 9 : 6); ridge(p, HAND, grip ? 5 : 3); strip(); }
  else if (line.stroke.length || line.now) { const z = photo.pic.width / w; D.draw(g, line, w, h, mode === 'noFit', (x, y, s) => [photo.pic, (x - s) * z, (y - s) * z, 2 * s * z]); }
}
// Names are real buttons. Those on the ridge come first; they never overlap each other.
function names() {
  $('names').replaceChildren(); if (mode !== 'found') return; const w = $('stage').clientWidth, h = $('stage').clientHeight, s = w / out.W, used = [], g = $('pic').getContext('2d'); let n = 0;
  for (const { p, x, y } of out.shown) {
    if (n >= D.most(w)) break; const e = document.createElement('button'), b = document.createElement('b'), X = x * s, Y = y * s; b.textContent = p.name.split(/ - | \(/)[0]; e.append(b, (p.approx ? '~' : '') + p.height + ' m'); e.onclick = () => open(p); $('names').append(e);
    const bw = e.offsetWidth, bh = e.offsetHeight, bx = Math.max(2, Math.min(w - bw - 2, X - bw / 2)), hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const boxes = up => up > 0 ? [[bx - 3, Y - up - bh - 3, bx + bw + 3, Y - up + 3], [X - 3, Y - up, X + 3, Y]] : [[bx - 3, Y - up - 3, bx + bw + 3, Y - up + bh + 3], [X - 3, Y, X + 3, Y - up]];
    const up = (p.ridge ? [24, 74, 124, 174, 224, 10, -22, -72] : [-18, -68, -118, 24, 74, 124]).find(u => { const q = boxes(u); return q[0][1] >= 0 && q[0][3] <= h && !used.some(a => q.some(b => hit(a, b))); });
    if (!up) { e.remove(); continue; }
    n++; used.push(...boxes(up)); const top = up > 0 ? Y - up - bh : Y - up, end = up > 0 ? top + bh : top; e.style.transform = `translate(${bx.toFixed(1)}px,${top.toFixed(1)}px)`;
    for (const [wide, col] of [[4, '#225023'], [1.5, '#fff']]) { g.lineWidth = wide; g.strokeStyle = col; g.beginPath(); g.moveTo(X, end); g.lineTo(X, Y); g.stroke(); }
    g.fillStyle = p.ridge ? out.hand ? HAND : '#4DFF88' : '#fff'; g.beginPath(); g.arc(X, Y, 4, 0, 7); g.fill(); g.strokeStyle = '#225023'; g.lineWidth = 1.5; g.stroke();
  }
  if (out.count !== n) { out.count = n; tell(); }
}

/* ---------- choosing a photo ---------- */
// Android has two ways in. The gallery hands over photos without their position. Asking for any kind of file opens the phone's files, where it may still be there.
$('file').accept = 'image/jpeg,image/png' + (ANDROID ? ',image/webp,application/octet-stream' : '');
$('file').onchange = $('album').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = ''; const me = ++job; shut(); photo = null; out = null; line = fresh(); log = []; why = ''; set('read');
  try {
    const x = exif(await f.slice(0, 1 << 19).arrayBuffer()), url = URL.createObjectURL(f), pic = new Image(); pic.src = url; await pic.decode(); if (me !== job) return;
    // A cropped picture no longer has the lens the file names.
    const w = pic.naturalWidth, h = pic.naturalHeight, shape = (a, b) => Math.max(a, b) / Math.min(a, b), whole = !x.w || !x.h || Math.abs(shape(x.w, x.h) / shape(w, h) - 1) < .02, half = x.f35 && whole ? Math.atan(34.6 / 2 / x.f35) * 360 / Math.PI : 0;
    photo = { pic, w, h, lat: x.lat, lon: x.lon, how: 'from', fov: half ? [half * .92, half * 1.08] : FOV, sensor: x.compass == null ? null : { yaw: x.compass } };
    note('photo', `${w}x${h}, position ${x.lat == null ? 'missing' : 'in the file'}, lens ${half ? half.toFixed(0) + ' degrees' : 'unknown'}, compass ${x.compass == null ? 'missing' : x.compass.toFixed(0)}`);
    if (x.lat == null) return ask(ANDROID ? 'goneAndroid' : APPLE ? 'goneApple' : 'gone'); if (!inside(x)) { photo.lat = photo.lon = null; return ask('far'); }
    start();
  } catch (err) { if (me !== job) return; photo = null; why = 'bad'; set('fail'); }
};

/* ---------- where it was taken ---------- */
async function ask(reason) {
  why = reason || ''; $('q').value = ''; $('hits').hidden = true; set('place'); scrollTo({ top: 0 });
  try { if (!map) { const [i, p, t] = await Promise.all(['index.json', 'peaks.json', 'towns.json'].map(load)); map = map || new PlaceMap($('map'), bytes, i, p, t); } if (photo && photo.lat != null) map.go(photo.lat, photo.lon, 50000); else map.draw(); await map.ready; }
  catch (e) { map = null; why = 'fail'; tell(); }
}
function put(lat, lon, how, near) { if (!inside({ lat, lon })) { why = 'outside'; return tell(); } Object.assign(photo, { lat, lon, how, near }); why = ''; start(); }
$('here').onclick = () => { if (map) put(map.at.lat, map.at.lon, 'set'); };
$('bigger').onclick = () => map && map.zoom(1.8); $('smaller').onclick = () => map && map.zoom(1 / 1.8);
$('change').onclick = $('move').onclick = () => ask();
$('still').onclick = () => { const me = job, b = $('still'); b.disabled = true; b.textContent = W.where; const end = () => { b.disabled = false; b.textContent = W.still; };
  navigator.geolocation.getCurrentPosition(({ coords: c }) => { end(); if (me === job && mode === 'place') put(c.latitude, c.longitude, 'phone', Math.max(1, Math.round(c.accuracy))); }, e => { end(); if (me === job && mode === 'place') { $('more').textContent = e.code === 1 ? W.noPlaceGps + ' ' + W.allow : W.noFix; } }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); };
$('q').oninput = () => {
  if (!map) return; const list = map.search($('q').value), box = $('hits'); box.replaceChildren(...list.map(p => { const b = document.createElement('button'), s = document.createElement('span'); s.textContent = p.note; b.append(p.name, s); b.onclick = () => take(p); return b; }));
  if (!list.length && $('q').value.trim().length > 1) { const p = document.createElement('p'); p.textContent = W.none; box.append(p); } box.hidden = !box.childNodes.length; $('q').setAttribute('aria-expanded', !box.hidden);
};
function take(p) { $('hits').hidden = true; $('q').setAttribute('aria-expanded', false); $('q').blur(); if (!inside(p)) { why = 'outside'; return tell(); } $('q').value = p.name; why = ''; tell(); map.go(p.lat, p.lon, p.z); }
$('q').onkeydown = e => { if (e.key === 'Escape') $('hits').hidden = true; if (e.key === 'Enter' && map) { const p = map.search($('q').value)[0]; if (p) take(p); } };

/* ---------- recognising ---------- */
function start() { out = null; lined = null; line = fresh(); ground = null; part = 0; note('place', `${photo.lat.toFixed(4)}, ${photo.lon.toFixed(4)} ${{ from: 'from the photo', set: 'set by hand', phone: `from the phone, within ${photo.near} m` }[photo.how]}`); worker.postMessage({ type: 'place', id: ++job, lat: photo.lat, lon: photo.lon }); set('work'); scrollTo({ top: 0 }); }
function pixels() {
  const s = Math.min(1, SIZE / Math.max(photo.w, photo.h)), c = document.createElement('canvas'), w = c.width = Math.round(photo.w * s), h = c.height = Math.round(photo.h * s), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(photo.pic, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data.buffer, z = Math.max(1, Math.max(w, h) / M.WIDTH);
  photo.W = Math.round(w / z); photo.H = Math.round(h / z); return { px, w, h };
}
function compare(points) {
  const { px, w, h } = pixels();
  worker.postMessage({ type: 'frame', id: job, place: job, px, w, h, fov: photo.fov, sensor: photo.sensor, points: points && points.map(q => [q[0] * w / $('stage').clientWidth, q[1] * h / $('stage').clientHeight]) }, [px]);
}
worker.onmessage = ({ data: d }) => {
  if (d.id !== job) return;
  if (d.step === 'terrain') { part = d.part; return tell(); }
  if (d.step === 'error') { note('error', d.text); why = 'fail'; return set('fail'); }
  if (d.step === 'ready') { ground = { a: d.a, peaks: d.peaks }; high = Math.min(14, d.a.reduce((m, x) => x > m ? x : m, 4)); settled = null; tops = d.peaks.filter(p => p.ridge).sort((a, b) => b.size - a.size); tell(); return compare(); }
  if (d.step === 'near') return nearby(d);
  if (d.step !== 'result') return;
  note(d.verdict === 'green' ? 'GREEN' : 'not sure', `${d.kind === 'sketch' ? 'drawn, ' : ''}${d.ms} ms, ${d.numbers ? Object.entries(d.numbers).map(x => x.join(' ')).join(', ') : ''}, facing ${d.pose ? d.pose.yaw.toFixed(1) : '-'}, view ${d.pose ? (2 * Math.atan(M.WIDTH / 2 / d.pose.f) / M.RAD).toFixed(0) : '-'}, checks ${d.checks ? Object.entries(d.checks).filter(x => x[1]).map(x => x[0]).join('+') || 'none' : '-'}`);
  if (lined && !(d.verdict === 'green' && M.apart(d.pose.yaw, lined.yaw) < 6)) { byHand(); return set('found'); }
  if (d.verdict !== 'green') { if (d.kind !== 'sketch') guess(d); const w = $('stage').clientWidth; line.read = D.heard(d.read, (x, y) => [x * w, y * w]); return set(d.kind === 'sketch' ? 'noFit' : 'unsure'); }
  lined = null; result(d); note('names', out.shown.map(x => x.p.name).slice(0, 9).join(', ')); set('found');
};
// Only tops over a stretch of ridge that fits get a name.
function result(d) {
  const { W: w, H: h } = photo, n = ground.a.length, at = b => ground.a[Math.round(((b % 360 + 360) % 360) / 360 * n) % n], ridge = d.points.map(([b, ok]) => { const q = M.project(d.pose, w, h, b, at(b)); return q && isFinite(q[1]) && [q[0], q[1], ok]; }).filter(Boolean).sort((a, b) => a[0] - b[0]), shown = [];
  for (const p of ground.peaks) {
    if (M.apart(p.bearing, d.pose.yaw) > 80) continue; const q = M.project(d.pose, w, h, p.bearing, p.angle); if (!q || q[0] < 4 || q[0] > w - 4 || q[1] < 4 || q[1] > h - 4) continue;
    const near = ridge.filter(r => Math.abs(r[0] - q[0]) < 14); if (near.length && near.filter(r => r[2]).length / near.length >= .7) shown.push({ p, x: q[0], y: q[1] });
  }
  out = { pose: d.pose, W: w, ridge, shown: D.order(shown.map(x => x.p), p => p.size).map(p => shown.find(x => x.p === p)) };
}

/* ---------- lining the ridge up by hand ---------- */
// pose: where the line is. held: it is a good fit found by the app. lined: what the person has confirmed.
const good = d => !!d.pose && d.numbers.cost <= .13 && d.numbers.fits >= .9;      // good enough to propose, not to name
/* eye: the part of the photo on the screen, z times as large, its corner at x, y. The line belongs to the photo, so both grow together.
   first: where the line started. grip: a finger is moving the line. */
let eye = { z: 1, x: 0, y: 0 }, first = null, grip = false;
let pose = null, held = false, lined = null, turn = 0, later = 0, glide = 0;
// The terrain says nothing (NaN) where the ground rises right beside the place.
const height = b => { const n = ground.a.length; return ground.a[Math.round(((b % 360 + 360) % 360) / 360 * n) % n]; }, lens = v => M.WIDTH / 2 / Math.tan(v / 2 * M.RAD), view = f => 2 * Math.atan(M.WIDTH / 2 / f) / M.RAD, hold = (x, a, b) => Math.max(a, Math.min(b, x));
// The line starts at the app's own best answer. If that is a poor one, only its direction is kept, with a usual lens.
function guess(d) {
  const p = d.pose; held = good(d); turn++;
  pose = held ? { ...p } : { yaw: photo.sensor ? photo.sensor.yaw : p ? p.yaw : 0, pitch: p && Math.abs(p.pitch) < 12 ? p.pitch : 0, roll: 0, f: lens(photo.fov === FOV ? 71 : (photo.fov[0] + photo.fov[1]) / 2) };
  first = { ...pose, held }; $('lineSize').value = 0; $('lineTilt').value = pose.roll;
}
// Height of the line in the middle of the picture: of the land across the view, the middle value.
function middle(p) { const half = view(p.f) * (photo.W < photo.H ? photo.W / photo.H : 1) / 2, a = []; for (let b = -half; b <= half; b += half / 20) { const x = height(p.yaw + b); if (isFinite(x)) a.push(x); } return a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0; }
const LEAST = lens(110), MOST = lens(15), rise = (p, e, f) => f * Math.tan((e - p.pitch) * M.RAD);
// Wherever the line is sent, it stays in the part of the photo on the screen.
function move(to) {
  const p = { yaw: (to.yaw % 360 + 360) % 360, pitch: hold(to.pitch, -45, 45), roll: hold(to.roll, -20, 20), f: hold(to.f, LEAST, MOST) }, e = middle(p), s = $('stage').clientWidth / photo.W * eye.z, top = -eye.y / s, tall = $('stage').clientHeight / s, y = photo.H / 2 - rise(p, e, p.f), in_ = hold(y, top + tall * .08, top + tall * .92);
  if (in_ !== y) p.pitch = e - Math.atan((photo.H / 2 - in_) / p.f) / M.RAD;
  pose = p; $('lineSize').value = Math.log(p.f / first.f) / Math.log(1.6); $('lineTilt').value = p.roll; paint();
}
// A new size leaves the line at the height where it is.
function resize(f) { const e = middle(pose), y = rise(pose, e, pose.f); move({ ...pose, f, pitch: e - Math.atan(y / f) / M.RAD }); }
// Enlarges the photo around a point of the screen, and never leaves an empty edge.
function zoom(k, x, y, dx = 0, dy = 0) {
  const w = $('stage').clientWidth, h = $('stage').clientHeight, z = hold(eye.z * k, 1, 6), r = z / eye.z; eye = { z, x: hold(x - (x - eye.x) * r + dx, w * (1 - z), 0), y: hold(y - (y - eye.y) * r + dy, h * (1 - z), 0) };
  $('picBig').disabled = z >= 6; $('picSmall').disabled = z <= 1; paint();
}
function stop() { turn++; clearTimeout(later); cancelAnimationFrame(glide); if (held) { held = false; tell(); } }
function run(to, then) {
  const a = { ...pose }, t0 = performance.now(), T = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 300, me = turn, far = (to.yaw - a.yaw + 540) % 360 - 180;
  const step = t => { if (me !== turn || mode !== 'unsure') return; const u = hold((t - t0) / T, 0, 1), e = u * (2 - u); move({ yaw: a.yaw + far * e, pitch: a.pitch + (to.pitch - a.pitch) * e, roll: a.roll + (to.roll - a.roll) * e, f: a.f + (to.f - a.f) * e }); if (u < 1) glide = requestAnimationFrame(step); else if (then) then(); }; glide = requestAnimationFrame(step);
}
// When the line is let go near the real ridge, it settles on it. After that, small corrections are left as they are.
let settled = null;
function settle() {
  clearTimeout(later); if (settled && M.apart(settled.yaw, pose.yaw) < 4) return; const me = turn;
  later = setTimeout(() => { if (me !== turn || mode !== 'unsure') return; const v = view(pose.f), q = pixels(); worker.postMessage({ type: 'near', id: job, place: job, turn: me, ...q, yaw: pose.yaw, fov: [hold(v * .88, 16, 100), hold(v * 1.13, 20, 110)] }, [q.px]); }, 200);
}
function nearby(d) { if (d.turn !== turn || mode !== 'unsure' || !good(d)) return; settled = d.pose; run(d.pose, () => { held = true; tell(); }); }
// All around from the place of the photo, the direction of the line in the middle.
const ACROSS = 170; let high = 0;
function strip() {
  const c = $('strip'), w = c.clientWidth, h = c.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (!w) return; if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d'), X = b => w / 2 + ((b - pose.yaw + 540) % 360 - 180) / ACROSS * w, Y = a => h - 24 - (isFinite(a) ? hold((a + 1) / (high + 1), 0, 1) : 0) * (h - 62), half = Math.min(w / 2, view(pose.f) * (photo.W < photo.H ? photo.W / photo.H : 1) / 2 / ACROSS * w); g.setTransform(r, 0, 0, r, 0, 0);
  g.fillStyle = '#C9DDE4'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff9'; g.fillRect(w / 2 - half, 0, half * 2, h); g.fillStyle = '#658554'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x++) g.lineTo(x, Y(height(pose.yaw + (x / w - .5) * ACROSS))); g.lineTo(w, h); g.fill();
  g.strokeStyle = '#225023'; g.lineWidth = 2; for (const x of [w / 2 - half, w / 2 + half]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = "700 14px 'Monte Sans','Segoe UI',sans-serif"; for (let b = 0; b < 360; b += 45) { const x = X(b); if (x > 20 && x < w - 20) g.fillText(L.points[b / 45].split(/[ ’']/).pop(), x, h - 6); }
  g.font = "600 13px 'Monte Sans','Segoe UI',sans-serif"; const used = [];
  for (const p of tops) { const x = X(p.bearing), n = p.name.split(/ - | \(/)[0], l = g.measureText(n).width / 2 + 4, y = Y(p.angle) - 9; if (x - l < 0 || x + l > w || used.some(u => x - l < u[1] && x + l > u[0])) continue; used.push([x - l, x + l]); g.fillStyle = '#225023'; g.beginPath(); g.moveTo(x, y + 2); g.lineTo(x - 4, y + 9); g.lineTo(x + 4, y + 9); g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(n, x, y - 2); g.fillText(n, x, y - 2); }
}
let tops = [];
// On the photo one finger moves the line and nothing else; two fingers move and enlarge the photo and nothing else. In the strip a tap goes to a direction.
function fingers(c, flat) {
  const P = new Map(); let two = false, begun = false;
  c.addEventListener('pointerdown', e => {
    if (mode !== 'unsure') return; e.preventDefault(); c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 1) { two = begun = false; } else if (!flat && P.size === 2) { two = true; if (begun) { move(begun); grip = false; begun = false; paint(); } }      // the first finger was only the start of a pinch
  });
  c.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o || mode !== 'unsure') return; const n = [e.clientX, e.clientY], dx = n[0] - o[0], dy = n[1] - o[1];
    if (two) { P.set(e.pointerId, n); if (P.size !== 2) return; const q = [...P].find(x => x[0] !== e.pointerId)[1], b = c.getBoundingClientRect(), A = Math.hypot(o[0] - q[0], o[1] - q[1]), B = Math.hypot(n[0] - q[0], n[1] - q[1]); return zoom(A > 20 && B > 20 ? B / A : 1, (o[0] + q[0]) / 2 - b.left, (o[1] + q[1]) / 2 - b.top, dx / 2, dy / 2); }
    if (!begun) { if (Math.hypot(dx, dy) < 5) return; stop(); begun = { ...pose }; grip = !flat; } P.set(e.pointerId, n);
    const k = 1 / ($('stage').clientWidth / photo.W * eye.z) / pose.f / M.RAD; move({ ...pose, yaw: pose.yaw - (flat ? dx / c.clientWidth * ACROSS : dx * k), pitch: pose.pitch + (flat ? 0 : dy * k) });
  });
  const up = e => {
    if (!P.delete(e.pointerId) || P.size) return; const moved = begun; begun = false; grip = false; if (mode !== 'unsure' || two) return; paint();
    if (moved) settle(); else if (flat && e.type === 'pointerup') { stop(); run({ ...pose, yaw: pose.yaw + ((e.clientX - c.getBoundingClientRect().left) / c.clientWidth - .5) * ACROSS }, settle); }
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}
fingers($('pic')); fingers($('strip'), true);
$('strip').onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, .3], ArrowDown: [0, -.3] }[e.key]; if (!k) return; e.preventDefault(); stop(); move({ ...pose, yaw: pose.yaw + k[0], pitch: pose.pitch + k[1] }); settle(); };
// The buttons enlarge the photo around the line.
for (const [b, k] of [['picBig', 1.5], ['picSmall', 1 / 1.5]]) $(b).onclick = () => { const w = $('stage').clientWidth, h = $('stage').clientHeight, y = (photo.H / 2 - rise(pose, middle(pose), pose.f)) * w / photo.W * eye.z + eye.y; zoom(k, w / 2, hold(y, 0, h)); };
$('lineSize').oninput = e => { const v = +e.target.value; stop(); resize(first.f * 1.6 ** v); }; $('lineTilt').oninput = e => { const v = +e.target.value; stop(); move({ ...pose, roll: v }); };
$('reset').onclick = () => { stop(); settled = null; zoom(0, 0, 0); move(first); held = first.held; tell(); };
// Confirmed: the app tries once more in that direction. If it still cannot be sure, the names are shown as lined up by the person.
$('fits').onclick = () => { stop(); lined = { ...pose }; photo.sensor = { yaw: pose.yaw }; note('lined up by hand', `facing ${pose.yaw.toFixed(1)}, view ${view(pose.f).toFixed(0)}, height ${pose.pitch.toFixed(1)}, tilt ${pose.roll.toFixed(1)}`); set('fit'); scrollTo({ top: 0 }); compare(); };
function byHand() { const points = []; for (let b = -75; b <= 75; b += .25) points.push([lined.yaw + b, true]); pose = lined; lined = null; result({ pose, points }); out.hand = true; note('names', out.shown.map(x => x.p.name).slice(0, 9).join(', ')); }
$('again').onclick = () => { out = null; line = fresh(); held = false; set('unsure'); };

/* ---------- drawing the ridge by hand ---------- */
$('draw').onclick = () => { finger = null; line = fresh(); set('draw'); $('stage').scrollIntoView({ block: 'start' }); };
$('cancel').onclick = () => { line = fresh(); why = ''; set(out ? 'found' : 'unsure'); };
let finger = null; const spot = e => { const b = $('pic').getBoundingClientRect(); return [Math.max(0, Math.min(b.width, e.clientX - b.left)), Math.max(0, Math.min(b.height, e.clientY - b.top))]; };
// After a drawing that did not match, a new stroke replaces only the stretch it covers.
$('pic').addEventListener('pointerdown', e => { if (finger != null || !['draw', 'noFit'].includes(mode)) return; e.preventDefault(); finger = e.pointerId; $('pic').setPointerCapture(finger); line.now = [spot(e)]; paint(); });
$('pic').addEventListener('pointermove', e => { if (e.pointerId !== finger || !line.now) return; const q = spot(e), l = line.now[line.now.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 2) { line.now.push(q); paint(); } });
$('pic').addEventListener('pointercancel', e => { if (e.pointerId === finger) { finger = null; line.now = null; paint(); } });
$('pic').addEventListener('pointerup', e => {
  if (e.pointerId !== finger) return; finger = null; const s = line.now, w = $('stage').clientWidth; line.now = null; if (!s || D.span(s) < D.TAP) return paint();
  line.strokes.push(s); line.stroke = D.joined(line.strokes, w); if (D.span(line.stroke) < .5 * w) return set('draw');
  set('fit'); compare(line.stroke);
});

/* ---------- sheets ---------- */
function open(p) {
  const height = (p.approx ? L.approx : '') + p.height + ' m', km = (p.distance / 1000).toLocaleString(code, { maximumFractionDigits: p.distance < 10000 ? 1 : 0 }) + ' km'; $('test').hidden = true;
  $('pName').textContent = p.name; $('pFacts').textContent = fill(L.facts, { h: height, d: km, p: facing(p.bearing) }); window.Card($('card'), p, { L, text, code, about, trails }); $('peak').hidden = false; $('peak').focus({ preventScroll: true });
}
const shut = () => { $('peak').hidden = $('test').hidden = true; };
document.querySelectorAll('.shut').forEach(b => { b.onclick = shut; }); document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
$('data').onclick = () => { $('peak').hidden = true; $('log').value = ['Mountain-AI photo v1', new Date().toISOString(), ...log, navigator.userAgent].join('\n'); $('copy').textContent = W.copy; $('test').hidden = false; $('test').focus({ preventScroll: true }); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('log').value); $('copy').textContent = W.copied; } catch (e) { $('log').focus(); $('log').select(); } };
addEventListener('resize', size);

(async () => {
  const kept = store.get(); $('file').disabled = true;
  try { await speak('it'); if (kept && kept !== 'it' && LANGS[kept]) await speak(kept).catch(() => {}); $('file').disabled = false; } catch (e) { $('state').hidden = false; $('say').textContent = 'La pagina non si è caricata. Ricaricala.'; return; }
  [about, trails] = await Promise.all(['descriptions.json', 'trails.json'].map(n => load(n).catch(() => ({}))));
})();
}
