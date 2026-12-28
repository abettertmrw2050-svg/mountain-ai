{
const $ = id => document.getElementById(id);
const D = Math.PI / 180;
const LIMIT = 2;                       // degrees
const DUE = [20, 60, 90, 120];         // seconds after pinning; the first comes after holding still
const FOV_DEFAULT = 64;                // long side of the video, degrees; an estimate

const v = $('v'), c = $('c'), g = c.getContext('2d');
let fov = FOV_DEFAULT, fovMeasured = false;
let mode = 'idle';                     // idle, aim, run, zoom, done
let rel = null, abs = null;            // latest gyro-based and compass-based readings
let source = '';                       // which event drives the marker
let ios = null;                        // {heading, accuracy}, magnetic north
let gps = null, gpsError = '';
let pin = null, pinnedAt = 0, checks = [], maxGap = 0, note = '';
let startedAt = 0, turned = 0, lastYaw = null, offsets = []; // turning since the last check; compass minus gyro over time
let hist = [], events = [], lock = null, stream = null, camError = '', motionError = '';

/* ---------- geometry: world is x east, y north, z up ---------- */
// Device-to-world matrix from the W3C angles, order Z-X'-Y''.
function matrix(a, b, y) {
  const cA = Math.cos(a*D), sA = Math.sin(a*D), cB = Math.cos(b*D), sB = Math.sin(b*D), cG = Math.cos(y*D), sG = Math.sin(y*D);
  return [cA*cG - sA*sB*sG, -cB*sA, cG*sA*sB + cA*sG,
          cG*sA + cA*sB*sG,  cA*cB, sA*sG - cA*cG*sB,
          -cB*sG,            sB,    cB*cG];
}
const forward = m => [-m[2], -m[5], -m[8]];          // rear camera looks along device -z
const bearing = d => (Math.atan2(d[0], d[1]) / D + 360) % 360;
const elevation = d => Math.asin(Math.max(-1, Math.min(1, d[2]))) / D;
const wrap = a => ((a + 540) % 360) - 180;
const dot = (p, q) => p[0]*q[0] + p[1]*q[1] + p[2]*q[2];
const unit = p => { const l = Math.hypot(...p); return p.map(x => x / l); };
const between = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q)))) / D;
const screenAngle = () => (screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0));

// World direction to camera coordinates: x right, y up, z ahead, as seen on the screen.
function toCamera(m, d) {
  const x = m[0]*d[0] + m[3]*d[1] + m[6]*d[2];
  const y = m[1]*d[0] + m[4]*d[1] + m[7]*d[2];
  const z = m[2]*d[0] + m[5]*d[1] + m[8]*d[2];
  const t = screenAngle() * D;
  return [x*Math.cos(t) - y*Math.sin(t), x*Math.sin(t) + y*Math.cos(t), -z];
}
// Focal length in CSS pixels, given how object-fit: cover scales the video.
function videoLong() {
  const w = v.videoWidth || 1280, h = v.videoHeight || 720;
  return Math.max(innerWidth / w, innerHeight / h) * Math.max(w, h);
}
const focal = () => videoLong() / 2 / Math.tan(fov * D / 2);

/* ---------- sensors ---------- */
function track(e, kind) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  if (typeof e.webkitCompassHeading === 'number') ios = { heading: e.webkitCompassHeading, accuracy: e.webkitCompassAccuracy };
  const r = { t: performance.now(), m: matrix(e.alpha, e.beta, e.gamma) };
  const absolute = kind === 'abs' || e.absolute === true;
  if (absolute) abs = r; else rel = r;
  // The marker follows the gyro-based reading. A compass-based one is used only if nothing else exists.
  const mine = absolute ? 'compass-based' : 'gyro-based';
  if (mine === 'compass-based' && rel) return;
  if (source && source !== mine && mode === 'run') { abort('The motion source changed during the test.'); return; }
  source = mine;
  if (events.length && mode === 'run') maxGap = Math.max(maxGap, r.t - events[events.length - 1]);
  events.push(r.t); while (events[0] < r.t - 1000) events.shift();
  const f = forward(r.m);
  if (Math.abs(elevation(f)) < 60) {     // near straight up or down the bearing is meaningless
    const y = bearing(f), step = lastYaw == null ? 0 : wrap(y - lastYaw);
    if (Math.abs(step) > 0.3) turned += Math.abs(step);
    if (lastYaw == null || Math.abs(step) > 0.3) lastYaw = y;
  }
  hist.push({ t: r.t, d: f }); while (hist[0].t < r.t - 1000) hist.shift();
}
const now = () => source === 'compass-based' ? abs : rel;
const motionLive = () => now() && performance.now() - now().t < 1500;

