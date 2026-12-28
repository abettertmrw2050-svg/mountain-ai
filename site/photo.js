{
const $ = id => document.getElementById(id), cv = $('view'), g = cv.getContext('2d');
const SCORE = [
  ['Phone photos never used for tuning', '76'],
  ['Green from the picture alone', '10'],
  ['Green with compass and tilt', '14'],
  ['of those on a ridge I judged wrong', '0'],
  ['Fresh wrong places tried', '2,660'],
  ['of them turned green, before the last tightening', '1']
];
$('score').innerHTML = SCORE.map(([t, n]) => `<li class="r"><span>${t}</span><b>${n}</b></li>`).join('');
let samples = [], towns = [], run = 0, now = null, out = null, tick = 0, moving = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const worker = new Worker('photo-worker.js');
worker.onerror = e => tell('The matcher did not start', e.message || '');
const tell = (a, b = '', part = 0) => { $('say').textContent = a; $('more').textContent = b; $('bar').style.width = part * 100 + '%'; };

function draw() {
  if (!now) return;
  const box = $('stage').clientWidth, high = Math.min(innerHeight * .66, 720), k = Math.min(box / now.w, high / now.h), w = Math.round(now.w * k), h = Math.round(now.h * k), dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.drawImage(now.pic, 0, 0, w, h);
  if (!out) return;
  const s = w / out.W, stroke = (pts, col, wide, dash = []) => { g.setLineDash(dash); g.lineJoin = 'round'; g.lineWidth = wide; g.strokeStyle = col; g.beginPath(); let on = false; for (const p of pts) { if (!p) { on = false; continue; } on ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s); on = true; } g.stroke(); g.setLineDash([]); };
  if (out.step !== 'done') {                                    // searching: thin white line, sweeping
    const n = out.line.length, to = calm ? n : Math.floor((tick % 90) / 60 * n), pts = []; for (let x = 0; x < Math.min(n, to); x++) pts.push([x, out.line[x]]);
    stroke(pts, '#0008', 3.5); stroke(pts, '#fff', 1.5); return;
  }
  const all = [], good = [], rest = [];
  for (let i = 0; i < out.x.length; i++) { const p = [out.x[i], out.y[i]], ok = out.fit[i] > 0; all.push(p); good.push(ok ? p : null); rest.push(ok ? null : p); }
  if (!out.green) { stroke(all, '#0009', 4.5, [10, 7]); stroke(all, '#FFB020', 2.5, [10, 7]); return; }
  stroke(rest, '#fff', 1.5); stroke(good, '#0B3D2E', 6); stroke(good, '#4DFF88', 3);
  // Names: the ones that stand out most first, up to eight (five on a phone), never overlapping.
  const used = []; let n = 0; g.textBaseline = 'middle';
  for (const p of out.shown) {
    const x = p.x * s, y = p.y * s; g.font = "700 15px 'Titillium Web',sans-serif"; const text = p.name, high2 = p.height ? (p.approx ? '~' : '') + p.height + ' m' : '', tw = g.measureText(text).width, bw = Math.max(tw, 44) + 14, bh = high2 ? 38 : 22;
    const bx = Math.max(2, Math.min(w - bw - 2, x - bw / 2)); let by = null;
    for (const t of [y - 26 - bh, y - 70 - bh, y - 114 - bh, y - 158 - bh, y - 10 - bh, y + 16, y + 60]) { if (t < 2 || t + bh > h - 2) continue; if (!used.some(u => bx < u[0] + u[2] + 4 && bx + bw + 4 > u[0] && t < u[1] + u[3] + 3 && t + bh + 3 > u[1])) { by = t; break; } }
    if (by === null) continue;
    used.push([bx, by, bw, bh]); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, by > y ? by : by + bh); g.lineTo(x, y); g.stroke();
    g.fillStyle = '#0B3D2E'; g.fillRect(bx, by, bw, bh); g.fillStyle = '#F7CB15'; g.fillText(text, bx + 7, by + 12);
    if (high2) { g.font = "400 13px 'Titillium Web',sans-serif"; g.fillStyle = '#fff'; g.fillText(high2, bx + 7, by + 28); }
    g.fillStyle = p.ridge ? '#4DFF88' : '#fff'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
    if (++n >= (w < 600 ? 5 : 8)) break;
  }
}
const spin = () => { tick++; draw(); if (out && out.step === 'done') moving = 0; else moving = requestAnimationFrame(spin); };

