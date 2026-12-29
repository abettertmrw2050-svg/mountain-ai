// Keeps the link between the phone's motion sensors and the real directions. No screen, no camera: it can be tested in Node.
{
const RAD = Math.PI / 180, wrap = a => ((a + 540) % 360 + 360) % 360 - 180;

/* Camera pose from the W3C angles: yaw clockwise from the sensor's own north, pitch up, roll as in Match.project.
   turn is the screen's rotation, so the pose always belongs to the picture as it is shown. */
function pose(alpha, beta, gamma, turn = 0) {
  const cA = Math.cos(alpha * RAD), sA = Math.sin(alpha * RAD), cB = Math.cos(beta * RAD), sB = Math.sin(beta * RAD), cG = Math.cos(gamma * RAD), sG = Math.sin(gamma * RAD), c = Math.cos(turn * RAD), s = Math.sin(turn * RAD);
  const X = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG], Y = [-cB * sA, cA * cB, sB], F = [-(cG * sA * sB + cA * sG), -(sA * sG - cA * cG * sB), -cB * cG];
  const R = X.map((v, i) => v * c - Y[i] * s), y = Math.atan2(F[0], F[1]), p = Math.asin(Math.max(-1, Math.min(1, F[2])));
  const level = [Math.cos(y), -Math.sin(y), 0], up = [-Math.sin(p) * Math.sin(y), -Math.sin(p) * Math.cos(y), Math.cos(p)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { yaw: (y / RAD + 360) % 360, pitch: p / RAD, roll: Math.atan2(dot(R, up), dot(R, level)) / RAD };
}

const RULES = {
  agree: 1.5,        // two pictures must give the same direction within this, degrees
  zoom: .08,         // and the same lens within this share
  wait: 20000,       // the second picture must come within this, ms
  handWait: 60000,   // a drawing takes longer than a picture
  misses: 3,         // checks in a row that may fail before the names go
  stale: 25000       // names go when nothing has confirmed the ridge for this long, ms
};
class Tracker {
  constructor() { this.reset(); }
  reset() { this.state = 'search'; this.pending = null; this.link = null; this.f = 0; this.last = 0; this.misses = 0; this.seen = new Uint8Array(360); this.drawn = null; }
  // A match over the full circle, or around the compass, passed every limit. raw is the sensor pose at that picture.
  match(raw, real, f, points, t) {
    const link = { yaw: wrap(real.yaw - raw.yaw), pitch: real.pitch - raw.pitch, roll: real.roll - raw.roll }, p = this.pending;
    if (this.agrees(link, f, t, RULES.wait)) {
      this.link = link; this.f = f; this.last = t; this.misses = 0; this.state = 'found'; this.pending = null; this.mark(p.points); this.mark(points);
    } else { this.pending = { link, f, points, t }; this.state = 'check'; }
    return this.state;
  }
  // Does a second answer say the same as the match that is waiting for one?
  agrees(link, f, t, wait) { const p = this.pending; return !!p && t - p.t < wait && Math.abs(wrap(link.yaw - p.link.yaw)) < RULES.agree && Math.abs(link.pitch - p.link.pitch) < RULES.agree && Math.abs(Math.log(f / p.f)) < RULES.zoom; }
  // The ridge was drawn by a person and it matched. drawn: [bearing, angle] pairs of the drawing, kept to read later pictures.
  sketch(raw, real, f, points, drawn, t) {
    this.reset(); this.link = { yaw: wrap(real.yaw - raw.yaw), pitch: real.pitch - raw.pitch, roll: real.roll - raw.roll }; this.f = f; this.last = t; this.state = 'found'; this.drawn = drawn; this.mark(points); return this.state;
  }
  // The quick check of a later picture.
  confirm(verdict, raw, real, f, points, t) {
    if (this.state !== 'found') return this.state;
    if (verdict === 'miss') { if (++this.misses >= RULES.misses) this.reset(); return this.state; }
    this.misses = 0; this.mark(points);
    if (verdict === 'fix') {
      const L = this.link, k = .6; L.yaw = wrap(L.yaw + k * wrap(real.yaw - raw.yaw - L.yaw)); L.pitch += k * (real.pitch - raw.pitch - L.pitch); L.roll += k * (real.roll - raw.roll - L.roll);
      this.f *= Math.pow(f / this.f, .3); this.last = t;
    }
    return this.state;
  }
  tick(t) { if (this.state === 'found' && t - this.last > RULES.stale) this.reset(); if (this.pending && t - this.pending.t > RULES.wait) { this.pending = null; if (this.state === 'check') this.state = 'search'; } return this.state; }
  // points: [bearing, fits] pairs. A direction counts as recognised where most of its points fit.
  mark(points) {
    const n = new Uint16Array(360), ok = new Uint16Array(360);
    for (const [b, fit] of points) { const k = Math.floor((b % 360 + 360) % 360) % 360; n[k]++; if (fit) ok[k]++; }
    for (let k = 0; k < 360; k++) if (n[k]) this.seen[k] = ok[k] >= n[k] * .6 ? 1 : 0;
  }
  knows(bearing) { return this.seen[Math.floor((bearing % 360 + 360) % 360) % 360] === 1; }
  real(raw, link = this.link) { return { yaw: ((raw.yaw + link.yaw) % 360 + 360) % 360, pitch: raw.pitch + link.pitch, roll: raw.roll + link.roll }; }
}
const api = { Tracker, pose, wrap, RULES, RAD };
if (typeof module !== 'undefined') module.exports = api; else window.Track = api;
}
