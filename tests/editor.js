// The editor from end to end, on a local copy of the database and with a pretend sign-in: closed without sign-in, write, approve, withdraw, back up.
const { chromium } = require('playwright-core'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const R = path.join(__dirname, '..'), E = path.join(R, 'editor'), D = require('../tools/database.js'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-')), PORT = 8811, SITE = `http://localhost:${PORT}`, SHOTS = path.join(__dirname, 'shots');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, W = path.join(R, 'node_modules/.bin/wrangler'), store = path.join(tmp, 'state');
let bad = 0, child = null;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); }, wait = ms => new Promise(f => setTimeout(f, ms));
const d1 = (...a) => execFileSync(W, ['d1', ...a, '--local', '--persist-to', store], { cwd: E, env, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 }).toString();
const stop = async () => { if (!child) return; const c = child; child = null; await new Promise(f => { c.on('exit', f); process.kill(-c.pid, 'SIGTERM'); }); };
async function start(email) {
  await stop();
  const c = fs.readFileSync(path.join(E, 'wrangler.jsonc'), 'utf8');
  fs.writeFileSync(path.join(E, 'test-only.jsonc'), email ? c.replace('"main"', `"access": { "dev": { "aud": "test", "identity": { "email": "${email}" } } },\n  "main"`) : c);
  child = spawn(W, ['dev', '--local', '-c', 'test-only.jsonc', '--port', String(PORT), '--persist-to', store], { cwd: E, env, stdio: 'ignore', detached: true });
  for (let i = 0; i < 80; i++) { await wait(500); try { return await fetch(SITE + '/api/all'); } catch (e) { /* not up yet */ } }
  throw new Error('the editor did not start');
}
const post = (p, b, origin = SITE) => fetch(`${SITE}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(b) }).then(async r => [r.status, await r.json()]);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  execFileSync('python3', [path.join(R, 'tools/content.py')]);
  d1('migrations', 'apply', 'mountain-ai');
  fs.writeFileSync(path.join(tmp, 'seed.sql'), D.restore(JSON.parse(fs.readFileSync(path.join(R, 'data/backup.json'), 'utf8'))));
  d1('execute', 'mountain-ai', '--file', path.join(tmp, 'seed.sql'));

  const closed = await start(null);
  say(closed.status === 403, 'without a sign-in the data is closed');
  say((await fetch(SITE)).status === 403, 'and so is the page');
  say((await post('review', { version: 1, decision: 'approved' }))[0] === 403, 'and nothing can be sent');

  await start('first@example.org');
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

  await p.goto(SITE);
  await p.waitForSelector('#list button');
  say((await p.textContent('#me')).includes('owner'), 'the first person to sign in is the owner');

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

  const all = await (await fetch(SITE + '/api/all')).json(), v = all.versions.find(x => all.live.some(l => l.id === x.id));
  say((await post('version', { item: v.item, base: v.id - 1, body: {}, sources: [] }))[0] === 409, 'two people cannot overwrite each other');
  say((await post('review', { version: 1, decision: 'approved' }, 'https://example.org'))[0] === 403, 'another website cannot send anything');
  await p.click('#people'); await p.fill('#f-email', 'second@example.org');
  await p.click('main button.main'); await said('Added');
  await p.setViewportSize({ width: 390, height: 844 });
  await pick('all', 'Marsicano');
  await p.screenshot({ path: path.join(SHOTS, 'editor-phone.png') });
  say(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page fits a phone');
  say(!errors.length, 'no errors in the page ' + errors.join(' | '));
  await b.close();

  await start('second@example.org');
  say((await post('review', { version: v.id, decision: 'approved' }))[1].error === 'Only an approver can do this', 'an editor can write but not approve');
  say((await post('person', { email: 'x@example.org', role: 'owner' }))[0] === 403, 'and not add people');
  say(!(await (await fetch(SITE + '/api/all')).text()).includes('@example.org'), 'and sees no emails');
  say((await start('stranger@example.org')).status === 403, 'someone signed in but not added stays out');
  await stop();

  // What the nightly job does with it.
  const { backup, live } = D.read(JSON.parse(d1('execute', 'mountain-ai', '--json', '--command', D.query()))), c = D.content(backup, live), text = JSON.stringify(c);
  say(text.includes(' Prova.') && !text.includes('Limite di prova') && !text.includes('Monte di prova'), 'the app gets the approved edit, and not the waiting items');
  say(!c.items.some(i => i.kind === 'text' && c.peaks.find(x => x.id === i.peak).name === gone), 'and not the withdrawn item');
  say(!JSON.stringify(backup).includes('@example.org'), 'the backup holds no emails');
})().catch(e => { console.error(e); bad++; }).finally(async () => { await stop(); process.exit(bad ? 1 : 0); });
