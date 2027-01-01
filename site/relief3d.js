// The 3D view: the same terrain as the drawn panorama, as a relief to move around in, with the names of the peaks on it.
// Plain WebGL 2, no library. app.js gives it the terrain, the peaks and the place, and hears which peak is tapped.
{
const E = window.Engine, RAD = E.RAD, M = 111195;       // metres in a degree of latitude
const SIDE = 144, CELL = 35;                            // the finest square reaches SIDE cells of CELL metres each way
const RINGS = 4;                                        // each ring has cells three times as large as the one inside it, the last reaches 136 km
const SNAP = CELL * 27, N = SIDE * 2 + 1, HOLE = SIDE / 3;
const FOV = 42 * RAD, TAN = Math.tan(FOV / 2);
const LOW = 2 * RAD, STEEP = 88 * RAD, CLOSE = 500, FARTHEST = 90000, CLEAR = 20;   // limits of the camera; CLEAR: always this far above the ground, m
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), turnTo = (a, b) => a + ((b - a + 540) % 360 + 360) % 360 - 180;

const VERT = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec4 n;
uniform vec3 shift, R, U, F; uniform vec4 lens; uniform float tall, bend, lift;
out vec3 norm; out float high, far, rise;
void main(){
  vec3 v = p + shift; far = length(v.xz);
  v.y = (p.y - far * far * bend) * tall + shift.y;
  norm = vec3(n.x * tall, n.y, n.z * tall); high = p.y; rise = n.w;
  float w = dot(v, F);
  gl_Position = vec4(dot(v, R) * lens.x, dot(v, U) * lens.y + lift * w, w * lens.z + lens.w, w);
}`;
// Colours follow height and steepness: fields, woods, high pasture, bare limestone. They are not land cover.
const FRAG = `#version 300 es
precision highp float;
in vec3 norm; in float high, far, rise; out vec4 o; uniform float night, stress; uniform vec3 mist;
void main(){
  vec3 n = normalize(norm); float flat_ = n.y;
  vec3 c = mix(vec3(.80,.83,.64), vec3(.55,.66,.43), smoothstep(250., 1000., high));
  c = mix(c, vec3(.72,.76,.53), smoothstep(1500., 1850., high));
  c = mix(c, vec3(.90,.88,.81), smoothstep(1950., 2350., high));
  c = mix(c, vec3(.76,.74,.67), (1. - smoothstep(.62, .84, flat_)) * smoothstep(700., 1500., high));
  // The other set of colours: mountains green, plains and valley floors grey. Rise is the height above the lowest ground within about 3 km.
  float hill = smoothstep(.16, .55, rise + .35 * smoothstep(.10, .40, 1. - flat_) * smoothstep(.05, .2, rise));
  vec3 g = mix(vec3(.49,.68,.35), vec3(.31,.56,.25), smoothstep(300., 1100., high)); g = mix(g, vec3(.53,.72,.38), smoothstep(1600., 2400., high));
  c = mix(c, mix(vec3(.70,.70,.67), g, hill), stress);
  if (high < .5) { c = vec3(.62,.76,.82); n = vec3(0.,1.,0.); }
  float light = .34 + .86 * max(0., dot(n, normalize(vec3(-.66,.50,-.54)))) + .14 * n.y;
  c *= mix(vec3(.80,.92,1.04), vec3(1.), smoothstep(.45, .95, light)) * light;
  float w = fwidth(high / 100.), e = abs(fract(high / 100. - .5) - .5) / max(w, 1e-5);
  c *= 1. - .13 * (1. - smoothstep(.4, 1.5, e)) * (1. - smoothstep(.12, .35, w)) * step(.5, high);
  c = mix(c, c * mix(vec3(.44,.60,.56), vec3(.50,.56,.54), stress), night);
  o = vec4(mix(c, mist, 1. - exp(-pow(far / 62000., 1.35))), 1.);
}`;
const SKYV = `#version 300 es
out vec2 q; void main(){ q = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(q, 1., 1.); }`;
const SKYF = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec3 R, U, F, mist, top; uniform vec2 open; uniform float lift;
void main(){ vec3 d = normalize(F + R * q.x * open.x + U * (q.y - lift) * open.y); o = vec4(mix(mist, top, smoothstep(0., .5, d.y)), 1.); }`;

