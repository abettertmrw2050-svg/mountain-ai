// Opens every page in a real browser with the live security headers, then runs the camera page on a simulated phone.
// The camera, sensors and view are simulated: this proves the page works, not that a real phone does.
const fs = require('fs'), path = require('path'), { chromium } = require('playwright-core'), { execFileSync } = require('child_process');
const port = 8900 + Math.floor(Math.random() * 90), sc = path.join(__dirname, 'scenes'), sleep = t => new Promise(f => setTimeout(f, t)); let bad = 0;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); };
(async () => {
  if (!fs.existsSync(path.join(sc, 'pesca.json'))) execFileSync('node', [path.join(__dirname, 'scene.js')], { stdio: 'inherit' });
  const S = await require('./serve.js')(port, { '/sim/': sc }), b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (url, o = {}, pre) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...o }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); if (pre) await pre(p); await p.goto(`http://localhost:${port}/${url}`); return p; };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const pages = {
    'panorama.html': p => p.waitForFunction(() => document.querySelectorAll('#list button').length > 0, null, { timeout: 60000 }),
    'photo.html': p => p.waitForFunction(() => document.querySelectorAll('#checks li').length > 2, null, { timeout: 60000 }),
    'sensors.html': p => p.waitForSelector('button')
  };
  await Promise.all(Object.entries(pages).map(async ([u, ready]) => { const p = await open(u); let done = true; await ready(p).catch(e => { done = false; }); say(done && !p.errs.length && !await wide(p), `${u} opens, fits a phone, no errors ${p.errs.join(' ; ')}`); await p.context().close(); }));
  const phone = (scene, at, sim) => { const s = JSON.parse(fs.readFileSync(path.join(sc, scene))); return open('', { permissions: ['geolocation'], geolocation: { latitude: (at || [s.lat])[0], longitude: (at || [0, s.lon])[1], accuracy: 8 } }, async p => { await p.addInitScript(`window.SCENE=${JSON.stringify(scene)};window.SIMSIZE=[720,1280];`); await p.addInitScript({ path: path.join(__dirname, 'sim.js') }); }).then(async p => { await p.waitForFunction(() => !document.getElementById('go').disabled && document.getElementById('go').textContent); await p.evaluate(o => Object.assign(window.sim, o), sim); return p; }); };
  const names = p => p.evaluate(() => [...document.querySelectorAll('#names b')].map(e => e.textContent));
  { const p = await phone('pesca.json', null, { yaw: 285, pitch: 6 }); const link = await p.getAttribute('a[data-t=pano]', 'href'); await p.click('#go'); let n = []; for (let i = 0; i < 300 && !n.length; i++) { await sleep(200); n = await names(p); }
    say(n.length > 0 && !p.errs.length, `camera page names the ridge at Pescasseroli: ${n.join(', ') || 'none'} ${p.errs.join(' ; ')}`); say(link === 'panorama.html', 'camera page links to the panorama');
    await p.evaluate(() => Object.assign(window.sim, { house: 1 })); let gone = false; for (let i = 0; i < 75 && !gone; i++) { await sleep(200); gone = !(await names(p)).length; } say(gone, 'names go when the ridge is covered'); await p.context().close(); }
  { const p = await phone('pesca.json', [41.7185, 13.6137], { yaw: 310, pitch: 6 }); await p.click('#go'); let wrong = 0; for (const y of [310, 10, 120, 240]) { await p.evaluate(y => Object.assign(window.sim, { to: y, speed: 90 }), y); for (let i = 0; i < 14; i++) { await sleep(330); wrong += (await names(p)).length > 0; } }
    const said = await p.textContent('#say'); say(!wrong, `a wrong position never gives names (state: ${said})`); await p.context().close(); }
  // At Sora, upright, the ridge is too low for the app alone. It has to ask, take a drawing, refuse a bad one and never search for ever.
  { const p = await phone('sora.json', null, { yaw: 300, pitch: 8 }), M = require('../site/match.js'), band = JSON.parse(fs.readFileSync(path.join(sc, 'sora.json'))).bands[5]; await p.click('#go');
    const asked = await p.waitForSelector('#draw:visible', { timeout: 40000 }).then(() => true, () => false); say(asked, 'the app asks for a drawing when it finds no match'); const head = () => p.textContent('#say'), it = await p.evaluate(() => { const W = window.Words.it; return { noFit: W.noFit, found: W.found }; });
    const until = async (t, ms) => { for (let i = 0; i < ms / 100; i++) { if (await head() === t) return true; await sleep(100); } return false; };
    const draw = async off => { const q = await p.evaluate(() => window.sim.truth()), k = Math.max(390 / 720, 844 / 1280), pts = []; for (let i = 0; i <= 8; i++) { const b = q.yaw - 15 + i * 3.75, y = M.project({ ...q, f: q.f * k }, 390, 844, b, band[Math.round(((b % 360 + 360) % 360) * band.length / 360) % band.length]); pts.push([y[0], y[1] + off + (i % 2 ? 3 : -3)]); } await p.mouse.move(...pts[0]); await p.mouse.down(); for (const x of pts.slice(1)) await p.mouse.move(...x, { steps: 4 }); await p.mouse.up(); };
    if (asked) { await draw(-150); say(await until(it.noFit, 30000) && !(await names(p)).length, 'a drawing in the sky gives no names'); await draw(0); const ok = await until(it.found, 30000); await sleep(1200); const n = await names(p); say(ok && n.length > 0, `a drawing along the ridge gives names: ${n.join(', ') || 'none'}`);
      if (ok) { await p.click('#again'); await sleep(4000); say((await names(p)).length > 0, 'names stay when the live picture comes back'); } }
    say(!p.errs.length, `drawing gives no errors ${p.errs.join(' ; ')}`); await p.context().close(); }
  // In a narrow street in Pescasseroli the hills are a few hundred metres away: the app has to say why it can't tell, and where to turn. The main camera is chosen, or the first one kept if it fails.
  for (const broken of [false, true]) { const p = await phone('pesca.json', null, { yaw: 340, pitch: 6, house: 1 }); await p.evaluate(x => { window.NOMAIN = x; }, broken); await p.click('#go'); await p.waitForSelector('#draw:visible', { timeout: 40000 }).catch(() => {});
    const { head: said, more, near, lens, live } = await p.evaluate(() => { document.getElementById('info').click(); return { head: document.getElementById('say').textContent, more: document.getElementById('more').textContent, near: window.Words.it.near, lens: document.getElementById('log').value.split('\n').find(x => x.startsWith('Lens')), live: document.getElementById('v').videoWidth > 0 }; });
    say(said === near && /verso/.test(more), `close hills are explained: ${said}. ${more}`); say(live && lens.startsWith(broken ? 'Lens camera 3' : 'Lens camera 0'), `${broken ? 'the first camera is kept when the main one fails' : 'the main camera is chosen'}: ${lens}`); say(!p.errs.length, `no errors ${p.errs.join(' ; ')}`); await p.context().close(); }
  await b.close(); S.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
