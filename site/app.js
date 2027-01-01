{
const $ = id => document.getElementById(id), E = window.Engine, NS = 'mountain-panorama';
const pano = $('pano'), map = $('map'), pc = pano.getContext('2d'), mc = map.getContext('2d');
// The page always opens in Italian. A language chosen with the switch is kept on this device.
// To add one: a file in lang/ and an entry here.
const LANGS = { it: 'Italiano', en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', sv: 'Svenska' };
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
let code = 'it', L, text = {};
const fill = (s, v) => s.replace(/\{(\w)\}/g, (m, k) => v[k]);
const facing = a => L.points[Math.round(((a % 360) + 360) % 360 / 45) % 8];
const START = { name: 'Pescasseroli', lat: 41.8081, lon: 13.7894 };
const PLACES = [['Pescasseroli'], ['Arce'], ['Sora'], ['Roccasecca', 98]];   // quick starts, and which way to face first: Roccasecca looks at Monte Cairo
const KX = Math.cos(42.7 * E.RAD);                       // width of a degree of longitude against latitude
let T, peaks = [], towns = [], index, V = null, vis = [], spot = null, sel = null, shown = [];
let face = 0, fov = 60, stretch = 2, job = 0;
let mapView = { lat: 41.9, lon: 13.7, z: 420 }, relief = null;   // z: px per degree of latitude
const wrap = a => ((a + 540) % 360) - 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const km = m => m < 10000 ? (m / 1000).toLocaleString(code, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km' : Math.round(m / 1000) + ' km';
const height = p => (p.approx ? L.approx : '') + p.height + ' m';
let about = {}, trails = {};                             // pop-up texts and trails, by OpenStreetMap id
const rich = p => !!(about[p.id] || trails[p.id]);
const dark = () => getComputedStyle(document.body).colorScheme === 'dark' || document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
const load = async n => { const r = await fetch(n); if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); };

function size(c, most = 2) {
  const r = Math.min(most, devicePixelRatio || 1), w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return r;
}

/* ---------- panorama ---------- */
const DAY = { sky: ['#8fbfd6', '#e3eff2'], near: [58, 88, 46], mid: [118, 142, 118], far: [184, 204, 208], foot: '#2F4F26', ink: '#1E3A1C', line: [[24, 40, 18], [92, 118, 122]] };
const NIGHT = { sky: ['#07130f', '#24463c'], near: [14, 27, 21], mid: [32, 56, 48], far: [62, 94, 86], foot: '#08110d', ink: '#EEF3EE', line: [[176, 206, 186], [118, 150, 142]] };
const GREEN = '#225023', YELLOW = '#F5E85A', BLACK = '#1D1D1B';     // name plates: black on yellow
let horizon = 0, rough = false;                         // rough: fewer pixels while a finger turns the view
/* Outlines. Where the next thing seen above is much farther, or is the sky, a ridge ends. These points are joined from
   one direction to the next into lines, once for each viewpoint, so the picture can be turned without the lines changing.
   A line starts where the step in distance is clear and goes on while a small one is left. */
const STEP = 360 / E.RAYS;
function outlines(V) {
  const done = [], sky = []; let open = [];
  for (let k = 0; k <= E.RAYS; k++) {
    const r = k % E.RAYS, e = V.start[r + 1], next = [];
    for (let i = V.start[r]; i < e; i++) {
      const d = V.dist[i], far = i + 1 === e, step = far ? Infinity : V.dist[i + 1] - d; if (step <= d * .025 + 60) continue;
      const a = V.angle[i], depth = far ? 9 : Math.log(V.dist[i + 1] / d);
      if (far) sky.push(a);
      let best = null, m = .05 + 60 / d;
      for (const c of open) { const q = Math.abs(Math.log(d / c.last)); if (!c.used && q < m && Math.abs(a - c.angle[c.angle.length - 1]) < .35) { m = q; best = c; } }
      if (!best && step <= d * .07 + 120) continue;
      if (!best) { best = { from: k, angle: [], dist: 0, depth: 0 }; done.push(best); }
      best.used = true; best.last = d; best.angle.push(a); best.dist += d; best.depth += Math.min(depth, 1.2); next.push(best);
    }
    for (const c of next) c.used = false;
    open = next;
  }
  const soft = a => a.map((v, i) => i && i < a.length - 1 ? (a[i - 1] + 2 * v + a[i + 1]) / 4 : v);
  // Short pieces are roughness of the terrain, not ridges.
  return { sky, lines: done.filter(c => c.angle.length * STEP > .5).map(c => ({ from: c.from, angle: soft(c.angle), dist: c.dist / c.angle.length, depth: c.depth / c.angle.length })) };
}
function strokes(r, W, ppd, up, y0, C) {
  const left = face - fov / 2, tint = d => { const f = Math.min(1, Math.log1p(d / 6000) / Math.log1p(18)); return C.line[0].map((v, i) => Math.round(v + (C.line[1][i] - v) * f)); };
  const run = (from, angle) => {
    for (const turn of [-360, 0, 360]) {
      const x = k => ((from + k) * STEP + turn - left) * ppd, a = Math.max(0, Math.floor((left - turn) / STEP - from) - 1), b = Math.min(angle.length - 1, Math.ceil((left + fov - turn) / STEP - from) + 1);
      if (b <= a) continue;
      pc.moveTo(x(a), y0 - angle[a] * up); for (let k = a + 1; k <= b; k++) pc.lineTo(x(k), y0 - angle[k] * up);
    }
  };
  pc.lineJoin = pc.lineCap = 'round';
  // Far lines first and finer. A line is stronger the more depth lies behind the ridge.
  for (const l of [...V.lines.lines].sort((a, b) => b.dist - a.dist)) {
    const k = Math.min(1, l.depth / 1.2); pc.strokeStyle = `rgba(${tint(l.dist)},${.45 + .5 * k})`; pc.lineWidth = (.9 + .9 * k) * r;
    pc.beginPath(); run(l.from, l.angle); pc.stroke();
  }
  pc.strokeStyle = `rgba(${C.line[0]},.92)`; pc.lineWidth = 2 * r; pc.beginPath(); run(0, V.lines.sky); pc.stroke();
}
function draw() {
  if (three) { if (V) three.draw(moving); return; }
  const r = size(pano, rough ? 2 : 3), W = pano.width, H = pano.height, C = dark() ? NIGHT : DAY, ppd = W / fov, up = ppd * stretch;
  const sky = pc.createLinearGradient(0, 0, 0, H * .8); sky.addColorStop(0, C.sky[0]); sky.addColorStop(1, C.sky[1]);
  pc.fillStyle = sky; pc.fillRect(0, 0, W, H);
  if (!V) return;
  // Keep the skyline of this view in the lower part, leaving the top for names.
  let top = -90, low = 90;
  for (let i = 0; i <= 60; i++) { const a = E.skyline(V, ((face + (i / 60 - .5) * fov) % 360 + 360) % 360); top = Math.max(top, a); low = Math.min(low, a); }
  const room = 190 * r;
  horizon = Math.max(room + top * up, H * .66 + (top + low) / 2 * up);
  const y0 = horizon, img = pc.getImageData(0, 0, W, H), px = img.data;
  const foot = [1, 3, 5].map(i => parseInt(C.foot.slice(i, i + 2), 16));
  for (let x = 0; x < W; x++) {
    const b = ((face + (x + .5 - W / 2) / ppd) % 360 + 360) % 360, k = Math.floor(b / 360 * E.RAYS + .5) % E.RAYS;
    let y = H;
    for (let i = V.start[k], e = V.start[k + 1]; i < e; i++) {
      const t = Math.max(0, Math.round(y0 - V.angle[i] * up)); if (t >= y) continue;
      const d = V.dist[i], h = Math.min(1, Math.log1p(d / 6000) / Math.log1p(18)), first = i === V.start[k];
      const A = h < .5 ? C.near : C.mid, B = h < .5 ? C.mid : C.far, f = h < .5 ? h * 2 : h * 2 - 1, s = 1 + (V.light[i] / 255 - .62) * .75 * (1 - h * .55);
      let R = (A[0] + (B[0] - A[0]) * f) * s, G = (A[1] + (B[1] - A[1]) * f) * s, L = (A[2] + (B[2] - A[2]) * f) * s;
      if (first) { R = foot[0]; G = foot[1]; L = foot[2]; }
      for (let q = y - 1; q >= t; q--) { const o = (q * W + x) * 4; px[o] = R; px[o + 1] = G; px[o + 2] = L; }
      y = t; if (!y) break;
    }
  }
  pc.putImageData(img, 0, 0);
  strokes(r, W, ppd, up, y0, C);
  labels(r, W, H, ppd, up, y0, C); compass(r, W, H, ppd, C);
}
const at = (p, W, ppd) => W / 2 + wrap(p.bearing - face) * ppd;
const NAME = r => `700 ${15 * r}px 'Monte Sans','Segoe UI',sans-serif`, NUM = r => `400 ${15 * r}px 'Monte Sans','Segoe UI',sans-serif`;
const short = n => { const s = n.split(/ - | \(/)[0]; return s.length > 26 ? s.slice(0, 25) + '…' : s; };
function labels(r, W, H, ppd, up, y0, C) {
  const gap = 27 * r, least = .5 * fov / 60, most = Math.max(8, Math.round(W / r / 62)), names = new Set();
  shown = [];
  // vis is already in order of weight. Big tops first, then the hills nearby fill the room that is left.
  const big = vis.filter(p => p !== sel && p.weight >= least), hills = vis.filter(p => p !== sel && p.weight < least && p.distance <= E.HILL), last = big.length + (sel ? 1 : 0);
  for (const [i, p] of [...(sel ? [sel] : []), ...big, ...hills].entries()) {
    if (shown.length >= (i < last ? most : most + 4)) { if (i < last) continue; break; }
    const x = at(p, W, ppd); if (x < 8 * r || x > W - 26 * r) continue;
    const n = short(p.name), y = y0 - p.angle * up; if (y > H - 64 * r) continue;      // below the picture or behind the buttons
    pc.font = `700 ${15 * r}px 'Monte Sans','Segoe UI',sans-serif`; if (p !== sel && x + (pc.measureText(n + ' 0000 m').width + 6 * r) * .53 > W) continue;
    if (shown.some(s => Math.abs(s.x - x) < gap) || (names.has(n) && p !== sel)) continue;
    names.add(n); shown.push({ p, x, y, n });
  }
  if (!shown.length) return;
  const base = Math.max(158 * r, Math.min(...shown.map(s => s.y)) - 22 * r), A = -58 * E.RAD;
  for (const s of shown) {
    const on = s.p === sel, plate = on || rich(s.p), hs = (s.p.approx ? '~' : '') + s.p.height + ' m';
    pc.strokeStyle = pc.fillStyle = on ? YELLOW : C.ink; pc.lineWidth = (on ? 3 : 1) * r;
    if (on) { pc.shadowColor = GREEN; pc.shadowBlur = 5 * r; }
    pc.beginPath(); pc.moveTo(s.x, base); pc.lineTo(s.x, s.y - 3 * r); pc.stroke();
    pc.beginPath(); pc.moveTo(s.x, s.y + r); pc.lineTo(s.x - 5 * r, s.y - 7 * r); pc.lineTo(s.x + 5 * r, s.y - 7 * r); pc.fill(); pc.shadowBlur = 0;
    pc.save(); pc.translate(s.x + 3 * r, base - 5 * r); pc.rotate(A);
    pc.font = NAME(r); const w = pc.measureText(s.n + ' ').width; pc.font = NUM(r); const all = w + 2 * r + pc.measureText(hs).width;
    if (plate) { pc.fillStyle = YELLOW; pc.fillRect(-6 * r, -16 * r, all + 12 * r, 22 * r); }
    pc.font = NAME(r); pc.fillStyle = plate ? BLACK : C.ink; pc.fillText(s.n, 0, 0);
    pc.font = NUM(r); pc.fillStyle = plate ? BLACK : C.ink; pc.fillText(hs, w + 2 * r, 0); pc.restore();
    s.w = w; s.base = base;
  }
}
function compass(r, W, H, ppd, C) {
  pc.font = `600 ${14 * r}px 'Monte Sans','Segoe UI',sans-serif`; pc.textAlign = 'center';
  const step = fov > 50 ? 15 : 5, N = L.letters;
  for (let b = Math.ceil((face - fov / 2) / step) * step; b <= face + fov / 2; b += step) {
    const x = W / 2 + (b - face) * ppd, k = (b % 360 + 360) % 360;
    pc.fillStyle = 'rgba(255,255,255,.92)'; pc.fillRect(x, 0, r, 7 * r);
    pc.fillStyle = C.ink; if (x > 16 * r && x < W - 16 * r) pc.fillText(k % 45 ? k + '°' : N[k / 45], x, 21 * r);
  }
  pc.textAlign = 'left';
}

/* ---------- map ---------- */
function makeRelief() {
  const F = T.far, c = document.createElement('canvas'), D = dark(); c.width = F.w; c.height = F.h;
  const g = c.getContext('2d'), im = g.createImageData(F.w, F.h), p = im.data, d = F.d;
  const sea = D ? [18, 37, 31] : [201, 221, 228], lo = D ? [28, 46, 38] : [226, 234, 222], hi = D ? [98, 124, 112] : [122, 142, 126];
  for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) {
    const i = y * F.w + x, o = i * 4, h = d[i]; p[o + 3] = 255;
    if (h <= 0) { p[o] = sea[0]; p[o + 1] = sea[1]; p[o + 2] = sea[2]; continue; }
    const s = 1 + clamp(((d[i + (x < F.w - 1 ? 1 : 0)] - d[i - (x ? 1 : 0)]) + (d[i + (y < F.h - 1 ? F.w : 0)] - d[i - (y ? F.w : 0)])) / 1100, -.45, .3), t = Math.min(1, h / 2300);
    for (let k = 0; k < 3; k++) p[o + k] = (lo[k] + (hi[k] - lo[k]) * t) * s;
  }
  g.putImageData(im, 0, 0); relief = { c, D };
}
const toMap = (la, lo, r) => [map.width / 2 + (lo - mapView.lon) * mapView.z * KX * r, map.height / 2 - (la - mapView.lat) * mapView.z * r];
function drawMap() {
  if (!T || !T.far) return;
  if (!relief || relief.D !== dark()) makeRelief();
  const r = size(map), W = map.width, H = map.height, z = mapView.z * r, D = relief.D;
  mc.fillStyle = D ? '#12251f' : '#c9dde4'; mc.fillRect(0, 0, W, H);
  const [x0, y0] = toMap(E.NORTH, E.WEST, r); mc.imageSmoothingEnabled = true;
  mc.drawImage(relief.c, x0, y0, 8 * z * KX, 5 * z);
  // Dim everything outside the pilot area.
  mc.beginPath(); mc.rect(0, 0, W, H);
  for (const g of index.pilot) g.forEach(([lo, la], i) => { const [x, y] = toMap(la, lo, r); i ? mc.lineTo(x, y) : mc.moveTo(x, y); });
  mc.fillStyle = D ? 'rgba(12,23,18,.6)' : 'rgba(255,255,255,.62)'; mc.fill('evenodd');
  if (spot) {
    const from = three && three.ready && three.eye ? three.place(three.eye.x, three.eye.z) : spot, [x, y] = toMap(from.lat, from.lon, r), a = (face - fov / 2 - 90) * E.RAD, b = (face + fov / 2 - 90) * E.RAD, R = Math.max(70 * r, z * .45);
    mc.fillStyle = 'rgba(245,232,90,.5)'; mc.beginPath(); mc.moveTo(x, y); mc.arc(x, y, R, a, b); mc.fill();
  }
  const used = [], ink = D ? '#EEF3EE' : '#2F352C', halo = D ? '#0C1712' : '#fff';
  const text = (s, x, y, bold) => {
    mc.font = `${bold ? 700 : 500} ${14 * r}px 'Monte Sans','Segoe UI',sans-serif`; const w = mc.measureText(s).width;
    const box = [x - 4 * r, y - 14 * r, x + w + 4 * r, y + 6 * r];
    if (x + w > W || used.some(u => u[0] < box[2] && box[0] < u[2] && u[1] < box[3] && box[1] < u[3])) return false;
    used.push(box); mc.lineWidth = 3 * r; mc.lineJoin = 'round'; mc.strokeStyle = halo; mc.strokeText(s, x, y); mc.fillStyle = ink; mc.fillText(s, x, y); return true;
  };
  if (sel) { const [x, y] = toMap(sel.lat, sel.lon, r); mc.fillStyle = YELLOW; mc.beginPath(); mc.moveTo(x, y - 7 * r); mc.lineTo(x - 6 * r, y + 4 * r); mc.lineTo(x + 6 * r, y + 4 * r); mc.closePath(); mc.lineWidth = 3 * r; mc.strokeStyle = GREEN; mc.stroke(); mc.fill(); text(short(sel.name), x + 9 * r, y + 5 * r, true); }
  if (spot) { const [x, y] = toMap(spot.lat, spot.lon, r); used.push([x - 9 * r, y - 9 * r, x + 9 * r, y + 9 * r]); }
  let n = 0;
  for (const t of towns) {
    if (n >= 16) break; const [x, y] = toMap(t[1], t[2], r); if (x < 0 || y < 14 * r || x > W || y > H) continue;
    if (text(t[0], x + 6 * r, y + 5 * r)) { mc.beginPath(); mc.arc(x, y, 2.5 * r, 0, 7); mc.fill(); n++; }
  }
  if (spot) { const [x, y] = toMap(spot.lat, spot.lon, r); mc.beginPath(); mc.arc(x, y, 7 * r, 0, 7); mc.fillStyle = YELLOW; mc.fill(); mc.lineWidth = 3 * r; mc.strokeStyle = GREEN; mc.stroke(); }
}
const inPilot = (la, lo) => { let c = false; for (const g of index.pilot) for (let i = 0, j = g.length - 1; i < g.length; j = i++) if ((g[i][1] > la) !== (g[j][1] > la) && lo < (g[j][0] - g[i][0]) * (la - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c; };

/* ---------- text around the pictures ---------- */
let queued = false, still = 0;
// While the 3D view moves, the map and the list follow five times a second, to leave the time to the picture.
function refresh() { if (queued) return; queued = true; requestAnimationFrame(t => { queued = false; draw(); if (three && moving && t - still < 200) return; still = t; drawMap(); listing(); }); }
let listKey = '';
function listing() {
  if (!V || (three && !three.ready)) return;
  const inView = three ? three.names.map(n => known(n.p)).sort((a, b) => a.distance - b.distance) : vis.filter(p => Math.abs(wrap(p.bearing - face)) < fov / 2).sort((a, b) => b.size - a.size);
  $('count').textContent = three ? fill(L.count3, { n: inView.length }) : fill(L.count, { n: inView.length, m: vis.length, p: facing(face) });
  const top = inView.slice(0, 60), key = top.map(p => p.name + p.lat).join() + (sel ? sel.name + sel.lat : ''); if (key === listKey) return; listKey = key;
  $('list').replaceChildren(...top.map(p => {
    const b = document.createElement('button'); b.className = (p === sel ? 'on ' : '') + (rich(p) ? 'more' : '');
    for (const [t, s] of [['b', p.name], ['span', (p.approx ? '~' : '') + p.height + ' m'], ['span', km(p.distance)]]) { const e = document.createElement(t); e.textContent = s; b.append(e); }
    b.onclick = () => { choose(p, true); }; return b;
  }));
}
const make = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, url) => { if (!/^https:\/\//.test(url || '')) return make('span', text); const a = make('a', text); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };
function choose(p, turn) {
  sel = p; if (!three && p && turn && Math.abs(wrap(p.bearing - face)) > fov * .35) face = p.bearing;
  $('sel').textContent = advice();
  $('peak').hidden = !p; if (p) { card(p); $('peak').focus({ preventScroll: true }); } if (three && p && turn) three.visit(p); else if (three && !p) three.uncover(); refresh();
}
// The line under the picture says what can be done there.
const advice = () => three ? (matchMedia('(pointer: coarse)').matches ? L.touch3 : L.mouse3) : vis.length ? L.tap : L.blind;
// The pop-up. Anything unknown is left out.
function card(p) {
  $('pName').textContent = p.name;
  $('pFacts').textContent = fill(L.facts, { h: height(p), d: km(p.distance), p: facing(p.bearing) });
  const box = $('more'), a = about[p.id] || {}, t = trails[p.id] || {}; box.replaceChildren(); box.scrollTop = 0;
  // A sentence without a translation is shown in Italian, and says so.
  const say = x => { const e = make('span', text[x] || x); if (code !== 'it' && !text[x]) { e.lang = 'it'; e.append(make('small', L.only)); } return e; };
  if (p.behind) box.append(make('p', L.behind));
  if (p.main) box.append(make('p', fill(L.main, { h: height(p.main) })));
  if (p.place) box.append(make('p', L.place));
  if (a.it) { const e = make('p'); e.append(say(a.it)); box.append(e); }
  if (a.article) { const e = make('p'); e.append(link(L.article, a.article)); box.append(e); }
  if (a.source) { const s = make('small', L.source); a.source.split(' ; ').forEach((u, i) => { if (i) s.append(', '); let n = u; try { n = new URL(u).hostname.replace(/^www\./, ''); } catch (e) {} s.append(link(n, u)); }); box.append(s); }
  const group = (title, rows, row) => { if (!rows || !rows.length) return; const u = make('ul'); rows.forEach(r => u.append(row(r))); box.append(make('h3', title), u); };
  const item = (name, url, info, flag) => { const li = make('li'), d = make('div'), b = make('b'); b.append(link(name, url)); d.append(b); if (info) d.append(make('small', info)); if (flag) li.append(make('span', flag, 'flag')); li.append(d); return li; };
  const note = t => { const e = make('small', t); e.style.marginBottom = '4px'; return e; };
  // Closures come first. The page never says that a trail is open.
  const limit = x => { const e = make('p', '', 'limit'); if (!(x.review_by >= new Date().toISOString().slice(0, 10))) { e.append(L.recheck + ' ', link(L.park, x.park_url)); return e; } e.append(say(x.text.it), ' '); if (x.source) e.append(link(L.src, x.source)); return e; };
  if (t.access && t.access.length) box.append(make('h3', L.limits), ...t.access.map(limit));
  const trail = r => { const li = item(r.name || r.ref, r.url, [L.grade[r.difficulty] || r.difficulty, r.length_km && (+r.length_km.toFixed(1)).toLocaleString(code) + ' km', r.ascent_m && Math.round(r.ascent_m) + ' ' + L.up, r.time_forward && r.time_forward.replace(/^0/, '') + '\u00a0h'].filter(Boolean).join(', '), r.ref); (r.restrictions || []).forEach(x => li.lastChild.append(limit(x))); return li; };
  const all = t.trails || [];
  if (t.no_summit_trail) { const e = make('p'); e.append(say(t.no_summit_trail.it)); e.style.marginTop = '12px'; box.append(e); }
  group(L.summit, all.filter(r => r.reach === 'summit'), trail);
  const by = all.filter(r => r.reach !== 'summit'); group(L.close, by, trail); if (by.length) box.lastChild.before(note(L.closeNote));
  if (all.length) { const e = make('p', L.check + ' '); e.style.marginTop = '12px'; e.append(link(L.park, 'https://www.parcoabruzzo.it/rete-sentieristica.php')); box.append(e); }
  group(L.huts, t.huts, r => item(r.name, r.url, r.distance_km && r.distance_km.toLocaleString(code) + ' km')); if (t.huts && t.huts.length) box.lastChild.before(note(L.hutNote));
  const season = s => ({ 'all year, booking required': L.allyear + ', ' + L.booking, 'spring, autumn': L.spring, winter: L.winter })[s] || '';
  group(L.acts, t.activities, r => item(text[r.text.it] || r.text.it, r.url, season(r.season)));
}

/* ---------- drawing or 3D ---------- */
let scene = null, three = null, moving = false;         // scene: the 3D view once it was opened; three: the same while it is on screen
const rowOf = p => p && peaks.find(q => E.NORTH - q[1] / 3600 === p.lat && E.WEST + q[2] / 3600 === p.lon) || null;
// A peak of the 3D view as the card wants it: seen from the chosen place, also when it is hidden from there.
function known(q) {
  const lat = E.NORTH - q[1] / 3600, lon = E.WEST + q[2] / 3600;
  return vis.find(p => p.lat === lat && p.lon === lon) || { name: q[0], height: q[3], approx: !!q[4], id: q[8], place: !!q[9], lat, lon, ...E.toward(spot.lat, spot.lon, lat, lon) };
}
const enter = () => three.open(spot, face, sel).catch(() => { leave(); $('sel').textContent = L.fail; });
function show() {
  const on = !!three; pano.hidden = on; $('relief').hidden = $('around').hidden = !on; for (const [id, x] of [['flat', !on], ['solid', on]]) $(id).setAttribute('aria-pressed', x);
  tall(); listKey = ''; if (V) $('sel').textContent = advice(); refresh();
}
function leave() { if (!three) return; three.close(); three = null; moving = false; show(); }
function solid() {
  if (three) return;
  try {
    if (!scene) {
      const [glass, ink] = [0, 1].map(() => document.createElement('canvas')); ink.tabIndex = 0; ink.setAttribute('role', 'img'); ink.setAttribute('aria-label', L.a3d); $('relief').replaceChildren(glass, ink);
      let chosen = null, row = null;
      scene = new window.Relief3D({
        glass, ink, terrain: T, peaks, towns,
        look: () => { if (chosen !== sel) { chosen = sel; row = rowOf(sel); } return { dark: dark(), sel: row, short, rich: q => !!(about[q[8]] || trails[q[8]]), colours: { yellow: YELLOW, green: GREEN, black: BLACK } }; },
        keep: () => [$('tools'), $('mode'), $('around')].map(e => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight]),
        // On a phone the card lies over the lower part of the picture: the peak moves up into the part left free.
        lift: () => { const v = $('view').getBoundingClientRect(), c = $('peak').getBoundingClientRect(); return sel && c.width > v.width * .8 ? clamp((v.bottom - c.top) / v.height, 0, .7) : 0; },
        changed: on => { moving = !!on; if (!three) return; face = three.cam.face; $('north').firstChild.style.transform = `rotate(${-face}deg)`; refresh(); },
        tap: q => choose(q && known(q), true),
        lost: () => { leave(); scene = null; }
      });
    }
    three = scene; show(); if (V) enter();
  } catch (e) { scene = three = null; show(); $('sel').textContent = L.no3d; }
}

/* ---------- moving to a new place ---------- */
async function go(to) {
  if (!inPilot(to.lat, to.lon)) { $('hint').textContent = L.outside; return; }
  $('hint').textContent = to.exact ? fill(L.exact, { n: to.exact }) : L.hint;
  const me = ++job; if (three) three.close(); spot = to; V = null; vis = []; sel = null; $('peak').hidden = true; $('sel').textContent = ''; $('list').replaceChildren(); $('count').textContent = ''; listKey = '';
  naming(); if (to.face != null) face = to.face;
  const wait = (t, f) => { if (me === job) { $('wait').hidden = false; $('waitText').textContent = t; $('bar').style.width = f * 100 + '%'; } };
  wait(L.start, 0); refresh();
  try {
    await T.around(to.lat, to.lon, (a, b) => wait(fill(L.part, { a, b }), a / b * .6)); if (me !== job) return;
    const v = await E.trace(T, to.lat, to.lon, f => { if (me !== job) throw new Error('replaced'); wait(L.ridges, .6 + f * .4); }); if (me !== job) return;
    V = v; V.lines = outlines(V); vis = E.visible(V, peaks, T);
    // Peaks with something to read are named first and from farther away.
    for (const p of vis) p.weight = p.size * (rich(p) ? 2 : 1);
    vis.sort((a, b) => b.weight - a.weight);
    if (to.face == null) face = best();
    $('wait').hidden = true; choose(null); if (three) enter();
    store.set(NS, JSON.stringify({ name: to.name, near: to.near, lat: to.lat, lon: to.lon, face: Math.round(face) }));
  } catch (e) { if (me === job) wait(L.fail, 0); }
}
const naming = () => { $('title').textContent = spot ? (spot.near ? fill(L.near, { t: spot.name }) : spot.name) : L.app; };
// A spot on the map, called after the closest town.
function spotAt(lat, lon) {
  let n = null, m = 6000; for (const t of towns) { const d = E.toward(lat, lon, t[1], t[2]).distance; if (d < m) { m = d; n = t[0]; } }
  return { name: n || lat.toFixed(3) + ', ' + lon.toFixed(3), near: !!n && m >= 600, lat, lon };
}
// The phone's own position. Pages shown inside another page cannot read it, so the button is left out there.
const canLocate = 'geolocation' in navigator && isSecureContext && self === top;
function locate(quiet) {
  if (!index) return Promise.resolve(false);
  $('hint').textContent = $('mine').textContent = L.locating; $('mine').disabled = true;
  return new Promise(done => {
    const end = (ok, msg) => { $('mine').disabled = false; $('mine').textContent = L.mine; if (!ok && !quiet) $('hint').textContent = $('sel').textContent = msg; done(ok); };
    navigator.geolocation.getCurrentPosition(({ coords: c }) => {
      if (!inPilot(c.latitude, c.longitude)) return end(false, L.outside);
      mapView = { lat: c.latitude, lon: c.longitude, z: Math.max(mapView.z, 900) };
      end(true); go({ ...spotAt(c.latitude, c.longitude), exact: Math.max(1, Math.round(c.accuracy)) });
    }, e => end(false, e.code === 1 ? L.deny : L.noloc), { enableHighAccuracy: true, timeout: quiet ? 8000 : 20000, maximumAge: quiet ? 30000 : 0 });
  });
}
// First look: the direction where the visible peaks look largest together.
function best() { let b = 0, m = -1; for (let a = 0; a < 360; a += 10) { let s = 0; for (const p of vis) if (Math.abs(wrap(p.bearing - a)) < fov * .4) s += Math.min(p.size, 3) ** 1.5; if (s > m) { m = s; b = a; } } return b; }

/* ---------- search ---------- */
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, ' ');
let hits = [], cur = -1;
function search() {
  const s = plain($('q').value.trim()), box = $('hits'); hits = []; cur = -1;
  const m = $('q').value.match(/^\s*(\d{2}(?:\.\d+)?)[°\s,;]+(\d{1,2}(?:\.\d+)?)°?\s*$/);
  if (m) hits.push({ name: `${m[1]}, ${m[2]}`, lat: +m[1], lon: +m[2], note: L.coords });
  else if (s.length > 1) {
    const rank = n => { const q = plain(n), i = q.indexOf(s); return i < 0 ? 9 : q === s ? 0 : i === 0 ? 1 : q[i - 1] === ' ' ? 2 : 5; }, all = [];
    towns.forEach((t, i) => { const k = rank(t[0]); if (k < 9) all.push([k + i / 9000, { name: t[0], lat: t[1], lon: t[2], note: L.town, town: true }]); });
    peaks.forEach((p, i) => { const k = rank(p[0]); if (k > 5 || p[9]) return; const la = E.NORTH - p[1] / 3600, lo = E.WEST + p[2] / 3600; if (inPilot(la, lo)) all.push([k + (3000 - p[3]) / 30000, { name: p[0], lat: la, lon: lo, note: `${L.peak}, ${p[3]} m` }]); });
    hits = all.sort((a, b) => a[0] - b[0]).slice(0, 12).map(a => a[1]);
    // Many peaks share a name, so say which one.
    for (const h of hits) if (!h.town && h.note !== L.coords) { let n = '', m = 1e9; for (const t of towns) { if (t[3] < 300) continue; const d = Math.hypot(t[1] - h.lat, (t[2] - h.lon) * KX); if (d < m) { m = d; n = t[0]; } } h.note += ', ' + n; }
  }
  box.replaceChildren(...hits.map((h, i) => { const b = document.createElement('button'), n = document.createElement('b'), t = document.createElement('span'); n.textContent = h.name; t.textContent = h.note; b.append(n, t); b.onclick = () => take(i); return b; }));
  if (!hits.length && s.length > 1) { const p = document.createElement('p'); p.textContent = L.none; box.append(p); }
  box.hidden = s.length < 2; $('q').setAttribute('aria-expanded', !box.hidden);
}
function take(i) { const h = hits[i]; if (!h) return; $('hits').hidden = true; $('q').value = ''; $('q').blur(); mapView = { lat: h.lat, lon: h.lon, z: Math.max(mapView.z, 220) }; go(h); }

/* ---------- hands ---------- */
function hands(c, move, tap, zoom) {
  const P = new Map(); let far = 0, gap = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) far = 0; gap = 0; });
  c.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); far += Math.hypot(dx, dy);
    if (P.size === 2) { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(g / gap); gap = g; far = 99; } else if (far > 5) move(dx, dy);
  });
  const up = e => { if (P.delete(e.pointerId) && e.type === 'pointerup' && far <= 5) { const b = c.getBoundingClientRect(); tap(e.clientX - b.left, e.clientY - b.top); } };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { if (c === pano && !e.ctrlKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) && !e.shiftKey && document.activeElement !== pano) return; e.preventDefault(); if (c === pano && Math.abs(e.deltaX) > Math.abs(e.deltaY)) move(-e.deltaX, 0); else zoom(Math.exp(-e.deltaY * .002)); }, { passive: false });
}
const zoomPano = k => { if (three) { if (three.ready) three.zoom(k, 300); return; } fov = clamp(fov / k, 20, 120); refresh(); }, zoomMap = k => { mapView.z = clamp(mapView.z * k, 60, 3000); refresh(); };
const turn = d => { face = ((face + d) % 360 + 360) % 360; refresh(); };
hands(pano, dx => { rough = true; turn(-dx * fov / pano.clientWidth); }, (x, y) => {
  const r = pano.width / pano.clientWidth; let b = null, m = 26 * r; x *= r; y *= r;
  for (const s of shown) { const lx = y < s.base ? s.x + (s.base - y) / Math.tan(58 * E.RAD) : s.x, d = Math.abs(lx - x); if (d < m) { m = d; b = s.p; } }
  if (!b) for (const p of vis) { const q = Math.hypot(at(p, pano.width, pano.width / fov) - x, horizon - p.angle * pano.width / fov * stretch - y); if (q < m) { m = q; b = p; } }
  choose(b);
}, zoomPano);
hands(map, (dx, dy) => { mapView.lon = clamp(mapView.lon - dx / mapView.z / KX, 9.5, 15.5); mapView.lat = clamp(mapView.lat + dy / mapView.z, 40.7, 44.7); refresh(); }, (x, y) => {
  const la = mapView.lat - (y - map.clientHeight / 2) / mapView.z, lo = mapView.lon + (x - map.clientWidth / 2) / mapView.z / KX;
  if (!T || !index) return;
  go(spotAt(la, lo));
}, zoomMap);
for (const n of ['pointerup', 'pointercancel']) pano.addEventListener(n, () => { if (rough) { rough = false; refresh(); } });
pano.addEventListener('keydown', e => { const k = { ArrowLeft: () => turn(-fov / 12), ArrowRight: () => turn(fov / 12), '+': () => zoomPano(1.25), '=': () => zoomPano(1.25), '-': () => zoomPano(.8) }[e.key]; if (k) { e.preventDefault(); k(); } });
$('in').onclick = () => zoomPano(1.35); $('out').onclick = () => zoomPano(1 / 1.35); $('mapIn').onclick = () => zoomMap(1.6); $('mapOut').onclick = () => zoomMap(1 / 1.6);
const tall = () => { const k = three ? three.tall : stretch; $('tall').textContent = k === 1 ? L.real : L.tall + k.toLocaleString(code); };
$('tall').onclick = () => { if (three) three.tall = { 1: 1.5, 1.5: 2, 2: 1 }[three.tall]; else stretch = stretch % 3 + 1; tall(); refresh(); };
$('flat').onclick = leave; $('solid').onclick = solid;
for (const [id, f] of [['north', () => three.go({ face: 0 }, 600)], ['left', () => three.go({ face: three.cam.face - 30 }, 350)], ['right', () => three.go({ face: three.cam.face + 30 }, 350)], ['home', () => three.home()]]) $(id).onclick = () => { if (three && three.ready) f(); };
$('shut').onclick = () => { choose(null); (three ? three.ink : pano).focus({ preventScroll: true }); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sel) choose(null); });
$('q').addEventListener('input', search);
$('q').addEventListener('keydown', e => { if (e.key === 'Escape') $('hits').hidden = true; if (e.key === 'Enter') { e.preventDefault(); take(Math.max(0, cur)); } if (/^Arrow(Up|Down)$/.test(e.key) && hits.length) { e.preventDefault(); cur = clamp(cur + (e.key === 'ArrowDown' ? 1 : -1), 0, hits.length - 1); [...$('hits').children].forEach((b, i) => { b.classList.toggle('on', i === cur); if (i === cur) b.scrollIntoView({ block: 'nearest' }); }); } });
document.addEventListener('pointerdown', e => { if (!$('find').contains(e.target)) $('hits').hidden = true; });
const watch = new ResizeObserver(refresh); watch.observe($('view')); watch.observe(map);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh);
const themes = new MutationObserver(refresh); themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
if (document.fonts) document.fonts.ready.then(refresh);