class Relief3D {
  /* o: glass and ink (canvases, ink lies on top), terrain, peaks, towns, look() gives { dark, letters, rich(row), sel, colours },
     changed(moving) asks for a new picture, tap(row or null), lost() */
  constructor(o) {
    Object.assign(this, o); this.ic = this.ink.getContext('2d'); this.names = []; this.before = new Set(); this.tall = 1.5; this.stress = false; this.sharp = 2; this.alive = true; this.turn = 0;
    const gl = this.gl = this.glass.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL 2');
    const program = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('3D: ' + gl.getProgramInfoLog(p)); const u = {}; return { p, u: n => u[n] || (u[n] = gl.getUniformLocation(p, n)) }; };
    this.land = program(VERT, FRAG); this.air = program(SKYV, SKYF); this.none = gl.createVertexArray();
    const index = hole => { const a = []; for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { if (hole && Math.abs(x + .5 - SIDE) < HOLE && Math.abs(y + .5 - SIDE) < HOLE) continue; const i = y * N + x; a.push(i, i + N, i + 1, i + 1, i + N, i + N + 1); } return Uint32Array.from(a); };
    this.index = [index(false), index(true)].map(a => { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); return { b, n: a.length }; });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.glass.addEventListener('webglcontextlost', () => { if (!this.alive) return; this.stop(); this.lost(); });
    this.hands();
  }
  // Flat coordinates around the place: x east, z south, metres.
  flat(lat, lon) { return [(lon - this.at.lon) * M * this.kx, (this.at.lat - lat) * M]; }
  place(x, z) { return { lat: this.at.lat - z / M, lon: this.at.lon + x / M / this.kx }; }
  ground(x, z) { const d = Math.max(Math.abs(x - this.mid[0]), Math.abs(z - this.mid[1])); return Math.max(0, this.terrain.at(this.at.lat - z / M, this.at.lon + x / M / this.kx, d < 5000 ? 0 : d < 45000 ? 1 : 2)); }

  // The lowest ground around every point of the coarse terrain, evened out, on cells of about 740 m. Once for the whole area.
  floors() {
    if (this.low) return this.low; const F = this.terrain.far, w = F.w >> 1, h = F.h >> 1; let a = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 2 * y * F.w + 2 * x; a[y * w + x] = Math.max(0, Math.min(F.d[k], F.d[k + 1], F.d[k + F.w], F.d[k + F.w + 1])); }
    const pass = (reach, step, mean) => { const b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const at = step === 1 ? x : y, end = step === 1 ? w : h, k = y * w + x; let v = mean ? 0 : 1e9, n = 0; for (let i = Math.max(-reach, -at); i <= reach && at + i < end; i++) { const q = a[k + i * step]; if (mean) { v += q; n++; } else if (q < v) v = q; } b[k] = mean ? v / n : v; } a = b; };
    pass(4, 1); pass(4, w); pass(3, 1, true); pass(3, w, true); return this.low = { a, w, h };
  }
  floor(lat, lon) { const { a, w, h } = this.low, y = clamp((E.NORTH - lat) * 150 - .5, 0, h - 1.001), x = clamp((lon - E.WEST) * 150 - .5, 0, w - 1.001), r = y | 0, c = x | 0, v = y - r, u = x - c, k = r * w + c; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v; }

  // Starts at a place. The camera begins where the person stands, looking the same way as the drawing, and rises from there.
  async open(at, face, toward) {
    const me = ++this.turn; this.fly = null; this.ready = false; this.at = at; this.kx = Math.cos(at.lat * RAD); this.mid = [0, 0];
    this.tops = this.peaks.map(p => { const [x, z] = this.flat(E.NORTH - p[1] / 3600, E.WEST + p[2] / 3600); return { p, x, z, h: p[5], big: Math.max(p[6], 8) * (this.look().rich(p) ? 2.5 : 1) }; });
    this.spots = this.towns.map(t => { const [x, z] = this.flat(t[1], t[2]); return { t, x, z }; });
    await this.terrain.around(at.lat, at.lon); if (me !== this.turn || !await this.mesh(0, 0, me)) return;
    const s = Math.sin(face * RAD), c = -Math.cos(face * RAD);
    this.cam = { x: s * 1500, z: c * 1500, far: 1500, face, tilt: LOW, lift: 0 }; this.ready = true; this.changed(true);
    if (toward) this.visit(toward, 2200); else this.go({ x: s * 3400, z: c * 3400, far: 11500, tilt: 24 * RAD }, 2000);
  }
  /* Builds the four squares of ground around a point, a little at a time so that fingers are still followed. */
  async mesh(x, z, me) {
    const gl = this.gl, mx = Math.round(x / SNAP) * SNAP, mz = Math.round(z / SNAP) * SNAP, W = N + 2, rings = []; let since = performance.now();
    const T = this.terrain, lat = this.at.lat, lon = this.at.lon, kx = this.kx;
    for (let l = 0; l < RINGS; l++) {
      const s = CELL * 3 ** l, h = new Float32Array(W * W), fine = [0, 1, 1, 2][l];
      for (let j = 0; j < W; j++) {
        const la = lat - (mz + (j - 1 - SIDE) * s) / M;
        for (let i = 0; i < W; i++) h[j * W + i] = Math.max(0, T.at(la, lon + (mx + (i - 1 - SIDE) * s) / M / kx, fine));
        if (performance.now() - since > 10) { await new Promise(f => setTimeout(f)); since = performance.now(); if (me !== this.turn || !this.alive) return false; }
      }
      rings.push({ s, h });
    }
    const made = []; this.floors();
    for (let l = 0; l < RINGS; l++) {
      const { s, h } = rings[l], out = new ArrayBuffer(N * N * 16), f = new Float32Array(out), b = new Int8Array(out), next = rings[l + 1];
      for (let j = 0; j < N; j++) for (let i = 0, la = lat - (mz + (j - SIDE) * s) / M; i < N; i++) {
        const k = (j + 1) * W + i + 1, o = (j * N + i) * 4; let y = h[k];
        // The rim lies exactly on the larger cells outside it, so that no gap opens.
        if (next && (!i || !j || i === N - 1 || j === N - 1)) { const u = (i - SIDE) / 3 + SIDE + 1, v = (j - SIDE) / 3 + SIDE + 1, a = Math.floor(u), c = Math.floor(v), p = u - a, q = v - c, g = next.h, m = c * W + a; y = (g[m] * (1 - p) + g[m + 1] * p) * (1 - q) + (q ? (g[m + W] * (1 - p) + g[m + W + 1] * p) * q : 0); }
        f[o] = (i - SIDE) * s; f[o + 1] = y; f[o + 2] = (j - SIDE) * s;
        const nx = h[k - 1] - h[k + 1], nz = h[k - W] - h[k + W], ny = 2 * s, q = 127 / Math.hypot(nx, ny, nz);
        b[o * 4 + 12] = nx * q; b[o * 4 + 13] = ny * q; b[o * 4 + 14] = nz * q; b[o * 4 + 15] = clamp((y - this.floor(la, lon + (mx + (i - SIDE) * s) / M / kx)) / 500, 0, 1) * 127;
      }
      made.push(out); await new Promise(f => setTimeout(f)); if (me !== this.turn || !this.alive) return false;
    }
    (this.rings || []).forEach(r => { gl.deleteBuffer(r.b); gl.deleteVertexArray(r.v); });
    this.rings = made.map((a, l) => { const v = gl.createVertexArray(), b = gl.createBuffer(), ix = this.index[l ? 1 : 0]; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix.b); gl.bindVertexArray(null); return { v, b, n: ix.n }; });
    this.mid = [mx, mz]; return true;
  }
  // Fetches finer ground when the view has moved away from it. Until it is there, the coarser ground stays.
  async follow() {
    const c = this.cam; if (this.busy || this.fly || this.P.size || Math.max(Math.abs(c.x - this.mid[0]), Math.abs(c.z - this.mid[1])) < Math.max(2200, c.far * .25) || performance.now() < (this.retry || 0)) return;
    this.busy = true; const me = this.turn, p = this.place(c.x, c.z), x = c.x, z = c.z;
    try { await this.terrain.around(p.lat, p.lon); if (me === this.turn && this.alive) await this.mesh(x, z, me); } catch (e) { this.retry = performance.now() + 5000; }
    this.busy = false; if (me === this.turn && this.alive) this.changed();
  }

  /* ---------- camera ---------- */
  hold() { const c = this.cam, p = this.place(c.x, c.z), q = this.flat(clamp(p.lat, 40.7, 44.7), clamp(p.lon, 9.5, 15.5)); c.x = q[0]; c.z = q[1]; c.far = clamp(c.far, CLOSE, FARTHEST); c.tilt = clamp(c.tilt, LOW, STEEP); c.face = (c.face % 360 + 360) % 360; }
  go(to, ms = 900) {
    const a = { ...this.cam }, b = { ...a, ...to }; if (to.face != null) b.face = turnTo(a.face, to.face);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    const t0 = performance.now(), me = this.fly = {}, step = () => {
      if (this.fly !== me || !this.alive) return; const t = ms ? clamp((performance.now() - t0) / ms, 0, 1) : 1, k = t * t * (3 - 2 * t);
      for (const n of ['x', 'z', 'face', 'tilt', 'lift']) this.cam[n] = a[n] + (b[n] - a[n]) * k; this.cam.far = a.far * (b.far / a.far) ** k; this.hold();
      if (t < 1) requestAnimationFrame(step); else this.fly = null; this.changed(t < 1);
    }; step();
  }
  visit(p, ms) { const [x, z] = this.flat(p.lat, p.lon), c = this.cam; this.go({ x, z, far: clamp(c.far, 4000, 7500), tilt: clamp(c.tilt, 18 * RAD, 35 * RAD), lift: this.lift() }, ms); }
  uncover() { if (this.ready && this.cam.lift) this.go({ lift: 0 }, 400); }
  home() { const s = Math.sin(this.cam.face * RAD), c = -Math.cos(this.cam.face * RAD); this.go({ x: s * 3400, z: c * 3400, far: 11500, tilt: 24 * RAD }, 1200); }
  zoom(k, ms) { const far = clamp(this.cam.far / k, CLOSE, FARTHEST); if (ms) this.go({ far }, ms); else { this.fly = null; this.cam.far = far; this.changed(true); } }
  slide(dx, dy) { const c = this.cam, u = 2 * c.far * TAN / this.glass.clientHeight, s = Math.sin(c.face * RAD), k = Math.cos(c.face * RAD), a = -dx * u, b = dy * u / Math.max(Math.sin(c.tilt), .35); this.fly = null; c.x += k * a + s * b; c.z += s * a - k * b; this.hold(); this.changed(true); }
  spin(face, tilt) { const c = this.cam; this.fly = null; c.face += face; c.tilt += tilt; this.hold(); this.changed(true); }
  // One finger moves the land. Two fingers bring it closer, turn it and tilt it. With a mouse: drag, drag with the right button or shift, wheel.
  hands() {
    const P = this.P = new Map(), c = this.ink; let gone = 0, last = null, turns = false, idle;
    const pair = () => { const [a, b] = [...P.values()]; return { g: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD, y: (a[1] + b[1]) / 2 }; };
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => { if (!this.ready || P.size > 1) return; c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) { gone = 0; turns = e.button === 2 || e.shiftKey || e.ctrlKey; } last = P.size === 2 ? pair() : null; });
    c.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o || !this.ready) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); gone += Math.hypot(dx, dy);
      if (P.size === 2) { const q = pair(); if (last && last.g > 10) { this.cam.far /= q.g / last.g; this.spin(-(((q.a - last.a + 540) % 360) - 180), (q.y - last.y) * .005); } last = q; gone = 99; }
      else if (gone > 5) { if (turns) this.spin(dx * .35, dy * .006); else this.slide(dx, dy); }
    });
    const up = e => { if (!P.delete(e.pointerId)) return; last = null; if (e.type === 'pointerup' && gone <= 5 && e.button !== 2) { const b = c.getBoundingClientRect(); this.pick(e.clientX - b.left, e.clientY - b.top); } else if (!P.size) this.changed(); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (!this.ready) return; e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -200, 200) * .0018)); clearTimeout(idle); idle = setTimeout(() => this.changed(), 250); }, { passive: false });
    c.addEventListener('keydown', e => { if (!this.ready) return; const s = e.shiftKey, k = { ArrowLeft: () => s ? this.go({ face: this.cam.face - 20 }, 200) : this.slide(60, 0), ArrowRight: () => s ? this.go({ face: this.cam.face + 20 }, 200) : this.slide(-60, 0), ArrowUp: () => s ? this.go({ tilt: this.cam.tilt + .12 }, 200) : this.slide(0, 60), ArrowDown: () => s ? this.go({ tilt: this.cam.tilt - .12 }, 200) : this.slide(0, -60), '+': () => this.zoom(1.35, 250), '=': () => this.zoom(1.35, 250), '-': () => this.zoom(1 / 1.35, 250) }[e.key]; if (k) { e.preventDefault(); k(); if (!this.fly) this.changed(); } });
  }
  pick(x, y) {
    let b = null, m = 18; const r = this.ratio;
    for (const n of this.names) { const [x0, y0, x1, y1] = n.box.map(v => v / r), d = Math.max(x0 - x, x - x1, y0 - y, y - y1, 0), q = Math.min(d, Math.hypot(n.x / r - x, n.y / r - y)); if (q < m) { m = q; b = n.p; } }
    this.tap(b);
  }

  /* ---------- picture ---------- */
  draw(moving) {
    if (!this.ready || !this.alive) return; const gl = this.gl, c = this.cam, cw = this.ink.clientWidth, ch = this.ink.clientHeight; if (!cw || !ch) return;
    // A phone that cannot keep up gets a coarser picture.
    const now = performance.now(); if (moving && this.stamp && now - this.stamp < 400) { this.pace = (this.pace || 25) * .85 + (now - this.stamp) * .15; if (this.pace > 45 && this.sharp > 1) { this.sharp = Math.max(1, this.sharp - .5); this.pace = 25; } } this.stamp = moving ? now : 0;
    const dpr = devicePixelRatio || 1, fit = (e, r) => { const w = Math.round(cw * r), h = Math.round(ch * r); if (e.width !== w || e.height !== h) { e.width = w; e.height = h; } };
    fit(this.glass, Math.min(dpr, this.sharp)); this.ratio = Math.min(dpr, 2); fit(this.ink, this.ratio);
    const L = this.look(), a = c.face * RAD, sa = Math.sin(a), ca = Math.cos(a), st = Math.sin(c.tilt), ct = Math.cos(c.tilt), tall = this.tall;
    // The ground under the middle of the view, evened out so that the camera does not bob over every bump.
    const w = c.far * .12, mean = (this.ground(c.x, c.z) * 2 + this.ground(c.x + w, c.z) + this.ground(c.x - w, c.z) + this.ground(c.x, c.z + w) + this.ground(c.x, c.z - w)) / 6;
    const ex = c.x - sa * ct * c.far, ez = c.z + ca * ct * c.far; let soil = this.ground(ex, ez); for (const [i, j] of [[90, 0], [-90, 0], [0, 90], [0, -90]]) soil = Math.max(soil, this.ground(ex + i, ez + j));
    const ey = Math.max(mean * tall + st * c.far, soil * tall + CLEAR);
    const F = [sa * ct, -st, -ca * ct], R = [ca, 0, sa], U = [sa * st, ct, -ca * st], aspect = cw / ch, near = clamp((ey - soil * tall) * .3, 5, 400), deep = 260000;
    const eye = this.eye = { x: ex, y: ey, z: ez, F, R, U, aspect }, mist = L.dark ? [.10, .17, .15] : [.84, .90, .91], top = L.dark ? [.03, .07, .06] : [.50, .71, .81];
    gl.viewport(0, 0, this.glass.width, this.glass.height); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.air.p); let u = this.air.u; gl.uniform3fv(u('R'), R); gl.uniform3fv(u('U'), U); gl.uniform3fv(u('F'), F); gl.uniform3fv(u('mist'), mist); gl.uniform3fv(u('top'), top); gl.uniform2f(u('open'), TAN * aspect, TAN); gl.uniform1f(u('lift'), c.lift); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.useProgram(this.land.p); u = this.land.u;
    gl.uniform3f(u('shift'), this.mid[0] - ex, -ey, this.mid[1] - ez); gl.uniform3fv(u('R'), R); gl.uniform3fv(u('U'), U); gl.uniform3fv(u('F'), F); gl.uniform4f(u('lens'), 1 / TAN / aspect, 1 / TAN, (deep + near) / (deep - near), -2 * deep * near / (deep - near));
    gl.uniform1f(u('tall'), tall); gl.uniform1f(u('bend'), E.drop(1)); gl.uniform1f(u('lift'), c.lift); gl.uniform1f(u('night'), L.dark ? 1 : 0); gl.uniform1f(u('stress'), this.stress ? 1 : 0); gl.uniform3fv(u('mist'), mist);
    for (const r of this.rings) { gl.bindVertexArray(r.v); gl.drawElements(gl.TRIANGLES, r.n, gl.UNSIGNED_INT, 0); } gl.bindVertexArray(null);
    this.write(L, eye); if (!moving) this.follow();
  }
  // Where a point falls on the picture: x, y, distance. Null when behind.
  spot(x, h, z) {
    const e = this.eye, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz), dy = (h - E.drop(d)) * this.tall - e.y, w = dx * e.F[0] + dy * e.F[1] + dz * e.F[2]; if (w < 10) return null;
    return [(1 + (dx * e.R[0] + dz * e.R[2]) / w / TAN / e.aspect) / 2 * this.ink.width, (1 - (dx * e.U[0] + dy * e.U[1] + dz * e.U[2]) / w / TAN - this.cam.lift) / 2 * this.ink.height, Math.hypot(d, dy)];
  }
  // True when nothing stands between the camera and a point.
  clear(x, h, z) {
    const e = this.eye, dx = x - e.x, dz = z - e.z, D = Math.hypot(dx, dz), y = (h - E.drop(D)) * this.tall, end = 1 - Math.max(120, D * .015) / D, n = clamp(Math.round(D / 180), 12, 90);
    for (let i = 1; i <= n; i++) { const t = end * i / n, s = D * t; if ((this.ground(e.x + dx * t, e.z + dz * t) - E.drop(s)) * this.tall > e.y + (y - e.y) * t + 12 + s * .001) return false; }
    return true;
  }
  write(L, eye) {
    const g = this.ic, r = this.ratio, W = this.ink.width, H = this.ink.height, C = L.colours, used = [], names = []; g.clearRect(0, 0, W, H); g.textAlign = 'left'; g.lineJoin = 'round';
    const bold = `700 ${15 * r}px 'Monte Sans','Segoe UI',sans-serif`, plain = `400 ${15 * r}px 'Monte Sans','Segoe UI',sans-serif`, halo = L.dark ? 'rgba(12,23,18,.85)' : 'rgba(255,255,255,.85)', ink = L.dark ? '#EEF3EE' : '#1E3A1C';
    const free = b => b[0] > 2 * r && b[2] < W - 2 * r && b[1] > 2 * r && !used.some(u => u[0] < b[2] && b[0] < u[2] && u[1] < b[3] && b[1] < u[3]);
    const text = (s, x, y) => { g.lineWidth = 4 * r; g.strokeStyle = halo; g.strokeText(s, x, y); g.fillStyle = ink; g.fillText(s, x, y); };
    for (const b of this.keep ? this.keep() : []) used.push(b.map(v => v * r));       // room for the buttons
    const you = this.spot(0, this.ground(0, 0), 0), seen = [];
    if (you) used.push([you[0] - 10 * r, you[1] - 10 * r, you[0] + 10 * r, you[1] + 10 * r]);
    for (const t of this.tops) {
      const d = Math.hypot(t.x - eye.x, t.z - eye.z), on = t.p === L.sel; if (!on && (d > 90000 || (t.p[9] && d > 15000))) continue;
      const q = this.spot(t.x, t.h, t.z); if (!q || q[0] < 0 || q[0] > W || q[1] < 40 * r || q[1] > H) continue;
      seen.push({ t, q, on, k: on ? 1e9 : t.big / (q[2] + 1500) * (t.p[9] ? .4 : 1) * (this.before.has(t.p) ? 1.35 : 1) });
    }
    seen.sort((a, b) => b.k - a.k); const most = Math.max(9, Math.round(W / r / 38)); let tries = 0;
    for (const { t, q, on } of seen) {
      if (names.length >= most || tries > 110) break;
      const s = L.short(t.p[0]), m = (t.p[4] ? '~' : '') + t.p[3] + ' m'; g.font = bold; const a = g.measureText(s + ' ').width + 2 * r; g.font = plain; const w = a + g.measureText(m).width;
      // Above the top, centred or to one side, at three heights. The stem and the mark need room too.
      const mark = [q[0] - 6 * r, q[1] - 7 * r, q[0] + 6 * r, q[1] + 4 * r], all = w + 12 * r; if (!on && !free(mark)) continue; let box, stem;
      find: for (const up of [14, 40, 66]) for (const k of [.5, .12, .88]) { const x0 = on ? clamp(q[0] - all * k, 4 * r, W - all - 4 * r) : q[0] - all * k, b = [x0, q[1] - (up + 22) * r, x0 + all, q[1] - up * r], m = [q[0] - 3 * r, b[3], q[0] + 3 * r, q[1] - 7 * r]; if (free(b) && free(m)) { box = b; stem = m; break find; } } if (!box) continue;
      tries++; if (!on && !this.clear(t.x, t.h, t.z)) continue;
      used.push(box, stem, mark); names.push({ p: t.p, x: q[0], y: q[1], box, s, m, a, on, plate: on || L.rich(t.p), far: q[2] });
    }
    for (const n of names) {
      const x = n.box[0] + 6 * r, y = n.box[3] - 6 * r, dot = n.plate ? C.yellow : ink;
      g.beginPath(); g.moveTo(n.x, n.box[3]); g.lineTo(n.x, n.y); g.lineWidth = 3.5 * r; g.strokeStyle = halo; g.stroke(); g.lineWidth = 1.5 * r; g.strokeStyle = ink; g.stroke();
      g.beginPath(); g.moveTo(n.x, n.y - 5 * r); g.lineTo(n.x - 5 * r, n.y + 3 * r); g.lineTo(n.x + 5 * r, n.y + 3 * r); g.closePath(); g.lineWidth = 2.5 * r; g.strokeStyle = n.plate ? C.green : halo; g.stroke(); g.fillStyle = dot; g.fill();
      if (n.plate) { g.fillStyle = C.yellow; g.fillRect(n.box[0], n.box[1], n.box[2] - n.box[0], n.box[3] - n.box[1]); if (n.on) { g.lineWidth = 2 * r; g.strokeStyle = C.green; g.strokeRect(n.box[0], n.box[1], n.box[2] - n.box[0], n.box[3] - n.box[1]); } g.fillStyle = C.black; g.font = bold; g.fillText(n.s, x, y); g.font = plain; g.fillText(n.m, x + n.a, y); }
      else { g.font = bold; text(n.s, x, y); g.font = plain; text(n.m, x + n.a, y); }
    }
    this.names = names; this.before = new Set(names.map(n => n.p));
    if (you) { g.beginPath(); g.arc(you[0], you[1], 7 * r, 0, 7); g.fillStyle = C.yellow; g.fill(); g.lineWidth = 3 * r; g.strokeStyle = C.green; g.stroke(); }
    // A few towns, to know where one is.
    g.font = `600 ${13 * r}px 'Monte Sans','Segoe UI',sans-serif`; let n = 0;
    for (const s of this.spots) {
      if (n >= 7) break; const d = Math.hypot(s.x - eye.x, s.z - eye.z), here = Math.hypot(s.x, s.z) < 700; if (d > (here ? 6e4 : 32000) || (!here && d > 12000 && s.t[3] < 1000)) continue;
      const q = this.spot(s.x, this.ground(s.x, s.z), s.z); if (!q || q[1] < 30 * r) continue; const w = g.measureText(s.t[0]).width, o = here ? 13 * r : 8 * r, b = [q[0] + (here ? o - 2 * r : -4 * r), q[1] - 9 * r, q[0] + o + w + 2 * r, q[1] + 8 * r];
      if (!free(b) || b[3] > H || !this.clear(s.x, this.ground(s.x, s.z) + 15, s.z)) continue; used.push(b); n++;
      if (!here) { g.beginPath(); g.arc(q[0], q[1], 2.5 * r, 0, 7); g.lineWidth = 3 * r; g.strokeStyle = halo; g.stroke(); g.fillStyle = ink; g.fill(); } text(s.t[0], q[0] + o, q[1] + 5 * r);
    }
  }
  close() { this.ready = false; this.fly = null; this.turn++; this.P.clear(); }
  stop() { this.alive = false; this.fly = null; this.turn++; const x = this.gl.getExtension('WEBGL_lose_context'); if (x && !this.gl.isContextLost()) x.loseContext(); }
}
window.Relief3D = Relief3D;
}
