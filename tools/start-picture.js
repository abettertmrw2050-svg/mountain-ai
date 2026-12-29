// Draws the picture of the start page: the real skyline seen from Barrea, looking west, from the app's own terrain and peaks. Heights are exaggerated.
// Run: node tools/start-picture.js   It replaces the lines between the "skyline" marks in site/index.html.
const fs = require('fs'), path = require('path'), S = path.join(__dirname, '..', 'site'), E = require(path.join(S, 'engine.js'));
const LAT = 41.7565, LON = 13.992, WEST = 231, WIDE = 390, HIGH = 236, X = WIDE / 74, Y = 12, FLOOR = HIGH - 52;   // px per degree; FLOOR is the horizon
const FROM = 170, TO = 385;                                      // drawn far past both sides, for wide screens
const LAYERS = [[1e9, '#9DB4BA'], [8000, '#7D9A72'], [4800, '#436E34'], [1500, '#225023']];
// name, top of its label, width of the label (measured for the page's font), left edge of the label from the summit
const NAMES = [['Monte Jamiccio', 2, 121, -38], ['Monte Sterpi d\'Alto', 8, 145, -46], ['Monte Marsicano EST', 54, 156, -120]];
const load = async n => { const b = fs.readFileSync(path.join(S, n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
(async () => {
  const T = new E.Terrain(load, JSON.parse(fs.readFileSync(path.join(S, 'index.json')))); await T.start(); await T.around(LAT, LON);
  const V = await E.trace(T, LAT, LON), seen = E.visible(V, JSON.parse(fs.readFileSync(path.join(S, 'peaks.json'))), T), n = v => +v.toFixed(1);
  const x = b => n((b - WEST) * X), y = a => n(FLOOR - a * Y), top = (b, reach) => Math.max(-3, E.cover(V, b % 360, reach));
  // A point is kept only where the line really bends.
  const line = reach => {
    const p = []; for (let b = FROM; b <= TO; b += 0.4) p.push([x(b), y(top(b, reach))]);
    const keep = (i, j) => { let far = 0.35, at = 0; for (let k = i + 1; k < j; k++) { const e = Math.abs(p[k][1] - p[i][1] - (p[j][1] - p[i][1]) * (k - i) / (j - i)); if (e > far) { far = e; at = k; } } return at ? [...keep(i, at), ...keep(at, j)] : [p[j]]; };
    return 'M' + [p[0], ...keep(0, p.length - 1)].map(q => q.join(' ')).join(' ');
  };
  const out = [`<svg id="sky" viewBox="0 0 ${WIDE} ${HIGH}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">`];
  for (const [reach, fill] of LAYERS) out.push(`<path d="${line(reach)}V${HIGH + 2}H${x(FROM)}Z" fill="${fill}"/>`);
  out.push(`<path id="ridge" d="${line(1e9)}"/><use href="#ridge" class="edge"/><use href="#ridge" class="read"/><use href="#ridge" class="hit"/>`);
  for (const [name, by, wide, shift] of NAMES) {
    const p = seen.find(q => q.name === name); if (!p) throw new Error(name + ' is not visible'); const px = x(p.bearing), py = y(top(p.bearing, 1e9));
    out.push(`<g class="tag"><path d="M${px} ${by + 36}V${py}"/><circle cx="${px}" cy="${py}" r="4.5"/><rect x="${n(px + shift)}" y="${by}" width="${wide}" height="38" rx="3"/><text x="${n(px + shift + 8)}" y="${by + 16}"><tspan class="n">${name.replace(' EST', ' Est')}</tspan><tspan x="${n(px + shift + 8)}" dy="15">${p.height} m</tspan></text></g>`);
  }
  out.push('</svg>');
  const f = path.join(S, 'index.html'), h = fs.readFileSync(f, 'utf8'), a = '<!-- skyline -->', z = '<!-- /skyline -->', i = h.indexOf(a), j = h.indexOf(z); if (i < 0 || j < i) throw new Error('marks not found');
  fs.writeFileSync(f, h.slice(0, i + a.length) + '\n  ' + out.join('\n  ') + '\n  ' + h.slice(j)); console.log(out.join('').length + ' characters');
})();
