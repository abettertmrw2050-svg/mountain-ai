// Hills get names too: those near the viewer are in the data, count as visible, and get a place on the picture beside the big mountains.
const fs = require('fs'); global.window = {}; require('../site/trace.js'); const D = window.Trace; let bad = 0;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); };
{
  const far = Array.from({ length: 12 }, (_, i) => ({ name: 'M' + i, ridge: true, near: false, size: 9 - i / 2 })), hills = [1, 2, 3].map(i => ({ name: 'H' + i, ridge: false, near: true, size: .1 * i })), o = D.order([...far, ...hills], p => p.size).slice(0, D.most(390)).map(p => p.name);
  say(o.slice(0, 5).join() === 'M0,M1,M2,M3,M4', 'the biggest tops on the ridge come first'); say(['H1', 'H2', 'H3'].every(h => o.includes(h)), `then the hills nearby: ${o.join(' ')}`);
}
require('./lib.js')().then(async ({ E, view, peaks }) => {
  const added = peaks.filter(p => p[9]), ids = new Set(peaks.map(p => p[8])); say(added.length > 2000, `${added.length} hills named after the place on them`); say(ids.size === peaks.length, 'no top is listed twice'); say(added.every(p => p[4] && p[3] === p[5] && /^[nwr]\d+$/.test(p[8])), 'their heights come from the terrain and are marked as approximate');
  const extra = JSON.parse(fs.readFileSync(__dirname + '/../data/extra-tops.json')); say(extra.every(e => ids.has(e.id) && /^https:/.test(e.source)), `${extra.length} tops from other sources are in the app, each with its source`);
  // Hills and hill villages around the test towns that the terrain leaves in sight.
  for (const [town, la, lo, want] of [['Arce', 41.588, 13.5769, ["Rocca d'Arce", 'Monte San Giovanni Campano', 'Monte Grande', 'Monte Piccolo']], ['Sora', 41.7185, 13.6137, ['Campoli Appennino', 'Colle Trauto', "Colle Sant'Angelo"]], ['Roccasecca', 41.5530, 13.6670, ['Monte Asprano', 'Monte Camarda', "Rocca d'Arce", 'Monte Orio']]]) {
    const { vis } = await view(la, lo), n = vis.map(p => p.name); say(want.every(w => n.includes(w)), `${town}: ${want.filter(w => n.includes(w)).join(', ')} in sight`); say(vis.every(p => !p.place || p.distance <= E.HILL), `${town}: places on hills are named only from nearby`);
  }
  process.exit(bad ? 1 : 0);
});
