// The quick check used once the direction is known: does the ridge in this picture still sit where the names say it is?
// It searches only a few degrees around the expected view, so it is fast. It never finds a direction by itself.
{
const M = typeof module !== 'undefined' ? require('./match.js') : window.Match;
const NEARBY = { yaw: 3, pitch: 2, roll: 2.5, zoom: .05, fits: .6, cost: .16, rms: 1.3, over: .03, relief: 1.3, strength: 2.7 };
/* expect = { yaw, pitch, roll, f } with f for a picture whose longer side is Match.WIDTH.
   drawn = the ridge as a person drew it, in this picture's pixels: it is read as well, so that trees and clouds that hid the ridge before do not hide it now.
   Verdict: 'fix' = it fits and has enough shape to correct the direction, 'flat' = it fits but a straight ridge proves little, 'miss' = it does not fit. */
function check(px, w, h, X, expect, drawn = null) {
  const L = NEARBY, fov = f => 2 * Math.atan(M.WIDTH / 2 / f) / M.RAD, img = M.shrink(px, w, h), read = [];
  const o = { fov: [fov(expect.f * (1 + L.zoom)), fov(expect.f * (1 - L.zoom))], yaw: [expect.yaw, L.yaw], pitch: [expect.pitch, L.pitch], roll: [expect.roll, L.roll], keep: 6 };
  let top = null;
  const look = S => { if (!S) return; const R = M.match(S, X, o); if (!R) return; const J = M.judge(S, X, R); J.S = S; if (!top || J.cost < top.cost) top = J; };
  for (const mode of [0, 1, 2]) { const S = M.skylineOf(img, mode); read.push(S); look(S); }
  if (!top || top.cost > .06) for (const mode of [0, 2]) look(M.lift(read[mode]));
  if (drawn) { const H = M.handLine(drawn, w, h, img); if (H.to - H.from >= M.HAND.span * img.W) look(M.skylineOf(img, 3, null, H)); }
  if (!top) return { verdict: 'miss', J: null };
  const fits = top.fits >= L.fits && top.cost <= L.cost && top.allRms <= L.rms && top.over <= L.over;
  return { verdict: !fits ? 'miss' : top.allRelief >= L.relief && top.allStrength >= L.strength ? 'fix' : 'flat', J: top };
}
const api = { check, NEARBY };
if (typeof module !== 'undefined') module.exports = api; else window.Check = api;
}