// Direction of the cross just before the tap, so that the tap itself does not shake the reading.
function aim() {
  const t = performance.now();
  let s = hist.filter(h => h.t > t - 450 && h.t < t - 80);
  if (!s.length) s = hist.slice(-1);
  return unit(s.reduce((p, h) => [p[0]+h.d[0], p[1]+h.d[1], p[2]+h.d[2]], [0, 0, 0]));
}
// Compass bearing of the camera, magnetic on iPhone. null when there is none.
function compass() {
  if (ios && ios.accuracy >= 0) return ios.heading;
  if (abs) return bearing(forward(abs.m));
  return null;
}

// Compass minus gyro bearing. If both were right it would stay constant; a jump means the compass moved, not the phone.
function offset() {
  const h = compass();
  return h == null || !rel || Math.abs(elevation(forward(rel.m))) > 60 ? null : wrap(h - bearing(forward(rel.m)));
}

async function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser gives pages no camera access.');
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  v.srcObject = stream;
  await v.play().catch(() => {});
}
async function keepAwake() {
  try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; }
}

$('go').onclick = async () => {
  $('go').disabled = true; $('startMsg').textContent = '';
  // Motion first: iOS only shows this request directly after a tap.
  try {
    const E = window.DeviceOrientationEvent;
    if (!E) motionError = 'This browser has no motion sensors.';
    else if (E.requestPermission && await E.requestPermission() !== 'granted') motionError = 'Motion access was refused.';
    // Newer Chrome also has this request; true asks for the compass-based readings as well. The test works without them.
    if (!motionError && E.requestPermission && 'ondeviceorientationabsolute' in window) await E.requestPermission(true).catch(() => {});
  } catch (e) { motionError = 'Motion access failed: ' + e.message; }
  if (!motionError) {
    addEventListener('deviceorientation', e => track(e, 'rel'));
    if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', e => track(e, 'abs'));
  }
  try { await openCamera(); }
  catch (e) { camError = e.name === 'NotAllowedError' ? 'Camera access was refused.' : 'Camera failed: ' + (e.message || e.name); }
  if (navigator.geolocation) navigator.geolocation.watchPosition(
    p => { gps = p.coords; gpsError = ''; },
    e => { gpsError = e.code === 1 ? 'refused' : 'no fix'; },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  else gpsError = 'missing';

  if (motionError || camError) {
    $('startMsg').textContent = [motionError, camError].filter(Boolean).join(' ') + ' Allow it in the browser’s site settings, then reload this page.';
    if (stream) stream.getTracks().forEach(t => t.stop());
    $('go').disabled = false; $('go').textContent = 'Reload'; $('go').onclick = () => location.reload();
    return;
  }
  keepAwake(); startedAt = performance.now();
  $('start').hidden = true; $('live').hidden = false;
  setMode('aim'); requestAnimationFrame(frame); setInterval(readouts, 250);
};

/* ---------- test flow ---------- */
const elapsed = () => (performance.now() - pinnedAt) / 1000;
const due = () => mode === 'run' && checks.length < DUE.length && elapsed() >= DUE[checks.length];
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function setMode(m) {
  mode = m;
  $('clock').hidden = m !== 'run';
  $('side').hidden = true; $('main').hidden = false; $('main').disabled = false;
  if (m !== 'done') $('out').textContent = '';
  if (m === 'aim') { $('say').textContent = (note ? note + ' ' : '') + 'Put the cross on the landmark and hold still.'; $('main').textContent = 'Pin the marker'; }
  if (m === 'zoom') { $('say').textContent = 'Turn until the landmark is near the edge of the picture, hold still, then tap the landmark itself.'; $('main').hidden = true; $('side').hidden = false; $('side').textContent = 'Cancel'; }
  if (m === 'done') results();
}
function abort(why) { note = why + ' Start again.'; pin = null; checks = []; setMode('aim'); }

$('main').onclick = () => {
  if (mode === 'aim') {
    if (!motionLive()) { $('say').textContent = 'No motion readings are arriving, so the marker can’t be pinned. Check that motion access is allowed.'; return; }
    note = ''; pin = aim(); pinnedAt = performance.now(); checks = []; maxGap = 0; turned = 0; offsets = [];
    pin.compass = compass(); pin.offset = offset(); pin.after = (pinnedAt - startedAt) / 1000; setMode('run'); readouts();
  } else if (mode === 'run' && due()) {
    const d = aim();
    checks.push({ t: elapsed(), side: wrap(bearing(d) - bearing(pin)) * Math.cos(elevation(pin) * D), up: elevation(d) - elevation(pin), total: between(d, pin), compass: compass(), offset: offset(), turned }); turned = 0;
    if (checks.length === DUE.length) setMode('done'); else readouts();
  } else if (mode === 'done') { pin = null; setMode('aim'); }
};
$('side').onclick = () => {
  if (mode === 'zoom') setMode('done');
  else if (mode === 'done') setMode('zoom');
};
c.onpointerdown = e => {
  if (mode !== 'zoom' || !motionLive()) return;
  const p = toCamera(now().m, pin), off = Math.hypot(p[0], p[1]) / p[2], px = Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
  const f = px / off, got = 2 * Math.atan(videoLong() / 2 / f) / D;
  if (p[2] <= 0 || off < Math.tan(8 * D) || got < 35 || got > 110) { $('say').textContent = 'That didn’t work. Move the landmark further from the centre and tap it again.'; return; }
  fov = got; fovMeasured = true; setMode('done');
};

function verdict() {
  const worst = Math.max(...checks.map(k => k.total));
  return { worst, pass: worst <= LIMIT };
}
// How far the compass moved against the gyro since the pin.
const moved = o => o == null || pin.offset == null ? null : wrap(o - pin.offset);
const answers = { far: 'not answered', still: 'not answered' };
function report() {
  const { worst, pass } = verdict(), n = x => (x >= 0 ? '+' : '') + x.toFixed(2);
  const g = x => x == null ? '-' : n(x), all = offsets.map(moved).filter(x => x != null);
  return ['Mountain-AI sensor test v2', new Date().toISOString(),
    `Result: ${pass ? 'PASS' : 'FAIL'}, worst ${worst.toFixed(2)} deg (limit ${LIMIT})`,
    ...checks.map(k => `${mmss(k.t)}  total ${k.total.toFixed(2)}  side ${n(k.side)}  up ${n(k.up)}  turned ${Math.round(k.turned)}  compass ${k.compass == null ? '-' : k.compass.toFixed(1)}  compass vs gyro ${g(moved(k.offset))}`),
    `Check 1 was after holding still. Landmark distance: ${answers.far}. Stayed on one spot: ${answers.still}.`,
    `Compass at pin: ${pin.compass == null ? 'none' : pin.compass.toFixed(1)}; pinned ${Math.round(pin.after)} s after start; compass vs gyro during the test ${all.length ? n(Math.min(...all)) + ' to ' + n(Math.max(...all)) : '-'}`,
    `Compass type: ${ios ? 'iPhone, accuracy ' + ios.accuracy : abs ? 'absolute orientation' : 'none'}`,
    `Marker source: ${source}; ${events.length} readings/s; longest gap ${Math.round(maxGap)} ms`,
    `Camera: ${v.videoWidth}x${v.videoHeight}; view angle ${fov.toFixed(1)} deg ${fovMeasured ? 'measured' : 'assumed'}`,
    `Position: ${gps ? 'accuracy ' + Math.round(gps.accuracy) + ' m, altitude ' + (gps.altitude == null ? 'none' : gps.altitudeAccuracy == null ? 'accuracy unknown' : 'accuracy ' + Math.round(gps.altitudeAccuracy) + ' m') : gpsError || 'no fix'}`,
    `Screen: ${innerWidth}x${innerHeight}, angle ${screenAngle()}`, navigator.userAgent].join('\n');
}
function results() {
  const { worst, pass } = verdict(), o = $('out'); o.textContent = '';
  $('say').textContent = '';
  const h = document.createElement('p'); h.style.cssText = 'font-size:22px;font-weight:700;line-height:1.2;margin-bottom:4px';
  h.textContent = pass ? `Passed: never more than ${worst.toFixed(1)}° off` : `Failed: up to ${worst.toFixed(1)}° off, limit ${LIMIT}°`;
  const t = document.createElement('table');
  const row = (cells, tag) => { const r = t.insertRow(); cells.forEach(x => { const d = document.createElement(tag); d.textContent = x; r.append(d); }); };
  row(['Check', 'Off by', 'Sideways', 'Up/down'], 'th');
  checks.forEach(k => row([mmss(k.t), k.total.toFixed(1) + '°', k.side.toFixed(1) + '°', k.up.toFixed(1) + '°'], 'td'));
  const a = document.createElement('textarea'); a.readOnly = true; a.id = 'rep'; a.setAttribute('aria-label', 'Full results'); a.value = report();
  const b = document.createElement('button'); b.id = 'copy'; b.textContent = 'Copy results';
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(a.value); b.textContent = 'Copied'; }
    catch { a.focus(); a.select(); b.textContent = 'Select the text above and copy it'; }
  };
  const ask = (id, label, key, list) => {
    const l = document.createElement('label'), q = document.createElement('select'); l.textContent = label; q.id = id;
    ['not answered', ...list].forEach(x => { const e = document.createElement('option'); e.textContent = e.value = x; q.append(e); });
    q.value = answers[key]; q.onchange = () => { answers[key] = q.value; a.value = report(); };
    l.append(q); return l;
  };
  o.append(h, t, ask('far', 'How far was the landmark?', 'far', ['under 100 m', '100 to 500 m', 'over 500 m']),
    ask('still', 'Did you stay on one spot?', 'still', ['yes', 'moved a step or two', 'moved more']), a, b);
  $('main').textContent = 'Test again';
  $('side').hidden = false; $('side').textContent = fovMeasured ? 'Measure camera angle again' : 'Measure camera angle';
}