// Position, zoom and compass direction stored in a JPEG.
function exif(buf) {
  const v = new DataView(buf), r = {}; if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return r;
  let o = 2; while (o + 4 < v.byteLength) { const m = v.getUint16(o), n = v.getUint16(o + 2); if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) break; if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) return r; o += 2 + n; }
  const b = o + 10; if (b + 8 > v.byteLength) return r; const le = v.getUint16(b) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
  const read = at => { const t = {}, n = u16(b + at); for (let i = 0; i < n; i++) { const e = b + at + 2 + i * 12, tag = u16(e), type = u16(e + 2), c = u32(e + 4), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] || 1, p = size * c > 4 ? b + u32(e + 8) : e + 8;
    if (type === 2) t[tag] = String.fromCharCode(v.getUint8(p)); else if (type === 3) t[tag] = u16(p); else if (type === 4) t[tag] = u32(p); else if (type === 5) t[tag] = Array.from({ length: Math.min(c, 3) }, (_, k) => u32(p + k * 8) / u32(p + k * 8 + 4)); } return t; };
  try { const a = read(u32(b + 4)); if (a[0x8769]) r.f35 = read(a[0x8769])[0xA405]; if (a[0x8825]) { const s = read(a[0x8825]), d = q => q[0] + q[1] / 60 + (q[2] || 0) / 3600;
    if (s[2] && s[4]) { r.lat = d(s[2]) * (s[1] === 'S' ? -1 : 1); r.lon = d(s[4]) * (s[3] === 'W' ? -1 : 1); } if (s[17]) r.compass = s[17][0]; } } catch (e) { /* damaged tags: treat as missing */ }
  if (!isFinite(r.lat) || !isFinite(r.lon) || (!r.lat && !r.lon)) { delete r.lat; delete r.lon; } return r;
}
const inside = (a, o) => a > 41.2 && a < 44.2 && o > 9.6 && o < 15;

