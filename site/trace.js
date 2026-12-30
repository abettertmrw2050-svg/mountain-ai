// Drawing a ridge with the finger, for the camera page and the photo page: strokes that make one line, and a magnifier.
{
const SCRAP = 24, LENS = { size: 58, zoom: 2.4 };      // px on the screen
function ridge(g, pts, col, wide) { g.lineWidth = wide; g.strokeStyle = col; g.beginPath(); let on = false; for (const p of pts) { if (!p) { on = false; continue; } on ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); on = true; } g.stroke(); }
/* Several strokes make one line. Where they overlap the later one counts, so a wrong stretch can simply be traced again.
   Gaps are bridged; scraps of an older stroke that a correction leaves over are dropped. */
function joined(strokes, width) {
  const y = [], of = [];
  strokes.forEach((s, n) => { for (let i = 0; i + 1 < s.length; i++) { const [a, b] = s[i][0] <= s[i + 1][0] ? [s[i], s[i + 1]] : [s[i + 1], s[i]]; for (let x = Math.max(0, Math.ceil(a[0])); x <= Math.min(width, b[0]); x++) { y[x] = a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0); of[x] = n; } } });
  const out = []; for (let x = 0; x < y.length; ) { let e = x; while (e < y.length && of[e] === of[x]) e++; if (of[x] != null && (e - x >= SCRAP || of[x] === strokes.length - 1)) for (let i = x; i < e; i += i + 3 < e || i === e - 1 ? 3 : e - 1 - i) out.push([i, y[i]]); x = e; }
  return out;
}
// The line that the app read (from worker.js), as points on the screen. to: picture point, 0 to 1 of its width, to screen.
const heard = (q, to) => q && q.from != null ? Array.from({ length: Math.floor((q.to - q.from) / 2) + 1 }, (_, i) => to((q.from + 2 * i) / q.W, q.line[q.from + 2 * i] / q.W)) : null;
/* d: { stroke, now, read } = the line so far, the stroke under the finger, the line the app read after a drawing that did not match.
   w, h: size on the screen. zoomed(x, y, s): [picture, left, top, side] of the square of 2 * s screen px around a point. */
function draw(g, d, w, h, no, zoomed) {
  const both = (p, col, wide) => { ridge(g, p, '#2F352C', wide + 4); ridge(g, p, col, wide); };
  both(d.stroke, no ? '#F5E85A99' : '#F5E85A', no ? 3 : 5); if (no && d.read) both(d.read, '#fff', 2.5);
  if (!d.now) return; both(d.now, '#F5E85A', 5);
  // Above the finger, or in the far corner when there is no room.
  const [x, y] = d.now[d.now.length - 1], R = LENS.size, z = LENS.zoom, up = y > 2 * R + 60, X = up ? Math.max(R + 6, Math.min(w - R - 6, x)) : x < w / 2 ? w - R - 6 : R + 6, Y = up ? y - R - 50 : R + 6, s = R / z;
  g.save(); g.beginPath(); g.arc(X, Y, R, 0, 7); g.fillStyle = '#0B1712'; g.fill(); g.clip();
  const [pic, a, b, side] = zoomed(x, y, s); g.drawImage(pic, a, b, side, side, X - R, Y - R, 2 * R, 2 * R);
  ridge(g, d.now.slice(-80).map(q => [X + (q[0] - x) * z, Y + (q[1] - y) * z]), '#F5E85A', 2.5); g.restore();
  g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(X, Y, R, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X - 9, Y); g.lineTo(X + 9, Y); g.moveTo(X, Y - 9); g.lineTo(X, Y + 9); g.stroke();
}
/* Which names get a place on the picture first: the biggest tops on the ridge, then the hills nearby, then the rest.
   Without this the mountains on the skyline would take every place and the hills in front of them would stay unnamed. */
const FIRST = 5, most = w => w < 600 ? 9 : 13;
function order(list, score) {
  const s = [...list].sort((a, b) => b.ridge - a.ridge || score(b) - score(a)), top = s.slice(0, FIRST), rest = s.slice(FIRST);
  return [...top, ...rest.filter(p => p.near), ...rest.filter(p => !p.near)];
}
// How far a line reaches from left to right.
const span = p => { const x = p.map(q => q[0]); return Math.max(...x) - Math.min(...x); };
window.Trace = { ridge, joined, heard, draw, span, order, most, TAP: 12 };      // TAP: a shorter touch is a tap, not a line
}