// Puts the page into a language. Everything on screen is redrawn, and the place, the view and the open peak stay.
async function speak(to) {
  const d = JSON.parse(new TextDecoder().decode(await load('lang/' + to + '.json')));
  code = to; L = d.ui; text = d.text; document.documentElement.lang = to; $('lang').value = to; document.title = L.app;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = L[e.dataset.t]; });
  document.querySelectorAll('[data-a]').forEach(e => { e.setAttribute('aria-label', L[e.dataset.a]); });
  if (scene) scene.ink.setAttribute('aria-label', L.a3d); $('q').placeholder = L.find; $('hits').hidden = true; tall(); naming(); listKey = '';
  if (!$('wait').hidden) $('waitText').textContent = L.start;
  if (spot) $('hint').textContent = spot.exact ? fill(L.exact, { n: spot.exact }) : L.hint;
  if (V) { $('sel').textContent = advice(); if (sel) card(sel); refresh(); }
}
for (const [k, n] of Object.entries(LANGS)) { const o = make('option', n); o.value = k; o.lang = k; $('lang').append(o); }
$('lang').onchange = async () => { const to = $('lang').value; try { await speak(to); store.set(NS + '-lang', to); } catch (e) { $('lang').value = code; } };
$('mine').onclick = () => locate(false);