document.addEventListener('visibilitychange', () => {
  if (mode === 'idle') return;
  if (document.hidden) { if (mode === 'run') abort('The page was left during the test, which resets the sensors.'); return; }
  hist = []; events = [];
  keepAwake();
  if (!stream || stream.getTracks().some(t => t.readyState === 'ended')) openCamera().catch(e => { $('say').textContent = 'The camera did not come back: ' + (e.message || e.name) + '. Reload the page.'; });
  else v.play().catch(() => {});
});

/* ---------- display ---------- */
function readouts() {
  $('rPos').textContent = gps ? '±' + Math.round(gps.accuracy) + ' m' : gpsError || 'waiting';
  $('rAlt').textContent = gps ? gps.latitude.toFixed(4) + ', ' + gps.longitude.toFixed(4) : '';
  const h = compass();
  $('rHead').textContent = h == null ? 'none' : Math.round(h) % 360 + '°';
  $('rAcc').textContent = ios && ios.accuracy >= 0 ? '±' + Math.round(ios.accuracy) + '°, magnetic' : '';
  const ok = motionLive();
  $('rMot').textContent = ok ? events.length + '/s' : 'no data';
  $('rTilt').textContent = ok ? 'tilt ' + Math.round(elevation(forward(now().m))) + '°' : '';
  if (mode === 'run') offsets.push(offset());
  if (mode === 'run') {
    if (!ok) { abort('Motion readings stopped during the test.'); return; }
    $('clock').textContent = mmss(elapsed());
    const d = due(), b = $('main');
    if (d && b.disabled && navigator.vibrate) navigator.vibrate(150);
    b.disabled = !d;
    b.textContent = d ? 'The cross is on it' : `Next check at ${mmss(DUE[checks.length])}`;
    const s = d ? `Check ${checks.length + 1} of ${DUE.length}: put the cross back on the landmark. The marker is hidden so it can’t guide you.`
                : !checks.length ? 'Keep the cross on the landmark. Don’t turn yet.'
                : 'Stay on this spot and look around. The ring should stay on the landmark whenever it is in view.';
    if ($('say').textContent !== s) $('say').textContent = s;
  }
}
function frame() {
  requestAnimationFrame(frame);
  const W = innerWidth, H = innerHeight, r = Math.min(devicePixelRatio || 1, 3);
  if (c.width !== Math.round(W*r) || c.height !== Math.round(H*r)) { c.width = Math.round(W*r); c.height = Math.round(H*r); }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
  const x = W/2, y = H/2;
  const stroke = path => { for (const [col, w] of [['#fff', 5], ['#111', 2]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); path(); g.stroke(); } };
  stroke(() => { for (const [a, b] of [[1,0],[-1,0],[0,1],[0,-1]]) { g.moveTo(x + a*7, y + b*7); g.lineTo(x + a*30, y + b*30); } });
  if (!pin || !motionLive() || due() || !checks.length || mode === 'zoom' || mode === 'aim') return;
  const p = toCamera(now().m, pin), f = focal();
  const X = x + f*p[0]/p[2], Y = y - f*p[1]/p[2];
  if (p[2] > 0.05 && X > -20 && X < W+20 && Y > -20 && Y < H+20) {
    for (const [col, w] of [['#fff', 7], ['#ff3d14', 4]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(X, Y, f*Math.tan(LIMIT*D), 0, 7); g.stroke(); }
    g.fillStyle = '#ff3d14'; g.beginPath(); g.arc(X, Y, 4, 0, 7); g.fill();
  } else {                                // arrow towards the marker
    const a = Math.atan2(-p[1], p[0]), R = Math.min(W, H) * .36;
    g.save(); g.translate(x + R*Math.cos(a), y + R*Math.sin(a)); g.rotate(a);
    g.fillStyle = '#ff3d14'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, 13); g.lineTo(-10, -13); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
}
}