function start() {
  const k = Math.min(1, 1000 / Math.max(now.w, now.h)), c = document.createElement('canvas'); c.width = Math.round(now.w * k); c.height = Math.round(now.h * k);
  const q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(now.pic, 0, 0, c.width, c.height); const px = q.getImageData(0, 0, c.width, c.height).data.buffer;
  $('help').hidden = !now.sensor; $('aidtext').textContent = now.sensor && now.sensor.pitch == null ? 'Use the photo’s own compass' : 'Use compass and tilt (simulated, 12° off)';
  out = null; run++; $('checks').innerHTML = ''; $('note').textContent = ''; $('copy').hidden = true; tell('Reading the ridge…'); draw();
  worker.postMessage({ run, px, w: c.width, h: c.height, lat: now.lat, lon: now.lon, fov: now.fov, sensor: $('aid').checked ? now.sensor : null }, [px]);
}
worker.onmessage = ({ data: d }) => {
  if (d.run !== run) return;
  if (d.step === 'error') { out = null; draw(); return tell('Something failed', d.text); }
  if (d.step === 'line') { out = d; if (!moving) spin(); }
  else if (d.step === 'terrain') tell('Reading the ridge…', 'loading the terrain', d.part * .5);
  else if (d.step === 'trace') tell('Reading the ridge…', 'working out what is visible', .5 + d.part * .3);
  else if (d.step === 'match') tell('Reading the ridge…', 'comparing the two lines', .85);
  else if (d.step === 'done') finish(d);
};
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function finish(d) {
  d.shown = d.green ? d.names.filter(p => p.sure).sort((a, b) => b.ridge - a.ridge || b.size - a.size) : []; out = d; if (!moving) draw();
  const s = m => (m / 1000).toFixed(1) + ' s', n = d.numbers, t = d.times;
  tell(d.green ? '✓ Matched' : 'Not sure', d.green ? `${d.shown.length ? d.shown.length + ' named peak' + (d.shown.length === 1 ? '' : 's') : 'No named peak'} on this stretch, facing ${Math.round(d.yaw)}°` : 'The best guess is dashed. No names are shown.');
  const c = [['Enough ridge', d.checks.ridge, `${Math.round(n.far * 100)}% of the width ${d.guided ? 'follows the terrain' : 'is distant ridge'}, departing ${n.relief.toFixed(1)} px from a straight line`], ['Close fit', d.checks.close, `lines ${n.rms.toFixed(1)} px apart, strength ${n.strength.toFixed(1)}`], ['One clear winner', d.checks.clear, `next best direction scores ${n.rival.toFixed(1)}`], ['Steady', d.checks.steady, d.checks.steady === null ? 'not reached' : 'same answer on shifted, darker and brighter copies']];
  if (now.title === 'My photo') { $('where').hidden = d.green; if (!d.green) { $('why').textContent = now.town ? `I matched from the centre of ${now.town}. A few hundred metres can be enough to spoil a match. For the exact spot, press and hold it in Google Maps, copy the two numbers and paste them here.` : `Taken at ${now.lat.toFixed(5)}, ${now.lon.toFixed(5)}? If that is off by more than about 100 m, enter the right spot and try again.`; $('q').value = ''; } }
  $('checks').innerHTML = c.map(([a, ok, b]) => `<li><b>${ok === true ? '✓' : ok === false ? '✗' : '–'} ${a}</b><br>${b}</li>`).join('');
  let compass = ''; if (now.compass != null) { const e = ((d.yaw - now.compass + 540) % 360) - 180; compass = ` The photo’s own compass said ${Math.round(now.compass)}°, ${Math.abs(e).toFixed(0)}° away from the ridge.`; }
  $('note').textContent = `Terrain download ${s(t.load)}, visible skyline ${s(t.trace)}, matching ${s(t.match)}.` + compass;
  now.report = [now.title, `${now.lat.toFixed(4)}, ${now.lon.toFixed(4)}`, now.town ? 'place typed: ' + now.town + ' (town centre)' : now.near ? `phone position, within ${now.near} m` : 'exact position', d.green ? 'GREEN: ' + d.shown.slice(0, 8).map(p => p.name).join(', ') : 'not sure', c.map(x => `${x[0]} ${x[1]}`).join(', '), JSON.stringify(n), `facing ${d.yaw.toFixed(1)}, view ${d.fov.toFixed(0)} degrees`, $('note').textContent, navigator.userAgent].join('\n'); $('copy').hidden = false;
}
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(now.report); $('copy').textContent = 'Copied'; } catch (e) { const t = document.createElement('textarea'); t.value = now.report; t.rows = 8; t.style.width = '100%'; $('copy').replaceWith(t); t.select(); } setTimeout(() => $('copy') && ($('copy').textContent = 'Copy these results'), 1500); };
function show(pic, more) { now = { pic, w: pic.naturalWidth || pic.width, h: pic.naturalHeight || pic.height, ...more }; out = null; draw(); }
const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This picture could not be opened')); i.src = src; });
async function sample(i) {
  const s = samples[i]; document.querySelectorAll('#strip button').forEach((b, k) => b.classList.toggle('on', k === i)); $('where').hidden = true;
  try { show(await image(s.file), s); start(); } catch (e) { tell('Something failed', e.message); }
}
$('aid').onchange = () => { if (now && now.lat != null) start(); };
$('file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = ''; run++; document.querySelectorAll('#strip button').forEach(b => b.classList.remove('on'));
  try {
    const x = exif(await f.arrayBuffer()), pic = await image(URL.createObjectURL(f)), half = x.f35 ? Math.atan(34.6 / 2 / x.f35) * 360 / Math.PI : 0;
    show(pic, { title: 'My photo', lat: x.lat, lon: x.lon, compass: x.compass, sensor: x.compass != null && isFinite(x.compass) ? { yaw: x.compass } : null, fov: half ? [half * .92, half * 1.08] : [46, 74] });
    if (x.lat != null && inside(x.lat, x.lon)) { $('where').hidden = true; start(); }
    else { $('where').hidden = false; $('why').textContent = x.lat != null ? 'This photo was taken outside central Italy, which is all the terrain covers. Enter another place only if its position is wrong.' : 'No position arrived with this photo. Android usually removes it when you pick a photo. Press and hold the spot in Google Maps, copy the two numbers and paste them here. A town name only gives its centre, which is often too far off.'; tell('Position needed'); $('checks').innerHTML = ''; $('note').textContent = ''; $('copy').hidden = true; }
  } catch (err) { tell('Something failed', err.message); }
};
$('place').onsubmit = e => {
  e.preventDefault(); const t = $('q').value.trim(), m = t.match(/^(-?\d+\.\d+)[,;\s]+(-?\d+\.\d+)$/), c = m ? [t, +m[1], +m[2]] : towns.find(x => x[0].toLowerCase() === t.toLowerCase()) || towns.find(x => t && x[0].toLowerCase().startsWith(t.toLowerCase()));
  if (!c || !inside(c[1], c[2])) { $('why').textContent = 'No such place in central Italy. Try a town, or coordinates such as 41.5869, 13.5735.'; return; }
  now.lat = c[1]; now.lon = c[2]; now.town = m ? '' : c[0]; now.near = null; start();
};
// Position from the phone. Claude's own pages can't read it, so the buttons only show where the browser allows it.
const canLocate = 'geolocation' in navigator && !/claude/.test(location.hostname) && !document.referrer.includes('claude.ai') && self === top;
$('here').hidden = $('shoot').hidden = !canLocate;
const locate = () => new Promise((ok, no) => {
  let best = null; const stop = () => { navigator.geolocation.clearWatch(id); clearTimeout(t); best ? ok(best) : no(new Error('No position after 15 seconds. Go outdoors or check that location is on.')); };
  const id = navigator.geolocation.watchPosition(p => { if (!best || p.coords.accuracy < best.accuracy) best = p.coords; if (best.accuracy <= 20) stop(); }, e => { if (e.code === 1) { clearTimeout(t); navigator.geolocation.clearWatch(id); no(new Error('Location is not allowed for this page. Allow it in the browser’s site settings, or paste coordinates.')); } }, { enableHighAccuracy: true, maximumAge: 0 });
  const t = setTimeout(stop, 15000);
});
async function matchHere(wait) {
  const shot = now; tell('Finding your position…');
  try {
    const c = await (wait || locate()); if (now !== shot) return;
    if (!inside(c.latitude, c.longitude)) throw new Error('You are outside central Italy, which is all the terrain covers.');
    now.lat = c.latitude; now.lon = c.longitude; now.town = ''; now.near = Math.round(c.accuracy); $('where').hidden = true; start();
  } catch (e) { if (now !== shot) return; $('where').hidden = false; $('why').textContent = e.message; tell('Position needed'); }
}
$('here').onclick = () => matchHere();
let ahead = null;
$('shoot').onclick = () => { ahead = locate(); ahead.catch(() => {}); $('cam').click(); };
$('cam').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = ''; run++; document.querySelectorAll('#strip button').forEach(b => b.classList.remove('on'));
  try { show(await image(URL.createObjectURL(f)), { title: 'My photo', fov: [46, 78] }); $('checks').innerHTML = ''; $('note').textContent = ''; $('copy').hidden = true; await matchHere(ahead); } catch (err) { tell('Something failed', err.message); }
};
$('q').oninput = e => { const t = e.target.value.trim().toLowerCase(); $('towns').replaceChildren(...(t.length < 2 ? [] : towns.filter(x => x[0].toLowerCase().startsWith(t)).slice(0, 12)).map(x => new Option(x[0]))); };
addEventListener('resize', draw);
(async () => {
  try {
    samples = await (await fetch('samples.json')).json();
    $('strip').innerHTML = samples.map(s => `<button><img src="${esc(s.file)}" alt=""><span>${esc(s.title)}</span></button>`).join(''); document.querySelectorAll('#strip button').forEach((b, i) => b.onclick = () => sample(i));
    $('credits').innerHTML = 'Photos from Flickr, reduced by the YFCC100M collection. Lines and names are drawn on top. ' + samples.map(s => `<a href="${esc(s.page)}">${esc(s.title)}</a> by ${esc(s.by)}, <a href="${esc(s.licence)}">CC ${esc(s.licenceName)}</a>`).join('; ') + '. Peaks © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL), <a href="https://overturemaps.org">Overture Maps Foundation</a>. Terrain: produced using Copernicus WorldDEM-30, © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme do not incur any liability for any use of the Copernicus WorldDEM-30. Your own photo stays on your device.';
    sample(0); towns = await (await fetch('towns.json')).json();
  } catch (e) { tell('The page did not load fully', e.message); }
})();
}
