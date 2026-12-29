// Injected before the page: a fake camera and fake motion sensors that follow one true pose.
(() => {
const D = Math.PI / 180, wrap = a => ((a + 540) % 360 + 360) % 360 - 180;
const sim = window.sim = { yaw: 0, pitch: 3, roll: 0, to: null, speed: 25, relOff: 123, drift: 0, compassErr: 12, bias: .6, house: 0, f: 1, moving: 0, photo: null, dead: false };
const project = (P, W, H, b, el) => { const a = (b - P.yaw) * D, e = el * D, p = P.pitch * D, r = P.roll * D, X = Math.cos(e) * Math.sin(a), Y = Math.sin(e), Z = Math.cos(e) * Math.cos(a), z = Z * Math.cos(p) + Y * Math.sin(p), v = -Z * Math.sin(p) + Y * Math.cos(p); if (z < .05) return null; const u = P.f * X / z, w = P.f * v / z; return [W / 2 + u * Math.cos(r) + w * Math.sin(r), H / 2 + u * Math.sin(r) - w * Math.cos(r)]; };
const [VW, VH] = window.SIMSIZE || [720, 1280], c = document.createElement('canvas'); c.width = VW; c.height = VH; const g = c.getContext('2d');
let scene, photo; const cols = ['#24321f', '#33472f', '#476050', '#66807c', '#88a2a8', '#a3b9c4'];
const noise = document.createElement('canvas'); noise.width = noise.height = 256; { const q = noise.getContext('2d'), im = q.createImageData(256, 256); for (let i = 0; i < 65536; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = Math.random() * 255; im.data[i * 4 + 3] = 22; } q.putImageData(im, 0, 0); }
const ready = (async () => { scene = await (await fetch('/sim/' + window.SCENE)).json(); if (scene.photo) { photo = new Image(); photo.src = scene.photo; await photo.decode(); Object.assign(sim, scene.pose); } })();
let last = performance.now();
sim.truth = () => { const t = performance.now() / 1000; return { yaw: sim.yaw + .12 * Math.sin(t * 2.3), pitch: sim.pitch + .1 * Math.sin(t * 3.1), roll: sim.roll + .15 * Math.sin(t * 1.7), f: scene.f || Math.max(VW, VH) / 2 / Math.tan(sim.fov / 2 * D) }; };
sim.fov = 66; let P;
function tick() {
  const t = performance.now(), dt = (t - last) / 1000; last = t;
  if (sim.to != null) { const d = wrap(sim.to - sim.yaw), s = sim.speed * dt; if (Math.abs(d) < s) { sim.yaw = sim.to; sim.to = null; } else sim.yaw += Math.sign(d) * s; }
  if (!scene) return; P = sim.truth();
  if (photo) { const k = VW / photo.width, dx = -(P.yaw - scene.pose.yaw) * D * P.f, dy = (P.pitch - scene.pose.pitch) * D * P.f; g.drawImage(photo, dx - 8, dy - 8, VW + 16, VH + 16); }
  else {
    const G = g.createLinearGradient(0, 0, 0, VH); G.addColorStop(0, '#7fa9cf'); G.addColorStop(1, '#dbe6ec'); g.fillStyle = G; g.fillRect(0, 0, VW, VH);
    for (let k = 5; k >= 0; k--) { const a = scene.bands[k], n = a.length; g.fillStyle = cols[k]; g.beginPath(); let on = false, l; for (let b = P.yaw - 50; b <= P.yaw + 50; b += .08) { const i = ((b / 360 * n) % n + n) % n, j = Math.floor(i), q = project(P, VW, VH, b, a[j] + (a[(j + 1) % n] - a[j]) * (i - j)); if (!q) continue; on ? g.lineTo(q[0], q[1]) : (g.moveTo(q[0], VH + 900), g.lineTo(q[0], q[1])); on = true; l = q; } g.lineTo(l[0], VH + 900); g.fill(); }
    if (sim.house) { g.fillStyle = '#b8a48a'; g.fillRect(0, VH * .1, VW * sim.house, VH); g.fillStyle = '#7a3b2a'; g.fillRect(0, VH * .1, VW * sim.house, 60); }
    g.fillStyle = g.createPattern(noise, 'repeat'); g.fillRect(0, 0, VW, VH);
  }
}
function send() {
  if (!P || sim.dead) return; const turn = screen.orientation ? screen.orientation.angle : 0;
  for (const [type, yaw] of [['deviceorientation', P.yaw + sim.relOff + sim.drift], ['deviceorientationabsolute', P.yaw - 4 + sim.compassErr]]) {
    const y = yaw * D, p = (P.pitch + sim.bias) * D, r = P.roll * D, F = [Math.cos(p) * Math.sin(y), Math.cos(p) * Math.cos(y), Math.sin(p)], r0 = [Math.cos(y), -Math.sin(y), 0], u0 = [-Math.sin(p) * Math.sin(y), -Math.sin(p) * Math.cos(y), Math.cos(p)];
    const R = r0.map((v, i) => v * Math.cos(r) + u0[i] * Math.sin(r)), U = r0.map((v, i) => -v * Math.sin(r) + u0[i] * Math.cos(r)), t = turn * D, X = R.map((v, i) => v * Math.cos(t) + U[i] * Math.sin(t)), Y = R.map((v, i) => -v * Math.sin(t) + U[i] * Math.cos(t)), Z = F.map(v => -v);
    window.dispatchEvent(new DeviceOrientationEvent(type, { alpha: (Math.atan2(-Y[0], Y[1]) / D + 360) % 360, beta: Math.asin(Y[2]) / D, gamma: Math.atan2(-X[2], Z[2]) / D, absolute: type.endsWith('absolute') }));
  }
}
if (DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission = async () => 'granted';
// Like some Android phones, the page is first handed the extra-wide camera 3. Camera 0 is the main one.
let going = false; sim.asked = [];
navigator.mediaDevices.enumerateDevices = async () => [1, 0, 3, 2].map(n => ({ kind: 'videoinput', deviceId: 'cam' + n, label: `camera ${n}, facing ${n === 1 ? 'front' : 'back'}` }));
navigator.mediaDevices.getUserMedia = async ({ video }) => { if (window.NOCAM) throw new DOMException('no', 'NotAllowedError'); const n = video.deviceId ? video.deviceId.exact.slice(3) : '3'; sim.asked.push(n); if (n === '0' && window.NOMAIN) throw new DOMException('busy', 'NotReadableError'); await ready; tick(); if (!going) { going = true; setInterval(tick, 40); setInterval(send, 20); } const m = c.captureStream(25); Object.defineProperty(m.getVideoTracks()[0], 'label', { value: `camera ${n}, facing back` }); return m; };
})();