(async () => {
  try {
    const kept = store.get(NS + '-lang'); await speak('it'); if (kept && kept !== 'it' && LANGS[kept]) await speak(kept).catch(() => {});
    const json = async n => JSON.parse(new TextDecoder().decode(await load(n))), extra = n => json(n).catch(() => ({}));
    if (innerWidth < 600) fov = 45;
    index = await json('index.json'); T = new E.Terrain(load, index);
    [, peaks, towns, about, trails] = await Promise.all([T.start(), json('peaks.json'), json('towns.json'), extra('descriptions.json'), extra('trails.json')]);
    $('places').append(...PLACES.map(([n, face]) => { const t = towns.find(t => t[0] === n), b = make('button', n); b.onclick = () => { mapView = { lat: t[1], lon: t[2], z: Math.max(mapView.z, 420) }; go({ name: n, lat: t[1], lon: t[2], face }); }; return b; }));
    $('mine').hidden = !canLocate; $('mode').hidden = false;
    // A link that ends in #3d opens the 3D view.
    if (location.hash === '#3d') solid();
    // The camera page hands over its place and direction after the #, which stays in the browser.
    const m = location.hash.match(/^#(\d+\.\d+),(\d+\.\d+),(\d+)$/);
    if (m && inPilot(+m[1], +m[2])) { mapView = { lat: +m[1], lon: +m[2], z: Math.max(mapView.z, 900) }; go({ ...spotAt(+m[1], +m[2]), face: +m[3] % 360 }); return; }
    // Someone who already allowed the location starts from it. The browser's question is never put up without a tap.
    if (canLocate && navigator.permissions) { const s = await navigator.permissions.query({ name: 'geolocation' }).catch(() => null); if (s && s.state === 'granted' && await locate(true)) return; }
    let to = START; try { const s = JSON.parse(store.get(NS)); if (s && inPilot(s.lat, s.lon)) to = s; } catch (e) {}
    mapView.lat = to.lat; mapView.lon = to.lon;
    go(to);
  } catch (e) { $('waitText').textContent = L ? L.dead : 'La pagina non si è caricata. Ricaricala.'; }
})();
}
