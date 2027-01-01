// The editor from end to end, on a local copy of the database and with a pretend GitHub: closed without sign-in, write, approve, withdraw, back up.
const { chromium } = require('playwright-core'), { spawn, execFileSync } = require('child_process'), http = require('http'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const R = path.join(__dirname, '..'), E = path.join(R, 'editor'), D = require('../tools/database.js'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-')), PORT = 8811, SITE = `http://localhost:${PORT}`, SHOTS = path.join(__dirname, 'shots');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, W = path.join(R, 'node_modules/.bin/wrangler'), store = path.join(tmp, 'state');
let bad = 0, child = null;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); }, wait = ms => new Promise(f => setTimeout(f, ms));
const d1 = (...a) => execFileSync(W, ['d1', ...a, '--local', '--persist-to', store], { cwd: E, env, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 }).toString();
const stop = async () => { if (!child) return; const c = child; child = null; await new Promise(f => { c.on('exit', f); process.kill(-c.pid, 'SIGTERM'); }); };
// A pretend GitHub with three accounts. It checks what the editor sends, as the real one does.
const PEOPLE = { riccione: 101, seconda: 102, straniero: 103 }, GH = 8812; let now = null, asked = {};
const github = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), json = (d, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(d)); };
  if (u.pathname === '/login/oauth/authorize') { asked = Object.fromEntries(u.searchParams); r.writeHead(302, { location: `${asked.redirect_uri}?code=c-${now}&state=${encodeURIComponent(asked.state)}` }); return r.end(); }
  if (u.pathname === '/login/oauth/access_token') { let t = ''; for await (const c of q) t += c; const d = JSON.parse(t), ok = d.client_id === 'the-id' && d.client_secret === 'the-secret' && crypto.createHash('sha256').update(d.code_verifier).digest('base64url') === asked.code_challenge; return json(ok ? { access_token: 'k-' + d.code.slice(2) } : { error: 'incorrect_client_credentials' }); }
  if (u.pathname === '/user') { const n = (q.headers.authorization || '').slice(9); return PEOPLE[n] ? json({ id: PEOPLE[n], login: n }) : json({}, 401); }
  const n = u.pathname.split('/')[2]; return PEOPLE[n] ? json({ id: PEOPLE[n], login: n, type: 'User' }) : json({}, 404);
});
let jar = '';
// Signs in without a browser and returns the last answer.
async function signIn(name) {
  now = name; const a = await fetch(SITE + '/login', { redirect: 'manual' }), t = a.headers.getSetCookie()[0].split(';')[0], g = await fetch(a.headers.get('location'), { redirect: 'manual' }), c = await fetch(g.headers.get('location'), { redirect: 'manual', headers: { cookie: t } });
  jar = (c.headers.getSetCookie().find(x => x.startsWith('__Host-in=')) || '').split(';')[0]; return c;
}
const get = (p, cookie = jar) => fetch(SITE + p, { headers: { cookie }, redirect: 'manual' });
async function start(set) {
  await stop();
  const c = fs.readFileSync(path.join(E, 'wrangler.jsonc'), 'utf8');
  fs.writeFileSync(path.join(E, 'test-only.jsonc'), c.replace('"main"', `"vars": ${JSON.stringify(set)},\n  "main"`));
  child = spawn(W, ['dev', '--local', '-c', 'test-only.jsonc', '--port', String(PORT), '--persist-to', store], { cwd: E, env, stdio: 'ignore', detached: true });
  for (let i = 0; i < 80; i++) { await wait(500); try { return await fetch(SITE + '/api/all'); } catch (e) { /* not up yet */ } }
  throw new Error('the editor did not start');
}
const post = (p, b, origin = SITE) => fetch(`${SITE}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin, cookie: jar }, body: JSON.stringify(b) }).then(async r => [r.status, await r.json()]);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  execFileSync('python3', [path.join(R, 'tools/content.py')]);
  d1('migrations', 'apply', 'mountain-ai');
  fs.writeFileSync(path.join(tmp, 'seed.sql'), D.restore(JSON.parse(fs.readFileSync(path.join(R, 'data/backup.json'), 'utf8'))));
  d1('execute', 'mountain-ai', '--file', path.join(tmp, 'seed.sql'));

  await new Promise(f => github.listen(GH, f));
  const closed = await start({});
  say(closed.status === 403, 'without the GitHub settings the data is closed');
  say((await fetch(SITE)).status === 403, 'and so is the page');
  say((await post('review', { version: 1, decision: 'approved' }))[0] === 403, 'and nothing can be sent');
  const SET = { EDITOR_GITHUB_ID: 'the-id', EDITOR_GITHUB_SECRET: 'the-secret', OWNER_ID: '101', GITHUB_WEB: `http://localhost:${GH}`, GITHUB_API: `http://localhost:${GH}` };
  say((await start(SET)).status === 401 && (await get('/')).status === 401 && (await post('review', { version: 1, decision: 'approved' }))[0] === 401, 'with them, nobody gets in without signing in');
  const no = await signIn('straniero'); say(no.status === 403 && !jar && (await no.text()).includes('has not added you'), 'the first stranger to sign in gets nothing');
  await signIn('riccione'); const mine = jar; say((await get('/api/all')).status === 200 && !asked.scope, 'the owner of the repository gets in, and GitHub is asked for no permissions');
  const [i, until, sign] = mine.slice(10).split('.'), bad1 = [`__Host-in=102.${until}.${sign}`, `__Host-in=${i}.${+until + 1}.${sign}`, `__Host-in=${i}.${until}.`, `__Host-in=${i}.${until}.AAAA`, `__Host-in=${i}.1.${sign}`]; say((await Promise.all(bad1.map(c => get('/api/all', c)))).every(r => r.status === 401), 'a changed or expired cookie is refused');
  say((await get('/callback?code=c-riccione&state=x', '__Host-try=y.z')).status === 403 && (await get('/callback?code=c-riccione&state=x', '')).status === 403, 'a sign-in that did not start here is refused');

  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 850 } }), errors = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/status of 4/.test(m.text())) errors.push(m.text()); });
  p.on('dialog', d => d.accept());
  const said = async t => {
    await p.waitForFunction(x => { const s = document.getElementById('say'); return !s.hidden && s.textContent.includes(x); }, t).catch(async e => { throw new Error(`waited for "${t}", the page says "${await p.textContent('#say')}"`); });
    await p.evaluate(() => { document.getElementById('say').hidden = true; });
  };
  const pick = async (show, find) => { await p.selectOption('#show', show); await p.fill('#find', find); await p.click('#list button'); await p.waitForSelector('#save'); };
  const state = () => p.textContent('.state');
  const licence = async () => { for (const s of await p.$$('main .row select')) await s.selectOption('Facts only, own words'); };

  now = 'riccione'; await p.goto(SITE); await p.screenshot({ path: path.join(SHOTS, 'editor-door.png') }); await p.click('text=Sign in with GitHub');
  await p.waitForSelector('#list button');
  say((await p.textContent('#me')).includes('owner'), 'the owner signs in on the page');

  await pick('text', 'Marsicano');
  await p.screenshot({ path: path.join(SHOTS, 'editor-desktop.png') });
  const it = await p.inputValue('#f-it');
  await p.fill('#f-it', it + ' Prova.');
  await p.click('text=Add a source');
  await p.fill('main .row input[type=url] >> nth=-1', 'https://example.org/unchecked');
  await p.click('#save'); await said('waits for approval');
  say((await state()).includes('waits for approval') && (await p.textContent('.old')).includes(it), 'an edit waits, and the page shows what the app has now');
  await p.screenshot({ path: path.join(SHOTS, 'editor-waiting.png'), fullPage: true });
  await p.click('#approve'); await said('no licence');
  say(true, 'approval is refused while a source is not checked');
  await licence(); await p.click('#save'); await said('waits for approval');
  await p.click('#approve'); await said('Approved');
  say((await state()).includes('it was approved'), 'with a licence it can be approved');
  await p.click('text=I speak German'); await said('Noted');
  say((await p.textContent('label[for=f-de]')).includes('checked by a speaker'), 'a language check is recorded');

  await pick('limit', '');
  await p.screenshot({ path: path.join(SHOTS, 'editor-limit.png'), fullPage: true });
  await p.fill('#f-it', 'Il sentiero è aperto');
  await p.click('#save'); await said('must not say');
  say(true, 'a text that calls a trail open is refused');
  await p.click('[data-new=limit]');
  await p.fill('#f-it', 'Limite di prova');
  await p.fill('main .row input[type=url]', 'https://example.org/limit'); await licence();
  await p.click('#save'); await said('at least one peak');
  await p.check('#applies input >> nth=0');
  await p.click('#save'); await said('waits for approval');
  say(true, 'a new access limit needs a peak or trail, and can then be saved');

  await p.click('[data-new=text]');
  await p.fill('#f-peak', 'Velino');
  await p.click('#hits button:not(:has-text("has a description"))');
  await p.fill('#f-it', 'Monte di prova.');
  await p.fill('main .row input[type=url]', 'https://example.org/velino');
  await p.click('#save'); await said('waits for approval');
  say(true, 'a peak without a description can get one');

  await pick('text', 'Petroso');
  const gone = await p.textContent('main h2');
  await p.click('#withdraw'); await said('Withdrawn');
  say((await state()).includes('does not show'), 'an item can be withdrawn');

  const all = await (await get('/api/all')).json(), v = all.versions.find(x => all.live.some(l => l.id === x.id));
  say((await post('version', { item: v.item, base: v.id - 1, body: {}, sources: [] }))[0] === 409, 'two people cannot overwrite each other');
  say((await post('review', { version: 1, decision: 'approved' }, 'https://example.org'))[0] === 403, 'another website cannot send anything');
  await p.click('#people'); await p.fill('#f-login', 'nobody'); await p.click('main button.main'); await said('no person'); await p.fill('#f-login', 'seconda');
  await p.click('main button.main'); await said('Added');
  await p.setViewportSize({ width: 390, height: 844 });
  await pick('all', 'Marsicano');
  await p.screenshot({ path: path.join(SHOTS, 'editor-phone.png') });
  say(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page fits a phone');
  await p.click('#leave'); await p.waitForSelector('text=Sign in with GitHub'); say((await p.context().cookies()).every(c => c.name !== '__Host-in'), 'signing out works');
  say(!errors.length, 'no errors in the page ' + errors.join(' | '));
  await b.close();

  await signIn('seconda');
  say((await post('review', { version: v.id, decision: 'approved' }))[1].error === 'Only an approver can do this', 'an editor can write but not approve');
  say((await post('person', { login: 'straniero', role: 'owner' }))[0] === 403, 'and not add people');
  say(!/riccione|seconda/.test(await (await get('/api/all')).text()), 'and sees no GitHub names');
  const hers = jar; await signIn('riccione'); const second = (await (await get('/api/all')).json()).people.find(x => x.login === 'seconda'); await post('person', { id: second.id, role: 'editor', active: false }); say((await get('/api/all', hers)).status === 403, 'someone switched off is out at once, even with a valid cookie');
  await start({ ...SET, EDITOR_GITHUB_SECRET: 'another' }); say((await get('/api/all', mine)).status === 401, 'a new secret signs everybody out'); say((await (await signIn('riccione')).text()).includes('does not accept the Client ID'), 'a wrong secret is explained');
  await stop();

  // What the nightly job does with it.
  const { backup, live } = D.read(JSON.parse(d1('execute', 'mountain-ai', '--json', '--command', D.query()))), c = D.content(backup, live), text = JSON.stringify(c);
  say(text.includes(' Prova.') && !text.includes('Limite di prova') && !text.includes('Monte di prova'), 'the app gets the approved edit, and not the waiting items');
  say(!c.items.some(i => i.kind === 'text' && c.peaks.find(x => x.id === i.peak).name === gone), 'and not the withdrawn item');
  say(!/riccione|seconda|github/.test(JSON.stringify(backup.editor)), 'the backup holds no GitHub names');
})().catch(e => { console.error(e); bad++; }).finally(async () => { await stop(); process.exit(bad ? 1 : 0); });
